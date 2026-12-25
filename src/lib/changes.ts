import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { answers, participants, questions, reviews, scores, submissions, type Check, type Participant, type Question } from "@/db/schema";
import { isOpen, readTemplates } from "./checks";
import { newId } from "./ids";
import { fillTemplate, findCandidates, oneLine, usedLength, wordUses, type Candidate } from "./questions";
import { seedFor } from "./students";

/** What a teacher may change for one student. Every function returns null, or a sentence that says why not. */
type Own = { check: Check; participant: Participant };
type OwnQ = Own & { question: Question };
type Problem = string | null;

const SHOWN = "The student has seen this question, so it can't be changed any more.";

export function canChange(participant: Participant, question: Question): boolean {
  return (
    question.status === "pending" &&
    (question.role === "main" || question.role === "replacement") &&
    participant.contentDeletedAt === null &&
    (["awaiting_approval", "ready", "in_progress"].includes(participant.status) ||
      (participant.answerMode === "in_person" && participant.status === "invited"))
  );
}

export function canGiveAnother(participant: Participant, question: Question): boolean {
  return (
    ["missed", "committed", "saved"].includes(question.status) &&
    (question.role === "main" || question.role === "replacement") &&
    participant.contentDeletedAt === null &&
    participant.answerMode !== "in_person" &&
    ["in_progress", "submitted"].includes(participant.status)
  );
}

/** Without an id, everyone in the check. Returns how many were approved. */
export function approve(check: Check, participantId?: string): number {
  return getDb()
    .update(participants)
    .set({ status: "ready" })
    .where(
      and(
        eq(participants.checkId, check.id),
        eq(participants.status, "awaiting_approval"),
        ne(participants.answerMode, "in_person"),
        isNull(participants.contentDeletedAt),
        participantId === undefined ? undefined : eq(participants.id, participantId),
      ),
    )
    .run().changes;
}

export function nextToApprove(checkId: string): string | null {
  return (
    getDb()
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.checkId, checkId), eq(participants.status, "awaiting_approval"), ne(participants.answerMode, "in_person"), isNull(participants.contentDeletedAt)))
      .orderBy(asc(participants.labelKey))
      .get()?.id ?? null
  );
}

export const wordingField = z
  .string()
  .transform(oneLine)
  .pipe(z.string().min(5, "Write a question.").max(300, "Use at most 300 characters."));

/** The question must still be unseen at the moment of writing, not only when the page was made. */
function change(db: Tx, question: Question, values: Partial<typeof questions.$inferInsert>): Problem {
  const done = db
    .update(questions)
    .set({ edited: true, ...values })
    .where(and(eq(questions.id, question.id), eq(questions.status, "pending")))
    .run().changes;
  return done ? null : SHOWN;
}

/** New wording for the same sentence, or an own question about the whole work. */
export function changeWording({ participant, question }: OwnQ, text: string, whole: boolean): Problem {
  if (!canChange(participant, question)) return SHOWN;
  if (text === question.text && !(whole && question.passageStart !== null)) return null;
  return change(getDb(), question, { text, ...(whole ? { passageStart: null, passageEnd: null, type: "whole" } : {}) });
}

function textOf(db: Tx, participantId: string): string | null {
  return db.select({ text: submissions.text }).from(submissions).where(eq(submissions.participantId, participantId)).get()?.text ?? null;
}

/** The best sentences that can carry a question, in the order of the text. */
export function sentenceChoices(check: Check, text: string, limit = 40): Candidate[] {
  const types = new Set(readTemplates(check).flatMap((item) => (item.on ? [item.type as string] : [])));
  return findCandidates(text, check.promptText)
    .filter((item) => types.has(item.type))
    .sort((a, b) => b.score - a.score || a.start - b.start)
    .slice(0, limit)
    .sort((a, b) => a.start - b.start);
}

function ofStudent(db: Tx, participantId: string): Question[] {
  return db.select().from(questions).where(eq(questions.participantId, participantId)).orderBy(asc(questions.position)).all();
}

