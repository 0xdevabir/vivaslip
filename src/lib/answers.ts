import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { answers, checks, participants, questions, submissions, type Answer, type Check, type Participant, type Question } from "@/db/schema";
import { isOpen } from "./checks";
import { newId } from "./ids";
import { oneLine } from "./questions";
import { FILE_TYPES } from "./recorder/format";
import { LATE_LIMIT_SECONDS, answerStart, lateSeconds, maxBytes, spokenDeadline, timesFor, tooLate, typedDeadline } from "./timing";

/** The timed part: showing a question, and fixing the answer. Nothing here trusts the browser's clock. */

export type Fail = { ok: false; status: number; code: string; error: string };
const fail = (status: number, code: string, error: string): Fail => ({ ok: false, status, code, error });

const MISSING = () => fail(404, "missing", "This question isn't here any more. Reload the page.");
const TOO_LATE = () => fail(409, "too_late", "This answer came too late to be taken. Your teacher can give you another question.");

const ASKED = ["main", "replacement"] as const;
const OPEN = ["shown", "recording"] as const;
const isAsked = (question: Question) => (ASKED as readonly string[]).includes(question.role);
const isShown = (question: Question) => (OPEN as readonly string[]).includes(question.status);

type Who = { check: Check; participant: Participant };

/** From the date the student was told, nothing can be read, added or changed, even if the clean-up has not run yet. */
export const isGone = (participant: Pick<Participant, "status" | "contentDeletedAt" | "deleteContentAt">, now = Date.now()): boolean =>
  participant.status === "stopped" || participant.contentDeletedAt !== null || (participant.deleteContentAt !== null && participant.deleteContentAt <= now);

function ownQuestion(db: Tx, participant: Participant, questionId: string, now: number): Question | null {
  if (isGone(participant, now)) return null;
  const question = db.select().from(questions).where(and(eq(questions.id, questionId), eq(questions.participantId, participant.id))).get();
  return question && isAsked(question) ? question : null;
}

export function openQuestionOf(db: Tx, participantId: string): Question | undefined {
  return db.select().from(questions).where(and(eq(questions.participantId, participantId), inArray(questions.status, [...OPEN]))).get();
}

/** What the student's page may know before a question is shown: how many there are, never their wording. */
export function questionList(participantId: string): { id: string; status: Question["status"] }[] {
  return getDb()
    .select({ id: questions.id, status: questions.status })
    .from(questions)
    .where(and(eq(questions.participantId, participantId), inArray(questions.role, [...ASKED])))
    .orderBy(asc(questions.position))
    .all();
}

const AROUND = 280;

/** The sentence with a little of its own paragraph on both sides. */
export function passageWithContext(text: string, start: number, end: number): { before: string; passage: string; after: string } {
  const from = text.lastIndexOf("\n\n", start) + 1 ? text.lastIndexOf("\n\n", start) + 2 : 0;
  const to = text.indexOf("\n\n", end) === -1 ? text.length : text.indexOf("\n\n", end);
  let before = text.slice(from, start).replace(/\s+/g, " ").trimStart();
  let after = text.slice(end, to).replace(/\s+/g, " ").trimEnd();
  if (before.length > AROUND) before = "… " + before.slice(-AROUND).replace(/^\S*\s/, "");
  if (after.length > AROUND) after = after.slice(0, AROUND).replace(/\s\S*$/, "") + " …";
  return { before, passage: oneLine(text.slice(start, end)), after };
}

export type ShownQuestion = {
  id: string;
  text: string;
  before: string;
  passage: string | null;
  after: string;
  typed: boolean;
  draft: string;
  now: number;
  shownAt: number;
  startedAt: number | null;
  thinkMs: number;
  answerMs: number;
};

function describe(db: Tx, { check, participant }: Who, question: Question, now: number): ShownQuestion {
  const typed = participant.answerMode === "typed";
  const times = timesFor(check, participant.timeFactor);
  const text = db.select({ text: submissions.text }).from(submissions).where(eq(submissions.participantId, participant.id)).get()?.text;
  const place =
    text !== undefined && question.passageStart !== null && question.passageEnd !== null
      ? passageWithContext(text, question.passageStart, question.passageEnd)
      : { before: "", passage: null, after: "" };
  const draft = typed ? db.select({ text: answers.typedText }).from(answers).where(eq(answers.questionId, question.id)).get()?.text : null;
  return {
    id: question.id,
    text: question.text,
    ...place,
    typed,
    draft: draft ?? "",
    now,
    shownAt: question.shownAt ?? now,
    startedAt: question.recordStartedAt,
    thinkMs: times.thinkMs,
    answerMs: typed ? times.typedMs : times.answerMs,
  };
}

