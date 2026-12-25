import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { checks, participants, type Check, type Teacher } from "@/db/schema";
import { newCode, newId } from "./ids";
import { DEFAULT_RUBRIC } from "./marking";
import { DEFAULT_TEMPLATES, templateProblems, type Template } from "./questions";
import { TYPE_ORDER } from "./questions/templates";

export const DAY = 24 * 60 * 60_000;
export const MAX_DAYS_AHEAD = 120;

const whole = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `Write a number from ${min} to ${max}.` })
    .int(`Write a whole number from ${min} to ${max}.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} can be at most ${max}.`);

/** What can still change after the first student may have come in. */
export const alwaysEditable = z.object({
  title: z.string().trim().min(1, "Give the check a title.").max(120, "Use at most 120 characters."),
  contact: z.string().trim().min(3, "Say who students can ask about their data.").max(200, "Use at most 200 characters."),
  closesAt: z.coerce.number({ error: "Choose a date and time." }).int("Choose a date and time."),
  retentionDays: whole("Days to keep recordings", 7, 180),
  allowTypedForAll: z.boolean(),
  rubric: z
    .array(z.string().trim().min(1, "Give every score a name.").max(60, "Use at most 60 characters."))
    .length(4, "There are four scores."),
});

/** What the student notice promises. Fixed once the check is open. */
export const draftOnly = z.object({
  promptText: z.string().max(10_000, "Use at most 10,000 characters."),
  labelKind: z.enum(["name", "id"]),
  entry: z.enum(["link", "list"]),
  questionCount: whole("The number of questions", 1, 6),
  thinkSeconds: whole("Thinking time", 0, 120),
  answerSeconds: whole("Answer time", 30, 180),
  questionMode: z.enum(["auto", "approve"]),
});

const closeDate = (now: number) => (value: { closesAt: number }, context: z.RefinementCtx) => {
  if (value.closesAt <= now) context.addIssue({ code: "custom", path: ["closesAt"], message: "Choose a time that is still to come." });
  // One spare day, so "120 days" works in every time zone.
  else if (value.closesAt > now + (MAX_DAYS_AHEAD + 1) * DAY)
    context.addIssue({ code: "custom", path: ["closesAt"], message: `Choose a date within ${MAX_DAYS_AHEAD} days.` });
};

export const newCheckInput = (now: number) => draftOnly.extend(alwaysEditable.shape).superRefine(closeDate(now));
export const openCheckInput = (now: number, current: number) =>
  alwaysEditable.superRefine((value, context) => {
    // A closed check may keep the date it closed on.
    if (value.closesAt !== current) closeDate(now)(value, context);
  });

export type NewCheck = z.infer<typeof draftOnly> & z.infer<typeof alwaysEditable>;

const templateShape = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  type: z.enum(TYPE_ORDER as [Template["type"], ...Template["type"][]]),
  text: z.string().max(1000),
  on: z.boolean(),
});
export const templatesInput = z.array(templateShape).max(200);

export function readTemplates(check: Pick<Check, "templatesJson">): Template[] {
  return templatesInput.parse(JSON.parse(check.templatesJson));
}

export function readRubric(check: Pick<Check, "rubricJson">): string[] {
  return JSON.parse(check.rubricJson) as string[];
}

export function templatesHash(templates: readonly Template[]): string {
  return createHash("sha256")
    .update(JSON.stringify(templates.map(({ id, type, text, on }) => [id, type, text, on])))
    .digest("hex");
}

export function isOpen(check: Pick<Check, "status" | "closesAt">, now = Date.now()): boolean {
  return check.status === "open" && now < check.closesAt;
}

export type CheckState = "draft" | "open" | "closed";
export function checkState(check: Pick<Check, "status" | "closesAt">, now = Date.now()): CheckState {
  if (check.status === "draft") return "draft";
  return isOpen(check, now) ? "open" : "closed";
}

export function createCheck(teacher: Teacher, input: NewCheck, now = Date.now(), db: Tx = getDb()): Check {
  const { rubric, ...rest } = input;
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = db
      .insert(checks)
      .values({
        ...rest,
        id: newId(),
        teacherId: teacher.id,
        code: newCode(),
        rubricJson: JSON.stringify(rubric),
        templatesJson: JSON.stringify(DEFAULT_TEMPLATES),
        createdAt: now,
      })
      .onConflictDoNothing({ target: checks.code })
      .returning()
      .get() as Check | undefined;
    if (row) return row;
  }
  throw new Error("Could not find a free code.");
}

