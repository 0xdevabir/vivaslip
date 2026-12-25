import { isGone, openQuestionOf } from "./answers";
import { createHash } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { checks, participants, questions, submissions, type Check, type Participant } from "@/db/schema";
import { DAY, isOpen, readTemplates } from "./checks";
import { newId } from "./ids";
import { countWords, generate, prepareText, type GeneratedQuestion } from "./questions";
import { limits } from "./rate-limit";
import { timesFor } from "./timing";

export const NOTICE_VERSION = "2026-12-25";
export const MAX_STUDENTS = 300;
export const WORDS = { min: 120, max: 10_000 };
export const MAX_CHARACTERS = 60_000;

export const labelField = (kind: Check["labelKind"]) =>
  z
    .string()
    .transform((value) => value.normalize("NFC").replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, kind === "id" ? "Write your student ID." : "Write your name.")
        .max(80, "Use at most 80 characters."),
    );

/** Two labels are the same if only spaces or capitals differ. */
export function labelKey(label: string): string {
  return label.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function findCheckByCode(code: string): Check | null {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 8) return null;
  const check = getDb().select().from(checks).where(eq(checks.code, clean)).get();
  return check && check.status !== "draft" ? check : null;
}

/** Everything the notice promises. If any of it changes while someone reads, they read it again. */
export function noticeFacts(check: Check, participant?: Pick<Participant, "answerMode" | "timeFactor">) {
  const typed = participant?.answerMode === "typed";
  const times = timesFor(check, participant?.timeFactor ?? 1);
  const facts = {
    typed,
    count: check.questionCount,
    think: Math.round(times.thinkMs / 1000),
    answer: Math.round((typed ? times.typedMs : times.answerMs) / 1000),
    deleteAt: check.closesAt + check.retentionDays * DAY,
  };
  return { ...facts, version: `${NOTICE_VERSION}|${Object.values(facts).join("|")}` };
}
export type NoticeFacts = ReturnType<typeof noticeFacts>;

export type EnterResult = { ok: true; participant: Participant } | { ok: false; reason: "closed" | "list" | "taken" | "full" | "busy" };

/** Makes the student's row. `agree: false` is "I need another way": only the label is saved. */
export function enter(check: Check, label: string, agree: boolean, now = Date.now()): EnterResult {
  if (!isOpen(check, now)) return { ok: false, reason: "closed" };
  if (check.entry !== "link") return { ok: false, reason: "list" };
  if (!limits.entry.take(check.id, now)) return { ok: false, reason: "busy" };
  return getDb().transaction((tx): EnterResult => {
    const count = tx.select({ n: sql<number>`count(*)` }).from(participants).where(eq(participants.checkId, check.id)).get()?.n ?? 0;
    if (count >= MAX_STUDENTS) return { ok: false, reason: "full" };
    const rows = tx
      .insert(participants)
      .values({ id: newId(), checkId: check.id, label, labelKey: labelKey(label), createdAt: now })
      .onConflictDoNothing({ target: [participants.checkId, participants.labelKey] })
      .returning()
      .all();
    const made = rows[0];
    if (!made) return { ok: false, reason: "taken" };
    if (agree) recordAgreement(tx, check, made, now);
    else askForAnotherWay(tx, check, made, now);
    return { ok: true, participant: tx.select().from(participants).where(eq(participants.id, made.id)).get()! };
  });
}

function recordAgreement(db: Tx, check: Check, participant: Participant, now: number): boolean {
  return (
    db
      .update(participants)
      .set({ agreedAt: now, noticeVersion: NOTICE_VERSION, deleteContentAt: noticeFacts(check, participant).deleteAt })
      .where(and(eq(participants.id, participant.id), eq(participants.status, "invited"), isNull(participants.agreedAt)))
      .run().changes > 0
  );
}

export function agree(check: Check, participant: Participant, now = Date.now()): boolean {
  if (!isOpen(check, now)) return false;
  return recordAgreement(getDb(), check, participant, now);
}

/** Where the teacher lets everyone type, there is nothing to ask: the student switches at once. */
export function askForAnotherWay(db: Tx, check: Check, participant: Participant, now = Date.now()): "typed" | "asked" | "open" {
  // The kind of answer can't change under a question that is on the screen.
  if (openQuestionOf(db, participant.id)) return "open";
  if (check.allowTypedForAll && participant.answerMode === "audio") {
    db.update(participants).set({ answerMode: "typed" }).where(eq(participants.id, participant.id)).run();
    return "typed";
  }
  db.update(participants)
    .set({ otherWayRequestedAt: sql`coalesce(${participants.otherWayRequestedAt}, ${now})` })
    .where(eq(participants.id, participant.id))
    .run();
  return "asked";
}

export const workInput = z.string().max(MAX_CHARACTERS, "This text is too long. Send at most 60,000 characters.");

export function workProblem(text: string): string | null {
  if (text.length > MAX_CHARACTERS) return "This text is too long. Send at most 60,000 characters.";
  const count = countWords(text);
  if (count < WORDS.min) return `This is ${count} ${count === 1 ? "word" : "words"}. Send at least ${WORDS.min}, so there is enough to ask about.`;
  if (count > WORDS.max) return `This is ${count.toLocaleString("en-GB")} words. Send at most ${WORDS.max.toLocaleString("en-GB")}.`;
  return null;
}

export function seedFor(participantId: string): number {
  return createHash("sha256").update(participantId).digest().readUInt32BE(0);
}

export function insertQuestions(db: Tx, participantId: string, set: { main: GeneratedQuestion[]; reserve: GeneratedQuestion[] }): void {
  const rows = [
    ...set.main.map((question) => ({ question, role: "main" as const })),
    ...set.reserve.map((question) => ({ question, role: "reserve" as const })),
  ].map(({ question, role }, position) => ({
    id: newId(),
    participantId,
    position,
    role,
    templateId: question.templateId,
    type: question.type,
    text: question.text,
    passageStart: question.start,
    passageEnd: question.end,
  }));
  db.insert(questions).values(rows).run();
}

/** Saves the work and its questions together, or neither. */
export function submitWork(check: Check, participant: Participant, raw: string, now = Date.now()): string | null {
  if (!isOpen(check, now)) return "This check has closed, so new work can't be sent.";
  if (isGone(participant, now)) return "The date your work is deleted has passed, so nothing can be sent. Ask your teacher.";
  if (raw.length > MAX_CHARACTERS) return workProblem(raw);
  const text = prepareText(raw);
  const problem = workProblem(text);
  if (problem) return problem;
  const set = generate(text, {
    count: check.questionCount,
    seed: seedFor(participant.id),
    prompt: check.promptText,
    templates: readTemplates(check),
  });
  if (participant.answerMode === "in_person") return "Your teacher will ask you the questions in person, so there is nothing to send.";
  return getDb().transaction((tx) => {
    const changed = tx
      .update(participants)
      .set({ status: check.questionMode === "approve" ? "awaiting_approval" : "ready" })
      .where(and(eq(participants.id, participant.id), eq(participants.status, "invited"), sql`${participants.agreedAt} is not null`))
      .run().changes;
    if (!changed) return "Your work has already been sent. Reload the page to continue.";
    tx.insert(submissions).values({ participantId: participant.id, text, wordCount: countWords(text), createdAt: now }).run();
    insertQuestions(tx, participant.id, set);
    return null;
  });
}

export function listStudents(checkId: string): Participant[] {
  return getDb().select().from(participants).where(eq(participants.checkId, checkId)).orderBy(asc(participants.labelKey)).all();
}
