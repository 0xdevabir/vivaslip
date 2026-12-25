import { and, asc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { answers, checks, participants, questions, reviews, scores, submissions, teachers, type Answer, type Participant, type Question } from "@/db/schema";
import { findOwnParticipant, findOwnQuestion } from "./access";
import { DAY } from "./checks";
import type { ReviewAnswer, ReviewPayload, ReviewQuestion } from "./review-types";

type AnswerFacts = Pick<Answer, "id" | "kind" | "fileName" | "committedAt" | "typedText" | "durationMs" | "endedReason" | "lateSeconds" | "uploadedAt">;

function answerState(answer: AnswerFacts, now: number): ReviewAnswer["state"] {
  if (answer.kind === "typed" || answer.fileName) return "ready";
  if (answer.uploadedAt !== null) return "deleted";
  return now < (answer.committedAt ?? 0) + DAY ? "waiting" : "lost";
}

/** Neutral facts about one answer, in the same words on the desk and in the CSV file. */
export function answerNotes(question: Pick<Question, "status" | "edited">, answer: AnswerFacts | null, now: number): string[] {
  const notes: string[] = [];
  if (question.edited) notes.push("Question changed by you");
  if (question.status === "pending") notes.push("Not opened");
  else if (question.status === "missed") notes.push("Opened, no answer");
  if (!answer || answer.committedAt === null) return notes;
  if (answer.kind === "typed") notes.push("Typed answer");
  if (answer.lateSeconds > 0) notes.push(`Arrived ${answer.lateSeconds} s after the time limit`);
  if (answer.endedReason === "mic_lost") notes.push("The microphone stopped during the answer");
  const state = answerState(answer, now);
  if (state === "waiting") notes.push("Recording not here yet, still on the student's device");
  if (state === "lost") notes.push("Recording never arrived");
  if (state === "deleted") notes.push("Recording deleted");
  return notes;
}

export function studentNotes(participant: Pick<Participant, "timeFactor" | "answerMode">): string[] {
  return [
    ...(participant.answerMode === "in_person" ? ["Talks in person"] : []),
    ...(participant.timeFactor !== 1 ? [`${participant.timeFactor}x time`] : []),
  ];
}

/** Finished, not marked, oldest first. Nothing is left to mark after the deletion date. A student whose recording is still on its way waits up to a day. */
export function reviewQueue(checkId: string, now = Date.now()): { id: string; label: string }[] {
  return getDb()
    .select({ id: participants.id, label: participants.label })
    .from(participants)
    .leftJoin(reviews, eq(reviews.participantId, participants.id))
    .where(
      and(
        eq(participants.checkId, checkId),
        eq(participants.status, "submitted"),
        sql`${reviews.reviewedAt} is null`,
        isNull(participants.contentDeletedAt),
        sql`not exists (select 1 from answers a join questions q on q.id = a.question_id
          where q.participant_id = ${participants.id} and a.kind = 'audio' and a.file_name is null
          and a.committed_at > ${now - DAY})`,
      ),
    )
    .orderBy(asc(participants.submittedAt), asc(participants.createdAt))
    .all();
}

export function reviewCounts(checkId: string): { finished: number; marked: number } {
  const row = getDb()
    .select({ finished: sql<number>`count(*)`, marked: sql<number>`count(${reviews.reviewedAt})` })
    .from(participants)
    .leftJoin(reviews, eq(reviews.participantId, participants.id))
    .where(and(eq(participants.checkId, checkId), eq(participants.status, "submitted")))
    .get();
  return row ?? { finished: 0, marked: 0 };
}

export function markedStudents(checkId: string): Set<string> {
  const rows = getDb()
    .select({ id: participants.id })
    .from(reviews)
    .innerJoin(participants, eq(participants.id, reviews.participantId))
    .where(and(eq(participants.checkId, checkId), isNotNull(reviews.reviewedAt)))
    .all();
  return new Set(rows.map((row) => row.id));
}

export function reviewPayload(teacherId: string, participantId: string, now = Date.now()): ReviewPayload | null {
  const own = findOwnParticipant(teacherId, participantId);
  if (!own || (own.participant.status !== "submitted" && own.participant.answerMode !== "in_person") || own.participant.status === "stopped") return null;
  const { participant } = own;
  const db = getDb();
  const rows = db
    .select({ question: questions, answer: answers, score: scores.score })
    .from(questions)
    .leftJoin(answers, eq(answers.questionId, questions.id))
    .leftJoin(scores, eq(scores.questionId, questions.id))
    .where(and(eq(questions.participantId, participantId), ne(questions.role, "reserve")))
    .orderBy(asc(questions.position))
    .all();
  const review = db.select().from(reviews).where(eq(reviews.participantId, participantId)).get();
  const list = rows.map(({ question, answer, score }): ReviewQuestion => {
    const given = answer?.committedAt ? answer : null;
    return {
      id: question.id,
      text: question.text,
      start: question.passageStart,
      end: question.passageEnd,
      replaced: question.role === "replaced",
      // In person nothing is opened on a device, so "Not opened" would only confuse.
      notes: participant.answerMode === "in_person" && question.status === "pending" ? [] : answerNotes(question, given, now),
      answer: given && {
        id: given.id,
        kind: given.kind,
        state: answerState(given, now),
        typedText: given.typedText,
        durationMs: given.durationMs,
      },
      score,
    };
  });
  return {
    id: participant.id,
    label: participant.label,
    text: db.select({ text: submissions.text }).from(submissions).where(eq(submissions.participantId, participantId)).get()?.text ?? null,
    notes: studentNotes(participant),
    inPerson: participant.answerMode === "in_person",
    deleted: participant.contentDeletedAt !== null,
    questions: [...list.filter((q) => !q.replaced), ...list.filter((q) => q.replaced)],
    comment: review?.comment ?? "",
    talk: review?.talkInPerson ?? false,
    activeSeconds: review?.activeSeconds ?? 0,
    reviewed: Boolean(review?.reviewedAt),
  };
}

export const scoreInput = z.object({ score: z.number().int().min(1).max(4).nullable() });

/** Saved at once, one question at a time. Null takes a score back. */
export function setScore(teacherId: string, questionId: string, score: number | null): boolean {
  const own = findOwnQuestion(teacherId, questionId);
  if (!own || !["main", "replacement"].includes(own.question.role) || own.participant.status === "stopped") return false;
  if (own.participant.status !== "submitted" && own.participant.answerMode !== "in_person") return false;
  const db = getDb();
  if (score === null) db.delete(scores).where(eq(scores.questionId, questionId)).run();
  else db.insert(scores).values({ questionId, score }).onConflictDoUpdate({ target: scores.questionId, set: { score } }).run();
  return true;
}

export const reviewInput = z.object({
  comment: z.string().max(2000),
  talk: z.boolean(),
  activeSeconds: z.number().int().min(0).max(86_400),
  done: z.boolean(),
});

export function saveReview(teacherId: string, participantId: string, input: z.infer<typeof reviewInput>, now = Date.now()): boolean {
  const own = findOwnParticipant(teacherId, participantId);
  if (!own || own.participant.status === "stopped") return false;
  const inPerson = own.participant.answerMode === "in_person";
  if (own.participant.status !== "submitted" && !inPerson) return false;
  getDb().transaction((tx: Tx) => {
    const before = tx.select().from(reviews).where(eq(reviews.participantId, participantId)).get();
    const row = {
      comment: input.comment.trim(),
      talkInPerson: input.talk,
      activeSeconds: Math.max(input.activeSeconds, before?.activeSeconds ?? 0),
      reviewedAt: input.done ? now : (before?.reviewedAt ?? null),
    };
    tx.insert(reviews).values({ participantId, ...row }).onConflictDoUpdate({ target: reviews.participantId, set: row }).run();
    if (input.done && inPerson && own.participant.status !== "submitted")
      tx.update(participants).set({ status: "submitted", submittedAt: now }).where(eq(participants.id, participantId)).run();
  });
  return true;
}

export const speedInput = z.object({ rate: z.number().refine((rate) => rate >= 1 && rate <= 2 && Number.isInteger(rate * 4)) });

export function saveSpeed(teacherId: string, rate: number): void {
  getDb().update(teachers).set({ playbackRate: rate }).where(eq(teachers.id, teacherId)).run();
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** The teacher's own marking time, once there are five students to say something about. Measured, unlike the estimate. */
export function medianMarking(teacherId: string): number | null {
  const times = getDb()
    .select({ seconds: reviews.activeSeconds })
    .from(reviews)
    .innerJoin(participants, eq(participants.id, reviews.participantId))
    .innerJoin(checks, eq(checks.id, participants.checkId))
    .where(and(eq(checks.teacherId, teacherId), eq(checks.isDemo, false), isNotNull(reviews.reviewedAt), sql`${reviews.activeSeconds} > 0`))
    .all()
    .map((row) => row.seconds);
  return times.length >= 5 ? median(times) : null;
}