/** Deletion dates that students agreed to can only come closer. */
function bringDeletionForward(db: Tx, checkId: string, deleteAt: number): void {
  db.update(participants)
    .set({ deleteContentAt: sql`min(${participants.deleteContentAt}, ${deleteAt})` })
    .where(and(eq(participants.checkId, checkId), sql`${participants.deleteContentAt} is not null`))
    .run();
}

export function updateDraft(check: Check, input: NewCheck): void {
  const { rubric, ...rest } = input;
  getDb()
    .update(checks)
    .set({ ...rest, rubricJson: JSON.stringify(rubric) })
    .where(and(eq(checks.id, check.id), eq(checks.status, "draft")))
    .run();
}

/** For a check that is open or closed. A later date opens a closed check again. */
export function updateOpened(check: Check, input: z.infer<typeof alwaysEditable>, now = Date.now()): void {
  const { rubric, ...rest } = input;
  getDb().transaction((tx) => {
    const reopening = !isOpen(check, now) && input.closesAt > now;
    tx.update(checks)
      .set({ ...rest, rubricJson: JSON.stringify(rubric), status: input.closesAt > now ? "open" : "closed" })
      .where(eq(checks.id, check.id))
      .run();
    bringDeletionForward(tx, check.id, input.closesAt + input.retentionDays * DAY);
    if (reopening) continueUnfinished(tx, check.id);
  });
}

/** Students who ran out of days, not questions, may go on when the check opens again. */
function continueUnfinished(db: Tx, checkId: string): void {
  db.run(sql`
    update participants set status = 'in_progress', submitted_at = null
    where check_id = ${checkId} and status = 'submitted' and answer_mode <> 'in_person' and content_deleted_at is null
      and not exists (select 1 from reviews r where r.participant_id = participants.id and r.reviewed_at is not null)
      and exists (select 1 from questions q where q.participant_id = participants.id
                  and q.role in ('main','replacement') and q.status = 'pending')`);
}

/** Saves the questions together with the fact that the teacher saw a preview made with exactly these. */
export function saveTemplates(check: Check, templates: Template[], previewed: boolean): Record<string, string> {
  if (check.status !== "draft") return { all: "Questions are fixed once a check is open." };
  const problems = templateProblems(templates);
  if (Object.keys(problems).length) return problems;
  const hash = templatesHash(templates);
  getDb()
    .update(checks)
    .set({ templatesJson: JSON.stringify(templates), templatesPreviewedHash: previewed ? hash : null })
    .where(and(eq(checks.id, check.id), eq(checks.status, "draft")))
    .run();
  return {};
}

export function hasPreview(check: Check): boolean {
  return check.templatesPreviewedHash === templatesHash(readTemplates(check));
}

export type OpenProblem = "preview" | "permission" | "age" | "date" | "status";

export function openCheck(check: Check, confirmed: { permission: boolean; age: boolean }, now = Date.now()): OpenProblem | null {
  if (check.status !== "draft") return "status";
  if (!hasPreview(check)) return "preview";
  if (!confirmed.permission) return "permission";
  if (!confirmed.age) return "age";
  if (check.closesAt <= now) return "date";
  getDb().update(checks).set({ status: "open", permissionConfirmedAt: now }).where(eq(checks.id, check.id)).run();
  return null;
}

export function closeCheck(check: Check, now = Date.now()): void {
  if (!isOpen(check, now)) return;
  getDb().transaction((tx) => {
    tx.update(checks).set({ status: "closed", closesAt: now }).where(eq(checks.id, check.id)).run();
    bringDeletionForward(tx, check.id, now + check.retentionDays * DAY);
  });
}

export function listChecks(teacherId: string): Check[] {
  return getDb().select().from(checks).where(eq(checks.teacherId, teacherId)).orderBy(desc(checks.createdAt)).all();
}

export const defaultRubric = [...DEFAULT_RUBRIC];
