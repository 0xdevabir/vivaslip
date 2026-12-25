import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb, rawDb } from "@/db/client";
import { answers, participants } from "@/db/schema";
import { POST as showRoute } from "@/app/api/student/questions/[id]/show/route";
import { commitAnswer, openQuestionOf, passageWithContext, questionList, saveDraft, settle, showQuestion, startRecording, type CommitInput } from "@/lib/answers";
import { DAY } from "@/lib/checks";
import { prepareText } from "@/lib/questions";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { studentToken } from "@/lib/student-links";
import { answerStart, inWords, lateSeconds, phaseOf, spokenDeadline, timesFor, tooLate, typedDeadline } from "@/lib/timing";
import { NOW, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();
const S = 1000;
const audio = (change: Partial<Extract<CommitInput, { kind: "audio" }>> = {}): CommitInput => ({
  kind: "audio",
  sha256: "a".repeat(64),
  bytes: 200_000,
  mime: "audio/webm",
  durationMs: 58_000,
  reason: "finished",
  ...change,
});

async function setUp(change = {}, student: Partial<typeof participants.$inferInsert> = {}) {
  const { check } = await openTestCheck(change);
  const made = readyStudent(check);
  if (Object.keys(student).length) getDb().update(participants).set(student).where(eq(participants.id, made.id)).run();
  const who = () => ({ check: freshCheck(check.id), participant: freshStudent(made.id) });
  const ids = questionList(made.id).map((q) => q.id) as [string, string, string];
  return { who, ids, status: () => questionList(made.id).map((q) => q.status) };
}
const answerRow = (id: string) => getDb().select().from(answers).where(eq(answers.questionId, id)).get();

describe("time table (think 30, answer 60, shown at 0)", () => {
  const times = timesFor({ thinkSeconds: 30, answerSeconds: 60 }, 1);
  const deadline = (reported?: number) => spokenDeadline(answerStart(0, times.thinkMs, reported), times.answerMs);
  it("record-start at 30", () => {
    expect(deadline(30 * S)).toBe(105 * S);
    expect(lateSeconds(105 * S, 100 * S)).toBe(0);
    expect(lateSeconds(105 * S, 112 * S)).toBe(7);
    expect(lateSeconds(105 * S, 105 * S + 1)).toBe(1);
    expect(lateSeconds(105 * S, 705 * S)).toBe(600);
    expect(tooLate(105 * S, 705 * S)).toBe(false);
    expect(tooLate(105 * S, 706 * S)).toBe(true);
  });
  it("record-start at 55 or never", () => {
    expect(answerStart(0, times.thinkMs, 55 * S)).toBe(40 * S);
    expect(deadline(55 * S)).toBe(115 * S);
    expect(deadline()).toBe(115 * S);
  });
  it("time factor 1.5 and typed", () => {
    const more = timesFor({ thinkSeconds: 30, answerSeconds: 60 }, 1.5);
    expect(spokenDeadline(answerStart(0, more.thinkMs, 45 * S), more.answerMs)).toBe(150 * S);
    expect(typedDeadline(0, times)).toBe(165 * S);
  });
});

describe("where a question stands on the student's page", () => {
  const clock = { typed: false, shownAt: 0, startedAt: null, thinkMs: 30 * S, answerMs: 60 * S };
  it("comes back after a reload with the time that is really left", () => {
    expect(phaseOf({ ...clock, now: 0 })).toEqual({ at: "think", leftMs: 30 * S });
    expect(phaseOf({ ...clock, now: 12 * S })).toEqual({ at: "think", leftMs: 18 * S });
    expect(phaseOf({ ...clock, now: 35 * S })).toEqual({ at: "answer", leftMs: 60 * S });
    expect(phaseOf({ ...clock, now: 70 * S })).toEqual({ at: "answer", leftMs: 30 * S });
    expect(phaseOf({ ...clock, startedAt: 10 * S, now: 20 * S })).toEqual({ at: "answer", leftMs: 50 * S });
    expect(phaseOf({ ...clock, startedAt: 10 * S, now: 68_001 })).toEqual({ at: "over" });
    expect(phaseOf({ ...clock, now: 500 * S })).toEqual({ at: "over" });
    expect(phaseOf({ ...clock, typed: true, answerMs: 120 * S, now: 100 * S })).toEqual({ at: "answer", leftMs: 50 * S });
  });
  it("says times in words", () => {
    expect([30, 60, 61, 90, 150].map((s) => inWords(s * S))).toEqual([
      "30 seconds",
      "1 minute",
      "1 minute and 1 second",
      "1 minute and 30 seconds",
      "2 minutes and 30 seconds",
    ]);
  });
});

describe("timed questions", () => {
  it("follows the same table through the database", async () => {
    for (const [start, commit, late, ok] of [
      [30, 100, 0, true],
      [30, 112, 7, true],
      [30, 705, 600, true],
      [30, 706, 0, false],
      [55, 116, 1, true],
      [null, 115, 0, true],
    ] as const) {
      const { who, ids, status } = await setUp();
      expect(showQuestion(who(), ids[0], NOW).ok).toBe(true);
      if (start !== null) startRecording(who(), ids[0], NOW + start * S);
      const result = commitAnswer(who(), ids[0], audio(), NOW + commit * S);
      expect(result.ok).toBe(ok);
      if (ok) expect(answerRow(ids[0])?.lateSeconds).toBe(late);
      else expect(result).toMatchObject({ status: 409, code: "too_late" });
      expect(status()[0]).toBe(ok ? "committed" : "missed");
      // Late or missed, the next question is always possible.
      expect(showQuestion(who(), ids[1], NOW + 800 * S).ok).toBe(true);
    }
  });

  it("shows a question once: asking again gives the same times", async () => {
    const { who, ids } = await setUp();
    const first = showQuestion(who(), ids[0], NOW);
    const again = showQuestion(who(), ids[0], NOW + 20 * S);
    if (!first.ok || !again.ok) throw new Error();
    expect(again.question).toEqual({ ...first.question, now: NOW + 20 * S });
    expect(showQuestion(who(), ids[1], NOW + 1)).toMatchObject({ status: 409, code: "open" });
    expect(startRecording(who(), ids[0], NOW + 5 * S)).toEqual({ ok: true, startedAt: NOW + 5 * S });
    expect(startRecording(who(), ids[0], NOW + 25 * S)).toEqual({ ok: true, startedAt: NOW + 5 * S });
  });

  it("the database refuses a second open question", async () => {
    const { who, ids } = await setUp();
    showQuestion(who(), ids[0], NOW);
    expect(() => rawDb().prepare("update questions set status = 'shown' where id = ?").run(ids[1])).toThrow(/UNIQUE/);
  });

  it("keeps the order and the closing date, but lets an open question finish", async () => {
    const { who, ids } = await setUp();
    expect(showQuestion(who(), ids[1], NOW)).toMatchObject({ code: "not_next" });
    const closing = who().check.closesAt;
    showQuestion(who(), ids[0], closing - S);
    startRecording(who(), ids[0], closing + 5 * S);
    expect(commitAnswer(who(), ids[0], audio(), closing + 50 * S)).toMatchObject({ ok: true });
    expect(showQuestion(who(), ids[1], closing + 60 * S)).toMatchObject({ code: "closed" });
    settle({}, closing + 60 * S);
    expect(who().participant.status).toBe("submitted");
    expect(questionsOf(who().participant.id)[1]?.status).toBe("pending");
  });

  it("fixes the first answer: the same one again is fine, another is refused", async () => {
    const { who, ids } = await setUp();
    showQuestion(who(), ids[0], NOW);
    const first = commitAnswer(who(), ids[0], audio(), NOW + 40 * S);
    expect(commitAnswer(who(), ids[0], audio(), NOW + 9000 * S)).toEqual(first);
    expect(commitAnswer(who(), ids[0], audio({ sha256: "b".repeat(64) }), NOW + 41 * S)).toMatchObject({ status: 409, code: "already" });
    expect(answerRow(ids[0])?.sha256).toBe("a".repeat(64));
  });

  it("refuses files that are too large or too long, and answers of the wrong kind", async () => {
    const { who, ids } = await setUp();
    expect(commitAnswer(who(), ids[0], audio(), NOW)).toMatchObject({ code: "not_open" });
    showQuestion(who(), ids[0], NOW);
    expect(commitAnswer(who(), ids[0], audio({ bytes: 60 * 24_000 + 262_145 }), NOW)).toMatchObject({ status: 413 });
    expect(commitAnswer(who(), ids[0], audio({ durationMs: 90_001 }), NOW)).toMatchObject({ status: 422 });
    expect(commitAnswer(who(), ids[0], { kind: "typed", text: "hello" }, NOW)).toMatchObject({ code: "wrong_kind" });
    expect(commitAnswer(who(), ids[0], audio({ bytes: 60 * 24_000 + 262_144, durationMs: 90_000 }), NOW).ok).toBe(true);
  });

  it("treats an empty recording as missed and hands in after the last question", async () => {
    const { who, ids, status } = await setUp();
    let at = NOW;
    for (const [i, id] of ids.entries()) {
      expect(showQuestion(who(), id, at).ok).toBe(true);
      const result = commitAnswer(who(), id, i === 1 ? { kind: "nothing" } : audio(), at + 40 * S);
      expect(result).toMatchObject({ ok: true, missed: i === 1 });
      at += 60 * S;
    }
    expect(status()).toEqual(["committed", "missed", "committed"]);
    expect(who().participant).toMatchObject({ status: "submitted", submittedAt: NOW + 160 * S });
  });

  it("another student's question looks like no question", async () => {
    const one = await setUp();
    const two = await setUp();
    expect(showQuestion(one.who(), two.ids[0], NOW)).toMatchObject({ status: 404 });
    expect(commitAnswer(one.who(), two.ids[0], audio(), NOW)).toMatchObject({ status: 404 });
    const reserve = questionsOf(one.who().participant.id).find((q) => q.role === "reserve")!;
    expect(showQuestion(one.who(), reserve.id, NOW)).toMatchObject({ status: 404 });
  });
});

describe("typed answers", () => {
  const typed = { answerMode: "typed" as const };
  it("has twice the time, and saves drafts until the deadline only", async () => {
    const { who, ids } = await setUp({}, typed);
    const shown = showQuestion(who(), ids[0], NOW);
    if (!shown.ok) throw new Error();
    expect(shown.question).toMatchObject({ typed: true, answerMs: 120 * S, draft: "" });
    expect(saveDraft(who(), ids[0], "First thought", NOW + 20 * S)).toEqual({ ok: true });
    expect(saveDraft(who(), ids[0], "First thought, longer", NOW + 165 * S)).toEqual({ ok: true });
    expect(saveDraft(who(), ids[0], "Too late", NOW + 166 * S)).toMatchObject({ code: "too_late" });
    const again = showQuestion(who(), ids[0], NOW + 100 * S);
    expect(again.ok && again.question.draft).toBe("First thought, longer");
    expect(startRecording(who(), ids[0], NOW)).toMatchObject({ code: "not_open" });
    expect(commitAnswer(who(), ids[0], { kind: "typed", text: "Final" }, NOW + 170 * S).ok).toBe(true);
    expect(answerRow(ids[0])).toMatchObject({ typedText: "Final", lateSeconds: 5, uploadedAt: NOW + 170 * S });
    expect(saveDraft(who(), ids[0], "Changed", NOW + 100 * S)).toMatchObject({ code: "not_open" });
  });

  it("counts the last saved draft when nobody comes back, and misses an empty one", async () => {
    const { who, ids, status } = await setUp({}, typed);
    showQuestion(who(), ids[0], NOW);
    saveDraft(who(), ids[0], "Half a thought", NOW + 60 * S);
    settle({}, NOW + 765 * S);
    expect(status()[0]).toBe("shown");
    settle({}, NOW + 766 * S);
    settle({}, NOW + 900 * S);
    expect(status()[0]).toBe("saved");
    expect(answerRow(ids[0])).toMatchObject({ typedText: "Half a thought", committedAt: NOW + 165 * S, lateSeconds: 0 });
    showQuestion(who(), ids[1], NOW + DAY);
    saveDraft(who(), ids[1], "   ", NOW + DAY + S);
    settle({}, NOW + DAY + 800 * S);
    expect(status()).toEqual(["saved", "missed", "pending"]);
    expect(answerRow(ids[1])).toBeUndefined();
  });

  it("moves on after the time ran out, without waiting ten minutes", async () => {
    const { who, ids, status } = await setUp({}, typed);
    showQuestion(who(), ids[0], NOW);
    expect(showQuestion(who(), ids[1], NOW + 165 * S)).toMatchObject({ code: "open" });
    expect(showQuestion(who(), ids[1], NOW + 166 * S).ok).toBe(true);
    expect(status()).toEqual(["missed", "shown", "pending"]);
    expect(openQuestionOf(getDb(), who().participant.id)?.id).toBe(ids[1]);
  });
});

describe("what leaves the server", () => {
  it("has no wording before the question is shown, and only one afterwards", async () => {
    const { check } = await openTestCheck();
    const student = readyStudent(check);
    const all = questionsOf(student.id);
    expect(questionList(student.id)).toEqual(all.slice(0, 3).map((q) => ({ id: q.id, status: "pending" })));
    const call = (id: string, headers: Record<string, string>) =>
      showRoute(new Request("http://localhost:3104/x", { method: "POST", headers }), { params: Promise.resolve({ id }) });
    const cookie = `vs_student=${studentToken(student)}`;
    const id = all[0]!.id;
    expect((await call(id, { cookie })).status).toBe(403);
    expect((await call(id, { cookie, origin: "https://other.example" })).status).toBe(403);
    expect((await call(id, { origin: "http://localhost:3104" })).status).toBe(401);
    const response = await call(id, { cookie, origin: "http://localhost:3104" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    expect(body).toContain(all[0]!.text.slice(0, 30));
    for (const other of all.slice(1)) expect(body).not.toContain(other.text);
  });

  it("shows the sentence inside its own paragraph", () => {
    const text = prepareText(SAMPLE_TEXT);
    const start = text.indexOf("According to Snow");
    const end = text.indexOf("rival.") + 6;
    const shown = passageWithContext(text, start, end);
    expect(shown.passage).toBe(text.slice(start, end));
    expect(shown.before.startsWith("Cholera spread quickly")).toBe(true);
    expect(shown.before.endsWith("sewage. ")).toBe(true);
    expect(shown.after.startsWith(" However, most doctors")).toBe(true);
    expect(shown.after).not.toContain("I compared");
  });
});
