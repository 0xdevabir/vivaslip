import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { PUT as scoreRoute } from "@/app/api/review/questions/[id]/route";
import { getDb } from "@/db/client";
import { answers, reviews, scores, type Check } from "@/db/schema";
import { createSession } from "@/lib/accounts";
import { commitAnswer, questionList, showQuestion } from "@/lib/answers";
import { DAY } from "@/lib/checks";
import { answerNotes, median, medianMarking, reviewCounts, reviewPayload, reviewQueue, saveReview, setScore } from "@/lib/review";
import { Saver } from "@/lib/review-desk";
import { KEY_HELP, deskAction } from "@/lib/review-keys";
import { NOW, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();
const scoreOf = (id: string) => getDb().select().from(scores).where(eq(scores.questionId, id)).get()?.score;

/** Answers everything, one minute per question, starting at `start`. */
function answerAll(check: Check, label: string, start: number, options: { arrived?: boolean } = {}): string {
  const student = readyStudent(check, label, NOW);
  const who = () => ({ check: freshCheck(check.id), participant: freshStudent(student.id) });
  questionList(student.id).forEach(({ id }, i) => {
    showQuestion(who(), id, start + i * 60_000);
    const result = commitAnswer(
      who(),
      id,
      { kind: "audio", sha256: "a".repeat(64), bytes: 1000, mime: "audio/webm", durationMs: 20_000, reason: "finished" },
      start + i * 60_000 + 40_000,
    );
    if (!result.ok) throw new Error(result.code);
    if (options.arrived !== false) getDb().update(answers).set({ fileName: "x".repeat(22) + ".bin" }).where(eq(answers.questionId, id)).run();
  });
  return student.id;
}

describe("keys", () => {
  it("maps every key of the plan", () => {
    const pressed = [" ", "j", "L", "[", "]", "1", "2", "3", "4", "ArrowUp", "ArrowDown", "T", "c", "Enter", "s", "z", "?"];
    expect(pressed.map((key) => deskAction({ key }, "page", true))).toEqual([
      "play", "back", "forward", "slower", "faster", "score1", "score2", "score3", "score4",
      "previous", "next", "talk", "comment", "save", "skip", "undo", "keys",
    ]);
    expect(KEY_HELP).toHaveLength(11);
    for (const key of ["5", "0", "a", "Escape", "Tab"]) expect(deskAction({ key }, "page", true)).toBeNull();
  });
  it("does nothing in a text field, with Ctrl, Alt or Cmd, or when switched off", () => {
    expect(deskAction({ key: "1" }, "field", true)).toBeNull();
    expect(deskAction({ key: "Enter" }, "field", true)).toBeNull();
    expect(deskAction({ key: "s", metaKey: true }, "page", true)).toBeNull();
    expect(deskAction({ key: "l", ctrlKey: true }, "page", true)).toBeNull();
    expect(deskAction({ key: "1", altKey: true }, "page", true)).toBeNull();
    expect(deskAction({ key: "1" }, "page", false)).toBeNull();
  });
  it("leaves Space and Enter to a focused button, and ignores a key held down", () => {
    expect(deskAction({ key: " " }, "press", true)).toBeNull();
    expect(deskAction({ key: "Enter" }, "press", true)).toBeNull();
    expect(deskAction({ key: "2" }, "press", true)).toBe("score2");
    expect(deskAction({ key: "2", repeat: true }, "page", true)).toBeNull();
    expect(deskAction({ key: "j", repeat: true }, "page", true)).toBe("back");
  });
});

describe("queue", () => {
  it("has finished, unmarked students, oldest first, and waits a day for a recording", async () => {
    const { teacher, check } = await openTestCheck();
    const late = answerAll(check, "Second", NOW + 600_000);
    const early = answerAll(check, "First", NOW);
    const waiting = answerAll(check, "Waiting", NOW, { arrived: false });
    readyStudent(check, "Not started");
    expect(reviewQueue(check.id, NOW + 3_600_000).map((s) => s.label)).toEqual(["First", "Second"]);
    expect(reviewQueue(check.id, NOW + 2 * DAY).map((s) => s.id)).toEqual([early, waiting, late]);
    saveReview(teacher.id, early, { comment: "", talk: false, activeSeconds: 50, done: true }, NOW);
    expect(reviewQueue(check.id, NOW + 3_600_000).map((s) => s.label)).toEqual(["Second"]);
    expect(reviewCounts(check.id)).toEqual({ finished: 3, marked: 1 });
  });
});

describe("marking", () => {
  it("saves a score at once, changes it and takes it back", async () => {
    const { teacher, check } = await openTestCheck();
    const id = answerAll(check, "Sam Lee", NOW);
    const [first] = questionList(id);
    const put = (body: unknown, headers: Record<string, string>) =>
      scoreRoute(new Request("http://localhost:3104/x", { method: "PUT", body: JSON.stringify(body), headers }), { params: Promise.resolve({ id: first!.id }) });
    const mine = { cookie: `vs_teacher=${createSession(teacher.id).token}`, origin: "http://localhost:3104" };
    expect((await put({ score: 3 }, mine)).status).toBe(200);
    expect(scoreOf(first!.id)).toBe(3);
    expect((await put({ score: 4 }, mine)).status).toBe(200);
    expect(scoreOf(first!.id)).toBe(4);
    for (const score of [0, 5, 2.5, "3", undefined]) expect((await put({ score }, mine)).status).toBe(400);
    expect((await put({ score: 1 }, { origin: mine.origin })).status).toBe(401);
    expect((await put({ score: 1 }, { cookie: mine.cookie })).status).toBe(403);
    const other = await openTestCheck();
    expect((await put({ score: 1 }, { ...mine, cookie: `vs_teacher=${createSession(other.teacher.id).token}` })).status).toBe(404);
    expect(scoreOf(first!.id)).toBe(4);
    expect((await put({ score: null }, mine)).status).toBe(200);
    expect(scoreOf(first!.id)).toBeUndefined();
  });

  it("gives the desk the text, the places and the facts, without the reserve questions", async () => {
    const { teacher, check } = await openTestCheck();
    const id = answerAll(check, "Sam Lee", NOW);
    const payload = reviewPayload(teacher.id, id, NOW)!;
    expect(payload.questions).toHaveLength(3);
    expect(questionsOf(id).length).toBeGreaterThan(3);
    for (const q of payload.questions) if (q.start !== null) expect(payload.text!.slice(q.start, q.end!)).toMatch(/[.?!]$/);
    expect(JSON.stringify(payload)).not.toContain(".bin");
    const other = await openTestCheck();
    expect(reviewPayload(other.teacher.id, id, NOW)).toBeNull();
    expect(saveReview(other.teacher.id, id, { comment: "x", talk: true, activeSeconds: 1, done: true })).toBe(false);
    expect(reviewPayload(teacher.id, readyStudent(check, "Not finished").id, NOW)).toBeNull();
    const reserve = questionsOf(id).find((q) => q.role === "reserve")!;
    expect(setScore(teacher.id, reserve.id, 3)).toBe(false);
  });

  it("keeps a comment before the student is marked, and stays marked afterwards", async () => {
    const { teacher, check } = await openTestCheck();
    const id = answerAll(check, "Sam Lee", NOW);
    const review = () => getDb().select().from(reviews).where(eq(reviews.participantId, id)).get();
    saveReview(teacher.id, id, { comment: " Good point ", talk: true, activeSeconds: 40, done: false }, NOW);
    expect(review()).toMatchObject({ comment: "Good point", talkInPerson: true, activeSeconds: 40, reviewedAt: null });
    saveReview(teacher.id, id, { comment: "Good point", talk: false, activeSeconds: 55, done: true }, NOW + 1);
    saveReview(teacher.id, id, { comment: "Better", talk: false, activeSeconds: 10, done: false }, NOW + 2);
    expect(review()).toMatchObject({ comment: "Better", activeSeconds: 55, reviewedAt: NOW + 1 });
  });

  it("states facts in neutral words", () => {
    const answer = { id: "a", kind: "audio" as const, fileName: "f", committedAt: NOW, typedText: null, durationMs: 1, endedReason: "mic_lost" as const, lateSeconds: 7, uploadedAt: NOW };
    expect(answerNotes({ status: "saved", edited: true }, answer, NOW)).toEqual([
      "Question changed by you",
      "Arrived 7 s after the time limit",
      "The microphone stopped during the answer",
    ]);
    const clean = { ...answer, endedReason: "finished" as const, lateSeconds: 0 };
    expect(answerNotes({ status: "saved", edited: false }, clean, NOW)).toEqual([]);
    expect(answerNotes({ status: "committed", edited: false }, { ...clean, fileName: null, uploadedAt: null }, NOW + DAY)).toEqual(["Recording never arrived"]);
    expect(answerNotes({ status: "saved", edited: false }, { ...clean, fileName: null }, NOW + DAY)).toEqual(["Recording deleted"]);
    expect(answerNotes({ status: "pending", edited: false }, null, NOW)).toEqual(["Not opened"]);
    expect(answerNotes({ status: "missed", edited: false }, null, NOW)).toEqual(["Opened, no answer"]);
  });
});

describe("the teacher's own marking time", () => {
  it("is the middle value", () => {
    expect(median([])).toBeNull();
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 10, 4])).toBe(3);
  });
  it("shows only after five marked students", async () => {
    const { teacher, check } = await openTestCheck();
    [100, 200, 90, 400].forEach((activeSeconds, i) =>
      saveReview(teacher.id, answerAll(check, `S${i}`, NOW), { comment: "", talk: false, activeSeconds, done: true }, NOW),
    );
    expect(medianMarking(teacher.id)).toBeNull();
    saveReview(teacher.id, answerAll(check, "S5", NOW), { comment: "", talk: false, activeSeconds: 120, done: true }, NOW);
    expect(medianMarking(teacher.id)).toBe(120);
    expect(medianMarking((await openTestCheck()).teacher.id)).toBeNull();
  });
});