export function showQuestion(who: Who, questionId: string, now = Date.now()): { ok: true; question: ShownQuestion } | Fail {
  const { check, participant } = who;
  return getDb().transaction((tx) => {
    const question = ownQuestion(tx, participant, questionId, now);
    if (!question) return MISSING();
    // Asking again gives the same question and the same times, never new ones.
    if (isShown(question)) return { ok: true as const, question: describe(tx, who, question, now) };
    if (question.status !== "pending") return fail(409, "answered", "This question has been answered already. Reload the page.");
    if (!participant.agreedAt || !["ready", "in_progress"].includes(participant.status) || participant.answerMode === "in_person")
      return fail(409, "not_ready", "Your questions are not ready yet. Reload the page.");
    if (!isOpen(check, now)) return fail(409, "closed", "This check has closed, so no new question can be shown. Ask your teacher.");

    const open = openQuestionOf(tx, participant.id);
    if (open && now <= (open.deadlineAt ?? 0)) return fail(409, "open", "Another question is still open. Reload the page to go back to it.");
    if (open) closeUnanswered(tx, open, now);

    const next = tx
      .select({ id: questions.id })
      .from(questions)
      .where(and(eq(questions.participantId, participant.id), inArray(questions.role, [...ASKED]), eq(questions.status, "pending")))
      .orderBy(asc(questions.position))
      .get();
    if (next?.id !== questionId) return fail(409, "not_next", "Answer the questions in their order. Reload the page.");

    const times = timesFor(check, participant.timeFactor);
    const deadlineAt =
      participant.answerMode === "typed" ? typedDeadline(now, times) : spokenDeadline(answerStart(now, times.thinkMs), times.answerMs);
    tx.update(questions)
      .set({ status: "shown", shownAt: now, deadlineAt })
      .where(and(eq(questions.id, questionId), eq(questions.status, "pending")))
      .run();
    tx.update(participants).set({ status: "in_progress" }).where(eq(participants.id, participant.id)).run();
    return { ok: true as const, question: describe(tx, who, { ...question, status: "shown", shownAt: now, deadlineAt }, now) };
  });
}

export function startRecording({ check, participant }: Who, questionId: string, now = Date.now()): { ok: true; startedAt: number } | Fail {
  return getDb().transaction((tx) => {
    const question = ownQuestion(tx, participant, questionId, now);
    if (!question || question.shownAt === null) return MISSING();
    if (question.recordStartedAt !== null) return { ok: true as const, startedAt: question.recordStartedAt };
    if (question.status !== "shown" || participant.answerMode !== "audio") return fail(409, "not_open", "This question is not open.");
    const times = timesFor(check, participant.timeFactor);
    const startedAt = answerStart(question.shownAt, times.thinkMs, now);
    tx.update(questions)
      .set({ status: "recording", recordStartedAt: startedAt, deadlineAt: spokenDeadline(startedAt, times.answerMs) })
      .where(eq(questions.id, questionId))
      .run();
    return { ok: true as const, startedAt };
  });
}

export const MAX_TYPED = 10_000;
export const commitInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("audio"),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    bytes: z.number().int().positive(),
    mime: z.enum(FILE_TYPES),
    durationMs: z.number().int().nonnegative(),
    reason: z.enum(["finished", "time_up", "mic_lost"]),
  }),
  /** The recorder gave back an empty file, or the time ran out while the page was closed. */
  z.object({ kind: z.literal("nothing") }),
  z.object({ kind: z.literal("typed"), text: z.string().max(MAX_TYPED) }),
]);
export type CommitInput = z.infer<typeof commitInput>;
export const draftInput = z.object({ text: z.string().max(MAX_TYPED) });

export type Committed = { ok: true; answerId: string | null; missed: boolean };

/** Fixes the answer. This is the moment the time limit applies to, and it can't be changed afterwards. */
export function commitAnswer({ check, participant }: Who, questionId: string, input: CommitInput, now = Date.now()): Committed | Fail {
  return getDb().transaction((tx): Committed | Fail => {
    const question = ownQuestion(tx, participant, questionId, now);
    if (!question) return MISSING();
    const existing = tx.select().from(answers).where(eq(answers.questionId, questionId)).get();

    if (existing && existing.committedAt !== null) {
      const same = input.kind === "audio" ? existing.sha256 === input.sha256 : input.kind === "typed" && existing.typedText === input.text;
      return same
        ? { ok: true, answerId: existing.id, missed: false }
        : fail(409, "already", "An answer to this question has been sent already. It can't be changed.");
    }
    if (question.status === "missed") return input.kind === "nothing" ? { ok: true, answerId: null, missed: true } : TOO_LATE();
    if (!isShown(question)) return fail(409, "not_open", "This question is not open.");

    const deadline = question.deadlineAt ?? 0;
    const empty = input.kind === "nothing" || (input.kind === "typed" && !input.text.trim());
    if (empty || tooLate(deadline, now)) {
      // A saved draft is worth more than nothing.
      const answerId = closeUnanswered(tx, question, now);
      if (empty) return { ok: true, answerId, missed: answerId === null };
      return answerId ? { ok: true, answerId, missed: false } : TOO_LATE();
    }

    const late = lateSeconds(deadline, now);
    if (input.kind === "typed") {
      if (participant.answerMode !== "typed") return fail(409, "wrong_kind", "This question asks for a recording.");
      const row = { kind: "typed" as const, typedText: input.text, committedAt: now, uploadedAt: now, lateSeconds: late };
      const id = existing?.id ?? newId();
      if (existing) tx.update(answers).set(row).where(eq(answers.id, id)).run();
      else tx.insert(answers).values({ id, questionId, ...row }).run();
      finish(tx, question, "saved", now);
      return { ok: true, answerId: id, missed: false };
    }

    if (input.kind !== "audio" || participant.answerMode !== "audio") return fail(409, "wrong_kind", "This question asks for a typed answer.");
    const { answerMs } = timesFor(check, participant.timeFactor);
    if (input.bytes > maxBytes(answerMs)) return fail(413, "too_big", "This recording is too large to be taken. Tell your teacher.");
    if (input.durationMs > answerMs + 30_000) return fail(422, "too_long", "This recording is much longer than the time limit. Tell your teacher.");
    const id = newId();
    tx.insert(answers)
      .values({
        id,
        questionId,
        kind: "audio",
        mime: input.mime,
        bytes: input.bytes,
        sha256: input.sha256,
        durationMs: input.durationMs,
        endedReason: input.reason,
        committedAt: now,
        lateSeconds: late,
      })
      .run();
    finish(tx, question, "committed", now);
    return { ok: true, answerId: id, missed: false };
  });
}