export function chooseSentence({ check, participant, question }: OwnQ, start: number): Problem {
  if (!canChange(participant, question)) return SHOWN;
  const db = getDb();
  const text = textOf(db, participant.id);
  if (text === null) return "There is no text to choose from.";
  const target = sentenceChoices(check, text, Infinity).find((item) => item.start === start);
  if (!target) return "Choose one of the sentences.";
  const made = fillTemplate(target, {
    templates: readTemplates(check),
    seed: seedFor(participant.id),
    used: new Set(ofStudent(db, participant.id).map((q) => q.templateId)),
    uses: wordUses(text.slice(0, usedLength(text))),
  });
  return change(db, question, { templateId: made.templateId, type: made.type, text: made.text, passageStart: made.start, passageEnd: made.end });
}

/** The two questions trade places. */
export function swapWithReserve({ participant, question }: OwnQ, reserveId: string): Problem {
  if (!canChange(participant, question)) return SHOWN;
  return getDb().transaction((tx) => {
    const reserve = ofStudent(tx, participant.id).find((q) => q.id === reserveId && q.role === "reserve");
    if (!reserve) return "This spare question is not there any more. Reload the page.";
    const problem = change(tx, question, { role: "reserve", position: reserve.position, edited: question.edited });
    if (problem) return problem;
    tx.update(questions).set({ role: question.role, position: question.position, edited: true }).where(eq(questions.id, reserve.id)).run();
    return null;
  });
}

/** For a missed or failed answer. The old question and its answer stay in the history. */
export function giveAnother({ check, participant, question }: OwnQ, now = Date.now()): Problem {
  if (!canGiveAnother(participant, question)) return "This question can't be replaced now. Reload the page.";
  if (!isOpen(check, now)) return "The check is closed. Set a later closing date first, then give another question.";
  return getDb().transaction((tx) => {
    const changed = tx
      .update(questions)
      .set({ role: "replaced" })
      .where(and(eq(questions.id, question.id), inArray(questions.role, ["main", "replacement"])))
      .run().changes;
    if (!changed) return "This question has been replaced already.";
    const all = ofStudent(tx, participant.id);
    const position = Math.max(...all.map((q) => q.position)) + 1;
    const reserve = all.find((q) => q.role === "reserve");
    if (reserve) tx.update(questions).set({ role: "replacement", position }).where(eq(questions.id, reserve.id)).run();
    else {
      const made = fillTemplate(null, {
        templates: readTemplates(check),
        seed: seedFor(participant.id),
        used: new Set(all.map((q) => q.templateId)),
        uses: new Map(),
      });
      tx.insert(questions)
        .values({ id: newId(), participantId: participant.id, position, role: "replacement", templateId: made.templateId, type: made.type, text: made.text })
        .run();
    }
    tx.delete(scores).where(eq(scores.questionId, question.id)).run();
    tx.update(reviews).set({ reviewedAt: null }).where(eq(reviews.participantId, participant.id)).run();
    tx.update(participants).set({ status: "in_progress", submittedAt: null }).where(eq(participants.id, participant.id)).run();
    return null;
  });
}

/** The old private link stops working at once. */
export function newLink(participant: Participant): void {
  getDb().update(participants).set({ tokenVersion: sql`${participants.tokenVersion} + 1` }).where(eq(participants.id, participant.id)).run();
}

export type StudentQuestion = Question & { answered: boolean };
export function studentDetail(participantId: string): { text: string | null; asked: StudentQuestion[]; reserve: Question[]; replaced: StudentQuestion[] } {
  const db = getDb();
  const done = new Set(
    db
      .select({ id: answers.questionId })
      .from(answers)
      .innerJoin(questions, eq(questions.id, answers.questionId))
      .where(and(eq(questions.participantId, participantId), sql`${answers.committedAt} is not null`))
      .all()
      .map((row) => row.id),
  );
  const all = ofStudent(db, participantId).map((q) => ({ ...q, answered: done.has(q.id) }));
  return {
    text: textOf(db, participantId),
    asked: all.filter((q) => q.role === "main" || q.role === "replacement"),
    reserve: all.filter((q) => q.role === "reserve"),
    replaced: all.filter((q) => q.role === "replaced"),
  };
}