describe("saving from the desk", () => {
  it("sends one request at a time for a question, and the newest score last", async () => {
    const sent: unknown[] = [];
    let running = 0;
    const saver = new Saver(async (_path, body) => {
      expect(++running).toBe(1);
      sent.push(body);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return null;
    });
    saver.put("score a", "question 1", "/x", 1);
    await new Promise((resolve) => setTimeout(resolve, 1));
    saver.put("score a", "question 1", "/x", 2);
    saver.put("score a", "question 1", "/x", 3);
    expect(saver.snapshot().busy).toBe(true);
    await saver.settled();
    expect(sent).toEqual([1, 3]);
    expect(saver.snapshot()).toEqual({ busy: false, failed: [] });
  });
  it("keeps a score that could not be saved, and sends it again", async () => {
    let up = false;
    const sent: unknown[] = [];
    const saver = new Saver(async (_path, body) => {
      if (!up) throw new Error("offline");
      sent.push(body);
      return null;
    });
    saver.put("score a", "question 1 of Sam Lee", "/x", 4);
    await saver.settled();
    expect(saver.snapshot().failed.map((f) => f.what)).toEqual(["question 1 of Sam Lee"]);
    up = true;
    saver.retry();
    await saver.settled();
    expect(sent).toEqual([4]);
    expect(saver.snapshot().failed).toEqual([]);
  });
});
