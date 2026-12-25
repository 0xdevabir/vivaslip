import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { GET as audioRoute } from "@/app/api/audio/[answerId]/route";
import { getDb, rawDb } from "@/db/client";
import { answers, checks, deletionLog, participants, questions, reviews, scores, submissions, teachers, type Check, type Teacher } from "@/db/schema";
import { createSession } from "@/lib/accounts";
import { commitAnswer, questionList, saveDraft, showQuestion } from "@/lib/answers";
import { audioDir } from "@/lib/audio-store";
import { DAY, updateOpened } from "@/lib/checks";
import { newId } from "@/lib/ids";
import { DEFAULT_RUBRIC } from "@/lib/marking";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { feedbackFor, resultRows, shareFeedback } from "@/lib/results";
import { HOUR, deleteAccount, deleteCheck, deleteStudent, purge } from "@/lib/retention";
import { reviewPayload, reviewQueue, saveReview, setScore } from "@/lib/review";
import { agree, submitWork } from "@/lib/students";
import { audioFor, saveUpload } from "@/lib/upload";
import { enterTestStudent, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();

const files = () => (fs.existsSync(audioDir()) ? fs.readdirSync(audioDir(), { recursive: true }).map(String).filter((name) => name.endsWith(".bin")) : []);
const log = () => getDb().select().from(deletionLog).all().map(({ reason, files, participants }) => ({ reason, files, participants }));
const sound = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(3000, 7)]);

/** One recorded answer that has arrived, scored 3, with a comment. */
async function recorded(teacher: Teacher, check: Check, label: string, now: number) {
  const student = readyStudent(check, label, now);
  const who = () => ({ check: freshCheck(check.id), participant: freshStudent(student.id), teacherName: teacher.name });
  const questionId = questionList(student.id)[0]!.id;
  showQuestion(who(), questionId, now);
  const input = { kind: "audio" as const, sha256: createHash("sha256").update(sound).digest("hex"), bytes: sound.length, mime: "audio/webm" as const, durationMs: 9000, reason: "finished" as const };
  const result = commitAnswer(who(), questionId, input, now + 1000);
  if (!result.ok || !result.answerId) throw new Error("not committed");
  expect(await saveUpload(who(), result.answerId, new Blob([new Uint8Array(sound)]).stream(), () => now + 2000)).toEqual({ ok: true });
  getDb().update(participants).set({ status: "submitted", submittedAt: now }).where(eq(participants.id, student.id)).run();
  setScore(teacher.id, questionId, 3);
  saveReview(teacher.id, student.id, { comment: "Clear.", talk: false, activeSeconds: 60, done: true }, now + 3000);
  return { id: student.id, answerId: result.answerId, questionId, who };
}

