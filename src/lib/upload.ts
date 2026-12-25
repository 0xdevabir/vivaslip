import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { answers, participants, questions, type Answer, type Participant } from "@/db/schema";
import { findOwnAnswer } from "./access";
import type { Fail } from "./answers";
import { audioPath, removeAudio, storeAudio } from "./audio-store";
import { DAY } from "./checks";
import { maxStorageBytes } from "./env";
import type { FileType } from "./recorder/format";
import { maxBytes, timesFor } from "./timing";
import type { Student } from "./student-links";

/** The recording itself. The answer was fixed before, so a slow upload costs the student nothing. */

const fail = (status: number, code: string, error: string): Fail => ({ ok: false, status, code, error });
const GONE = () => fail(410, "gone", "This answer has been deleted.");

const isGone = (participant: Participant, now: number) =>
  participant.status === "stopped" || participant.contentDeletedAt !== null || (participant.deleteContentAt !== null && participant.deleteContentAt <= now);

export function storedBytes(): number {
  return getDb().select({ sum: sql<number>`coalesce(sum(${answers.bytes}), 0)` }).from(answers).where(isNotNull(answers.fileName)).get()?.sum ?? 0;
}

export async function saveUpload(
  { check, participant }: Student,
  answerId: string,
  body: ReadableStream<Uint8Array> | null,
  clock: () => number = Date.now,
): Promise<{ ok: true } | Fail> {
  const db = getDb();
  const answer = db
    .select({ answer: answers })
    .from(answers)
    .innerJoin(questions, eq(questions.id, answers.questionId))
    .where(and(eq(answers.id, answerId), eq(questions.participantId, participant.id)))
    .get()?.answer;
  if (!answer || answer.kind !== "audio" || answer.committedAt === null) return fail(404, "missing", "This answer isn't here any more.");
  if (isGone(participant, clock())) return GONE();
  if (answer.fileName) return { ok: true };
  if (clock() > answer.committedAt + DAY)
    return fail(409, "too_late", "This recording took more than 24 hours to arrive, so it can't be taken. Ask your teacher for another question.");
  if (!body) return fail(422, "mismatch", "The recording arrived empty.");
  const expected = { bytes: answer.bytes ?? 0, sha256: answer.sha256 ?? "", mime: answer.mime as FileType };
  if (storedBytes() + expected.bytes > maxStorageBytes())
    return fail(507, "full", "There is no room on the server. Your recording stays on this device, and we keep trying.");

  let stored;
  try {
    stored = await storeAudio(body, { ...expected, cap: maxBytes(timesFor(check, participant.timeFactor).answerMs) });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    console.error(`Could not store the file of answer ${answerId}: ${code}`);
    return fail(507, "full", "The server could not store your recording. It stays on this device, and we keep trying.");
  }
  if (!stored.ok) {
    if (stored.error === "too_big") return fail(413, "too_big", "This recording is too large to be taken. Tell your teacher.");
    if (stored.error === "cut_off") return fail(503, "cut_off", "The connection was lost during the upload.");
    return fail(422, stored.error, "The recording arrived damaged. Reload this page to send it again.");
  }

  // The student may have stopped, or a second upload may have won, while the file was on its way.
  const { fileName } = stored;
  const outcome = db.transaction((tx): "saved" | "already" | "gone" => {
    const now = tx.select({ participant: participants, fileName: answers.fileName }).from(answers).innerJoin(questions, eq(questions.id, answers.questionId)).innerJoin(participants, eq(participants.id, questions.participantId)).where(eq(answers.id, answerId)).get();
    if (!now || isGone(now.participant, clock())) return "gone";
    const changed = tx.update(answers).set({ fileName, uploadedAt: clock() }).where(and(eq(answers.id, answerId), isNull(answers.fileName))).run().changes;
    if (!changed) return "already";
    tx.update(questions).set({ status: "saved" }).where(and(eq(questions.id, answer.questionId), eq(questions.status, "committed"))).run();
    return "saved";
  });
  if (outcome !== "saved") removeAudio(fileName);
  return outcome === "gone" ? GONE() : { ok: true };
}

export type OwnAudio = { ok: true; path: string; answer: Answer } | { ok: false; status: 404 | 410 };

/** The one way to a recording: through the teacher who owns the check, and only until its deletion date. */
export function audioFor(teacherId: string, answerId: string, now = Date.now()): OwnAudio {
  const own = findOwnAnswer(teacherId, answerId);
  if (!own || own.answer.kind !== "audio") return { ok: false, status: 404 };
  if (isGone(own.participant, now)) return { ok: false, status: 410 };
  if (!own.answer.fileName) return { ok: false, status: 404 };
  return { ok: true, path: audioPath(own.answer.fileName), answer: own.answer };
}
