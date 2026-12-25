import fs from "node:fs";
import { and, eq, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { getDb, rawDb, type Tx } from "@/db/client";
import { answers, checks, deletionLog, participants, questions, submissions, teachers, type Participant } from "@/db/schema";
import { settle } from "./answers";
import { removeAudio, strayFiles } from "./audio-store";
import { DAY } from "./checks";
import { newId } from "./ids";

export const HOUR = 3_600_000;
/** Names, scores and comments go this long after a check has closed. */
export const RECORD_DAYS = 365;

type Reason = (typeof deletionLog.$inferInsert)["reason"];
type Removed = { files: number; complete: boolean };

function logDeletion(db: Tx, reason: Reason, counts: { files: number; participants: number }, now: number): void {
  db.insert(deletionLog)
    .values({ id: newId(), at: now, reason, ...counts })
    .run();
}

/** Deleted pages are overwritten in the database file, but old text would stay in the write-ahead log. */
function emptyLog(): void {
  rawDb().pragma("wal_checkpoint(TRUNCATE)");
}

/**
 * Removes the audio files of one student. A file that can't be removed keeps its row, so the
 * next run tries again. Returns how many are gone, and whether that is all of them.
 */
function removeFilesOf(participantId: string): Removed {
  const db = getDb();
  const rows = db
    .select({ id: answers.id, fileName: answers.fileName })
    .from(answers)
    .innerJoin(questions, eq(questions.id, answers.questionId))
    .where(eq(questions.participantId, participantId))
    .all();
  let files = 0;
  let complete = true;
  for (const row of rows) {
    if (!row.fileName) continue;
    try {
      removeAudio(row.fileName);
      db.update(answers).set({ fileName: null }).where(eq(answers.id, row.id)).run();
      files++;
    } catch (error) {
      complete = false;
      console.error(`Could not delete the file of answer ${row.id}: ${(error as NodeJS.ErrnoException).code ?? "unknown error"}`);
    }
  }
  return { files, complete };
}

const studentsOf = (checkId: string): string[] =>
  getDb().select({ id: participants.id }).from(participants).where(eq(participants.checkId, checkId)).all().map((row) => row.id);

/** Files first, then the rows. If one file can't be removed, the rows stay and the teacher can try again. */
function deleteAll(reason: Reason, participantIds: string[], deleteRows: (tx: Tx) => void, now: number): boolean {
  const results = participantIds.map(removeFilesOf);
  if (!results.every((result) => result.complete)) return false;
  getDb().transaction((tx) => {
    deleteRows(tx);
    logDeletion(tx, reason, { files: results.reduce((sum, result) => sum + result.files, 0), participants: participantIds.length }, now);
  });
  emptyLog();
  return true;
}

export function deleteStudent(participantId: string, now = Date.now()): boolean {
  return deleteAll("student", [participantId], (tx) => tx.delete(participants).where(eq(participants.id, participantId)).run(), now);
}

export function deleteCheck(checkId: string, now = Date.now(), reason: "check" | "records" = "check"): boolean {
  return deleteAll(reason, studentsOf(checkId), (tx) => tx.delete(checks).where(eq(checks.id, checkId)).run(), now);
}

export function deleteAccount(teacherId: string, now = Date.now()): boolean {
  const own = getDb().select({ id: checks.id }).from(checks).where(eq(checks.teacherId, teacherId)).all();
  return deleteAll("account", own.flatMap(({ id }) => studentsOf(id)), (tx) => tx.delete(teachers).where(eq(teachers.id, teacherId)).run(), now);
}

/** "Stop and delete what I sent". Only the name, and the fact that they stopped, stay. */
export function stopAndDelete(participant: Participant, now = Date.now()): "stopped" | "too_late" {
  const db = getDb();
  // Closing the door first: from here on nothing new can be saved for this student.
  const changed = db
    .update(participants)
    .set({ status: "stopped", deleteContentAt: now })
    .where(sql`${participants.id} = ${participant.id} and ${participants.status} not in ('submitted','stopped')`)
    .run().changes;
  if (!changed) return participant.status === "stopped" ? "stopped" : "too_late";
  const { files, complete } = removeFilesOf(participant.id);
  db.transaction((tx) => {
    tx.delete(submissions).where(eq(submissions.participantId, participant.id)).run();
    if (complete) {
      tx.delete(questions).where(eq(questions.participantId, participant.id)).run();
      tx.update(participants).set({ contentDeletedAt: now }).where(eq(participants.id, participant.id)).run();
    }
    logDeletion(tx, "stopped", { files, participants: 1 }, now);
  });
  emptyLog();
  return "stopped";
}

/** Audio, text, question wording and typed answers. Names, scores and comments stay. */
function deleteContent(participantId: string, now: number): Removed {
  const removed = removeFilesOf(participantId);
  getDb().transaction((tx) => {
    tx.delete(submissions).where(eq(submissions.participantId, participantId)).run();
    const own = tx.select({ id: questions.id }).from(questions).where(eq(questions.participantId, participantId));
    tx.update(answers).set({ typedText: null, sha256: null }).where(inArray(answers.questionId, own)).run();
    tx.update(questions).set({ text: "", passageStart: null, passageEnd: null }).where(eq(questions.participantId, participantId)).run();
    if (removed.complete) tx.update(participants).set({ contentDeletedAt: now }).where(eq(participants.id, participantId)).run();
  });
  return removed;
}

export type Purged = { students: number; files: number; checks: number; strays: number; failed: number };

/** Everything whose date has come. Runs at server start, every hour and by `pnpm purge`. Twice changes nothing. */
export function purge(now = Date.now()): Purged {
  const db = getDb();
  settle({}, now);
  const done: Purged = { students: 0, files: 0, checks: 0, strays: 0, failed: 0 };

  const due = db
    .select({ id: participants.id })
    .from(participants)
    .where(and(isNull(participants.contentDeletedAt), lte(participants.deleteContentAt, now)))
    .all();
  for (const { id } of due) {
    const { files, complete } = deleteContent(id, now);
    done.files += files;
    if (complete) done.students++;
    else done.failed++;
  }
  if (done.students || done.files) logDeletion(db, "retention", { files: done.files, participants: done.students }, now);

  const old = db
    .select({ id: checks.id })
    .from(checks)
    .where(and(ne(checks.status, "draft"), lte(checks.closesAt, now - RECORD_DAYS * DAY)))
    .all();
  for (const { id } of old) {
    if (deleteCheck(id, now, "records")) done.checks++;
    else done.failed++;
  }

  const known = new Set(db.select({ name: answers.fileName }).from(answers).where(isNotNull(answers.fileName)).all().map((row) => row.name));
  for (const file of strayFiles(known, now - HOUR)) {
    try {
      fs.rmSync(file, { force: true });
      done.strays++;
    } catch (error) {
      done.failed++;
      console.error(`Could not delete a file that belongs to no answer: ${(error as NodeJS.ErrnoException).code ?? "unknown error"}`);
    }
  }
  emptyLog();
  return done;
}