describe("on the date the student was told", () => {
  it("deletes audio, text, wording and typed answers, and keeps names, scores and comments", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({ closesAt: now + DAY, retentionDays: 7 }, now);
    const due = await recorded(teacher, check, "Ana", now);
    const typed = readyStudent(check, "Typed", now);
    getDb().insert(answers).values({ id: newId(), questionId: questionsOf(typed.id)[0]!.id, kind: "typed", typedText: "Because.", committedAt: now, uploadedAt: now }).run();
    const other = await openTestCheck({ closesAt: now + 2 * DAY, retentionDays: 7 }, now);
    const later = await recorded(other.teacher, other.check, "Bo", now);
    shareFeedback(check, true, now);
    expect(files()).toHaveLength(2);

    const before = now + 8 * DAY - 1;
    expect(purge(before)).toMatchObject({ students: 0, files: 0 });
    expect(audioFor(teacher.id, due.answerId, before).ok).toBe(true);
    // The hour between the date and the clean-up: the file is still there, and nobody gets it.
    const date = now + 8 * DAY;
    expect(audioFor(teacher.id, due.answerId, date)).toEqual({ ok: false, status: 410 });
    expect(files()).toHaveLength(2);

    expect(purge(date)).toEqual({ students: 2, files: 1, checks: 0, strays: 0, failed: 0 });
    expect(audioFor(teacher.id, due.answerId, date)).toEqual({ ok: false, status: 410 });
    expect(files()).toHaveLength(1);
    for (const id of [due.id, typed.id]) {
      expect(getDb().select().from(submissions).where(eq(submissions.participantId, id)).all()).toEqual([]);
      expect(questionsOf(id).every((q) => q.text === "" && q.passageStart === null && q.passageEnd === null)).toBe(true);
      expect(freshStudent(id).contentDeletedAt).toBe(date);
    }
    expect(getDb().select().from(answers).all().filter((a) => a.typedText !== null)).toEqual([]);
    expect(getDb().select().from(answers).where(eq(answers.id, due.answerId)).get()).toMatchObject({ fileName: null, sha256: null, durationMs: 9000 });

    expect(freshStudent(due.id).label).toBe("Ana");
    expect(getDb().select().from(scores).where(eq(scores.questionId, due.questionId)).get()?.score).toBe(3);
    expect(getDb().select().from(reviews).where(eq(reviews.participantId, due.id)).get()?.comment).toBe("Clear.");
    expect(feedbackFor(freshCheck(check.id), freshStudent(due.id))).toMatchObject({ comment: "Clear.", items: [{ text: "", score: 3 }, {}, {}] });
    expect(resultRows(check, date)[1]).toEqual(expect.arrayContaining(["Ana", "Marked", 3, "Clear.", expect.stringContaining("Question 1: Recording deleted")]));
    expect(reviewPayload(teacher.id, due.id, date)).toMatchObject({ deleted: true, text: null });
    expect(audioFor(other.teacher.id, later.answerId, date).ok).toBe(true);
    expect(questionsOf(later.id).every((q) => q.text)).toBe(true);
    expect(log()).toEqual([{ reason: "retention", files: 1, participants: 2 }]);

    expect(purge(date + HOUR)).toEqual({ students: 0, files: 0, checks: 0, strays: 0, failed: 0 });
    expect(log()).toHaveLength(1);
  });

  it("answers 410 over HTTP before and after the clean-up", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({}, now);
    const { answerId, id } = await recorded(teacher, check, "Ana", now);
    const cookie = `vs_teacher=${createSession(teacher.id).token}`;
    const listen = async () => (await audioRoute(new Request("http://localhost/x", { headers: { cookie } }), { params: Promise.resolve({ answerId }) })).status;
    expect(await listen()).toBe(200);
    getDb().update(participants).set({ deleteContentAt: Date.now() - 1 }).where(eq(participants.id, id)).run();
    expect(await listen()).toBe(410);
    purge();
    expect(await listen()).toBe(410);
    expect(files()).toEqual([]);
  });

  it("leaves no old text in the database file or its log", async () => {
    const now = Date.now();
    const { check } = await openTestCheck({ closesAt: now + DAY, retentionDays: 7 }, now);
    readyStudent(check, "Ana", now);
    const dir = process.env.DATA_DIR!;
    const all = () => ["vivaslip.db", "vivaslip.db-wal"].map((name) => fs.readFileSync(path.join(dir, name), "latin1")).join("");
    const piece = SAMPLE_TEXT.slice(40, 90);
    rawDb().pragma("wal_checkpoint(PASSIVE)");
    expect(all()).toContain(piece);
    purge(now + 8 * DAY);
    expect(all()).not.toContain(piece);
  });

  it("lets nothing start again when the check is opened for longer", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({ closesAt: now + DAY, retentionDays: 7 }, now);
    const ready = readyStudent(check, "Ready", now);
    const writing = enterTestStudent(check, "Writing", now);
    const date = now + 8 * DAY;
    updateOpened(freshCheck(check.id), { closesAt: now + 30 * DAY, contact: "x@school.example", retentionDays: 7, allowTypedForAll: false, rubric: [...DEFAULT_RUBRIC], title: "Essay 2" });
    const who = () => ({ check: freshCheck(check.id), participant: freshStudent(ready.id) });
    const first = questionList(ready.id)[0]!.id;
    // Before the clean-up has run, and after it.
    for (const at of [date, date + HOUR]) {
      expect(showQuestion(who(), first, at)).toMatchObject({ ok: false, status: 404 });
      expect(saveDraft(who(), first, "x", at)).toMatchObject({ ok: false });
      expect(submitWork(freshCheck(check.id), freshStudent(writing.id), SAMPLE_TEXT, at)).toMatch(/deleted/);
      expect(agree(freshCheck(check.id), freshStudent(writing.id), at)).toBe(false);
      purge(at);
    }
    expect(reviewQueue(check.id, date)).toEqual([]);
    // Deleting the student is the way back in.
    expect(deleteStudent(writing.id, date)).toBe(true);
    expect(enterTestStudent(freshCheck(check.id), "Writing", date).status).toBe("invited");
    expect(teacher.id).toBe(freshCheck(check.id).teacherId);
  });

  it("deletes names, scores and comments a year after the check closed", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({ closesAt: now + DAY, retentionDays: 7 }, now);
    await recorded(teacher, check, "Ana", now);
    const kept = await openTestCheck({ closesAt: now + 2 * DAY }, now);
    const draft = getDb().select().from(checks).where(eq(checks.id, kept.check.id)).get()!;
    getDb().insert(checks).values({ ...draft, id: "draft", code: "DRAFT234", status: "draft", closesAt: now }).run();
    purge(now + 366 * DAY - 1);
    expect(getDb().select().from(checks).all()).toHaveLength(3);
    expect(purge(now + 366 * DAY)).toMatchObject({ checks: 1 });
    expect(getDb().select().from(checks).all().map((row) => row.id).sort()).toEqual([kept.check.id, "draft"].sort());
    expect(getDb().select().from(participants).all()).toEqual([]);
    expect(log().at(-1)).toEqual({ reason: "records", files: 0, participants: 1 });
  });
});