/** Typed answers are saved while the student writes, so a crash costs at most a few seconds. */
export function saveDraft({ participant }: Who, questionId: string, text: string, now = Date.now()): { ok: true } | Fail {
  return getDb().transaction((tx) => {
    const question = ownQuestion(tx, participant, questionId, now);
    if (!question) return MISSING();
    if (participant.answerMode !== "typed" || !isShown(question)) return fail(409, "not_open", "This question is not open.");
    if (now > (question.deadlineAt ?? 0)) return fail(409, "too_late", "The time for this question is over.");
    tx.insert(answers)
      .values({ id: newId(), questionId, kind: "typed", typedText: text })
      .onConflictDoUpdate({ target: answers.questionId, set: { typedText: text } })
      .run();
    return { ok: true as const };
  });
}

function finish(tx: Tx, question: Question, status: "committed" | "saved" | "missed", now: number): void {
  tx.update(questions).set({ status }).where(eq(questions.id, question.id)).run();
  const left = tx
    .select({ n: sql<number>`count(*)` })
    .from(questions)
    .where(and(eq(questions.participantId, question.participantId), inArray(questions.role, [...ASKED]), inArray(questions.status, ["pending", ...OPEN])))
    .get();
  if (left?.n) return;
  tx.update(participants)
    .set({ status: "submitted", submittedAt: now })
    .where(and(eq(participants.id, question.participantId), eq(participants.status, "in_progress")))
    .run();
}

/** Ends an open question without a new answer. The last saved draft counts; otherwise it is missed. */
function closeUnanswered(tx: Tx, question: Question, now: number): string | null {
  const draft: Answer | undefined = tx.select().from(answers).where(eq(answers.questionId, question.id)).get();
  if (draft?.typedText?.trim()) {
    const at = Math.min(now, question.deadlineAt ?? now);
    tx.update(answers).set({ committedAt: at, uploadedAt: at }).where(eq(answers.id, draft.id)).run();
    finish(tx, question, "saved", now);
    return draft.id;
  }
  if (draft) tx.delete(answers).where(eq(answers.id, draft.id)).run();
  finish(tx, question, "missed", now);
  return null;
}

/**
 * Closes questions nobody came back to, and hands in students whose check has closed.
 * Runs before a teacher or student looks, and every hour. Running it twice changes nothing.
 */
export function settle(scope: { checkId?: string; participantId?: string } = {}, now = Date.now()): void {
  const db = getDb();
  const mine = and(
    scope.checkId ? eq(participants.checkId, scope.checkId) : undefined,
    scope.participantId ? eq(participants.id, scope.participantId) : undefined,
  );
  db.transaction((tx) => {
    const overdue = tx
      .select({ question: questions })
      .from(questions)
      .innerJoin(participants, eq(participants.id, questions.participantId))
      .where(and(inArray(questions.status, [...OPEN]), isNotNull(questions.deadlineAt), sql`${questions.deadlineAt} + ${LATE_LIMIT_SECONDS * 1000} < ${now}`, mine))
      .all();
    for (const { question } of overdue) closeUnanswered(tx, question, now);
    const left = tx
      .select({ id: participants.id })
      .from(participants)
      .innerJoin(checks, eq(checks.id, participants.checkId))
      .where(
        and(
          eq(participants.status, "in_progress"),
          // A talk ends when the teacher says so, not with the check.
          ne(participants.answerMode, "in_person"),
          sql`(${checks.status} = 'closed' or ${checks.closesAt} <= ${now})`,
          sql`not exists (select 1 from questions q where q.participant_id = ${participants.id} and q.status in ('shown','recording'))`,
          mine,
        ),
      )
      .all();
    for (const { id } of left) tx.update(participants).set({ status: "submitted", submittedAt: now }).where(eq(participants.id, id)).run();
  });
}
