import { eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { answers, deletionLog, participants, questions, submissions, type Participant } from "@/db/schema";
import { removeAudio } from "./audio-store";
import { newId } from "./ids";

type Reason = (typeof deletionLog.$inferInsert)["reason"];

export function logDeletion(db: Tx, reason: Reason, counts: { files: number; participants: number }, now: number): void {
  db.insert(deletionLog)
    .values({ id: newId(), at: now, reason, ...counts })
    .run();
}

/**
 * Removes the audio files of one student. A file that can't be removed keeps its row, so the
 * next run tries again. Returns how many are gone, and whether that is all of them.
 */
export function removeFilesOf(participantId: string): { files: number; complete: boolean } {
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
  return "stopped";
}