describe("files", () => {
  it("removes files without a row and unfinished uploads after an hour, and nothing else", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({}, now);
    await recorded(teacher, check, "Ana", now);
    const own = files();
    const old = new Date(now - 2 * HOUR);
    const put = (name: string, at?: Date) => {
      const file = path.join(audioDir(), name);
      fs.writeFileSync(file, "x");
      if (at) fs.utimesSync(file, at, at);
    };
    fs.utimesSync(path.join(audioDir(), own[0]!), old, old);
    put(`${newId()}.bin`, old);
    put(path.join("tmp", `${newId()}.bin`), old);
    put(`${newId()}.bin`);
    put(path.join("tmp", `${newId()}.bin`));
    put("notes.txt", old);
    expect(purge(now)).toMatchObject({ strays: 2, failed: 0 });
    expect(files()).toHaveLength(3);
    expect(files()).toEqual(expect.arrayContaining(own));
    expect(fs.existsSync(path.join(audioDir(), "notes.txt"))).toBe(true);
  });

  it("keeps the row when a file can't be removed, says so, and finishes later", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({ closesAt: now + DAY, retentionDays: 7 }, now);
    const { id, answerId } = await recorded(teacher, check, "Ana", now);
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    fs.chmodSync(audioDir(), 0o500);
    try {
      expect(deleteStudent(id, now)).toBe(false);
      expect(deleteCheck(check.id, now)).toBe(false);
      expect(deleteAccount(teacher.id, now)).toBe(false);
      expect(purge(now + 8 * DAY)).toMatchObject({ students: 0, failed: 1 });
    } finally {
      fs.chmodSync(audioDir(), 0o700);
    }
    expect(said.mock.calls.flat().join(" ")).toContain(answerId);
    said.mockRestore();
    expect(freshStudent(id).contentDeletedAt).toBeNull();
    expect(getDb().select().from(answers).where(eq(answers.id, answerId)).get()?.fileName).toBeTruthy();
    expect(purge(now + 8 * DAY)).toMatchObject({ students: 1, files: 1, failed: 0 });
    expect(files()).toEqual([]);
    expect(freshStudent(id).contentDeletedAt).toBe(now + 8 * DAY);
  });

  it("counts a file that is already gone as deleted", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({}, now);
    const { id } = await recorded(teacher, check, "Ana", now);
    fs.rmSync(path.join(audioDir(), files()[0]!));
    expect(deleteStudent(id, now)).toBe(true);
    expect(freshStudent(id)).toBeUndefined();
  });
});

describe("delete now", () => {
  it("removes one student, one check or the whole account, files included", async () => {
    const now = Date.now();
    const { teacher, check } = await openTestCheck({}, now);
    const ana = await recorded(teacher, check, "Ana", now);
    await recorded(teacher, check, "Bo", now);
    const other = await openTestCheck({}, now);
    await recorded(other.teacher, other.check, "Cem", now);
    const rows = () => [checks, participants, submissions, questions, answers, scores, reviews].map((table) => getDb().select().from(table).all().length);
    const one = rows();

    expect(deleteStudent(ana.id, now)).toBe(true);
    expect(files()).toHaveLength(2);
    expect(rows()).toEqual([one[0], 2, 2, (one[3]! / 3) * 2, 2, 2, 2]);
    expect(deleteCheck(check.id, now)).toBe(true);
    expect(files()).toHaveLength(1);
    expect(getDb().select().from(teachers).all()).toHaveLength(2);
    expect(deleteAccount(other.teacher.id, now)).toBe(true);
    expect(files()).toEqual([]);
    expect(rows()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(getDb().select().from(teachers).all().map((row) => row.id)).toEqual([teacher.id]);
    expect(log()).toEqual([
      { reason: "student", files: 1, participants: 1 },
      { reason: "check", files: 1, participants: 1 },
      { reason: "account", files: 1, participants: 1 },
    ]);
  });
});
