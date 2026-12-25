import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { checks, participants, questions, teachers, type Check, type Participant, type Teacher } from "@/db/schema";
import { DAY, createCheck, openCheck, readTemplates, saveTemplates, type NewCheck } from "@/lib/checks";
import { newId } from "@/lib/ids";
import { DEFAULT_RUBRIC } from "@/lib/marking";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { limits } from "@/lib/rate-limit";
import { enter, submitWork } from "@/lib/students";

/** Every test gets its own real folder and database. */
export function withTempData(): void {
  let dir = "";
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vivaslip-"));
    process.env.DATA_DIR = dir;
    limits.entry.reset();
    delete process.env.APP_SECRET;
    delete process.env.APP_URL;
    delete process.env.MAX_STORAGE_MB;
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

export const NOW = 1_800_000_000_000;

let counter = 0;
/** A teacher with an open check, ready for students. */
export async function openTestCheck(change: Partial<NewCheck> = {}, now = NOW): Promise<{ teacher: Teacher; check: Check }> {
  const email = `teacher${++counter}@school.example`;
  const teacher = getDb()
    .insert(teachers)
    .values({ id: newId(), email, name: `Teacher ${counter}`, passwordHash: "x", createdAt: now })
    .returning()
    .get();
  const check = createCheck(
    teacher,
    {
      title: "Essay 2",
      promptText: "",
      labelKind: "name",
      entry: "link",
      questionCount: 3,
      thinkSeconds: 30,
      answerSeconds: 60,
      questionMode: "auto",
      allowTypedForAll: false,
      contact: email,
      closesAt: now + 14 * DAY,
      retentionDays: 30,
      rubric: [...DEFAULT_RUBRIC],
      ...change,
    },
    now,
  );
  saveTemplates(check, readTemplates(check), true);
  const problem = openCheck(freshCheck(check.id), { permission: true, age: true }, now);
  if (problem) throw new Error(problem);
  return { teacher, check: freshCheck(check.id) };
}

export const freshCheck = (id: string): Check => getDb().select().from(checks).where(eq(checks.id, id)).get()!;
export const freshStudent = (id: string): Participant => getDb().select().from(participants).where(eq(participants.id, id)).get()!;
export const questionsOf = (participantId: string) =>
  getDb().select().from(questions).where(eq(questions.participantId, participantId)).orderBy(questions.position).all();

export function enterTestStudent(check: Check, label = "Sam Lee", now = NOW): Participant {
  const result = enter(check, label, true, now);
  if (!result.ok) throw new Error(result.reason);
  return result.participant;
}

/** Agreed, and the sample text is sent. */
export function readyStudent(check: Check, label = "Sam Lee", now = NOW): Participant {
  const participant = enterTestStudent(check, label, now);
  const problem = submitWork(check, participant, SAMPLE_TEXT, now);
  if (problem) throw new Error(problem);
  return freshStudent(participant.id);
}
