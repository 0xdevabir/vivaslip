import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { participants, type Check } from "@/db/schema";
import { settle, showQuestion, startRecording } from "@/lib/answers";
import { DAY } from "@/lib/checks";
import { approve } from "@/lib/changes";
import { otherWayInput, setOtherWay } from "@/lib/other-way";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { reviewPayload, reviewQueue, saveReview, setScore } from "@/lib/review";
import { agree, askForAnotherWay, enter, noticeFacts, submitWork } from "@/lib/students";
import { isAsking, statusWords } from "@/lib/words";
import { NOW, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();
const who = (check: Check, id: string) => ({ check: freshCheck(check.id), participant: freshStudent(id) });
const main = (id: string) => questionsOf(id).filter((q) => q.role === "main");

function asks(check: Check, label = "Sam"): string {
  const result = enter(check, label, false, NOW);
  if (!result.ok) throw new Error(result.reason);
  return result.participant.id;
}

describe("asking", () => {
  it("is shown to the teacher, without a reason, until one is chosen", async () => {
    const { check } = await openTestCheck();
    const id = asks(check);
    expect(isAsking(freshStudent(id))).toBe(true);
    expect(statusWords(freshStudent(id), false)).toBe("Asks for another way");
    expect(Object.keys(freshStudent(id)).filter((key) => /reason|why/i.test(key))).toEqual([]);
    expect(setOtherWay(who(check, id), { mode: "typed", factor: 1.5 })).toBeNull();
    expect(isAsking(freshStudent(id))).toBe(false);
    // The student can ask again when this doesn't work either.
    askForAnotherWay(getDb(), check, freshStudent(id), NOW + 1);
    expect(isAsking(freshStudent(id))).toBe(true);
  });
  it("accepts only the ways and times on offer", () => {
    expect(otherWayInput.safeParse({ mode: "audio", factor: "1.25" }).data).toEqual({ mode: "audio", factor: 1.25 });
    for (const bad of [{ mode: "audio", factor: 3 }, { mode: "audio", factor: 0 }, { mode: "none", factor: 1 }, { mode: "typed" }])
      expect(otherWayInput.safeParse(bad).success).toBe(false);
  });
});

describe("more time", () => {
  it.each([
    [1, 30_000, 60_000],
    [1.25, 37_500, 75_000],
    [1.5, 45_000, 90_000],
    [2, 60_000, 120_000],
  ])("factor %s changes thinking and speaking time", async (factor, think, answer) => {
    const { check } = await openTestCheck();
    const id = readyStudent(check).id;
    expect(setOtherWay(who(check, id), { mode: "audio", factor })).toBeNull();
    const q = main(id)[0]!;
    const shown = showQuestion(who(check, id), q.id, NOW);
    expect(shown).toMatchObject({ ok: true });
    startRecording(who(check, id), q.id, NOW + think);
    const saved = main(id)[0]!;
    expect(saved.deadlineAt).toBe(NOW + think + answer + 15_000);
  });
  it("changes the notice a student has not agreed to yet", async () => {
    const { check } = await openTestCheck();
    const id = asks(check);
    const before = noticeFacts(check, freshStudent(id)).version;
    setOtherWay(who(check, id), { mode: "typed", factor: 2 });
    const facts = noticeFacts(check, freshStudent(id));
    expect(facts).toMatchObject({ typed: true, think: 60, answer: 240 });
    expect(facts.version).not.toBe(before);
  });
  it("can't change under a question that is open", async () => {
    const { check } = await openTestCheck();
    const id = readyStudent(check).id;
    showQuestion(who(check, id), main(id)[0]!.id, NOW);
    expect(setOtherWay(who(check, id), { mode: "typed", factor: 1 })).toMatch(/open right now/);
    expect(freshStudent(id).answerMode).toBe("audio");
    settle({ checkId: check.id }, NOW + 3_600_000);
    expect(setOtherWay(who(check, id), { mode: "typed", factor: 1 })).toBeNull();
  });
});

describe("in person", () => {
  it("marks a student who never sent anything, without audio", async () => {
    const { teacher, check } = await openTestCheck({ questionCount: 2 });
    const id = asks(check);
    expect(setOtherWay(who(check, id), { mode: "in_person", factor: 2 })).toBeNull();
    expect(freshStudent(id)).toMatchObject({ answerMode: "in_person", timeFactor: 1, deleteContentAt: check.closesAt + check.retentionDays * DAY });
    expect(main(id).map((q) => [q.type, q.passageStart])).toEqual([["whole", null], ["whole", null]]);
    // Saving twice doesn't make the questions twice.
    setOtherWay(who(check, id), { mode: "in_person", factor: 1 });
    expect(main(id)).toHaveLength(2);

    const payload = reviewPayload(teacher.id, id, NOW)!;
    expect(payload).toMatchObject({ inPerson: true, text: null });
    expect(payload.questions.map((q) => [q.answer, q.notes])).toEqual([[null, []], [null, []]]);
    for (const q of main(id)) expect(setScore(teacher.id, q.id, 3)).toBe(true);
    expect(saveReview(teacher.id, id, { comment: "Good talk", talk: false, activeSeconds: 60, done: true }, NOW)).toBe(true);
    expect(freshStudent(id).status).toBe("submitted");
    expect(statusWords(freshStudent(id), true)).toBe("Marked");
    expect(reviewQueue(check.id, NOW)).toEqual([]);
  });
  it("keeps the questions about sent work, needs no approval, and shows the student nothing", async () => {
    const { check } = await openTestCheck({ questionMode: "approve" });
    const id = readyStudent(check).id;
    const before = main(id).map((q) => q.id);
    expect(setOtherWay(who(check, id), { mode: "in_person", factor: 1 })).toBeNull();
    expect(main(id).map((q) => q.id)).toEqual(before);
    expect(approve(check)).toBe(0);
    expect(showQuestion(who(check, id), before[0]!, NOW).ok).toBe(false);
  });
  it("can be taken back: work sent later gets questions of its own", async () => {
    const { check } = await openTestCheck();
    const id = asks(check);
    setOtherWay(who(check, id), { mode: "in_person", factor: 1 });
    agree(check, freshStudent(id), NOW);
    expect(submitWork(check, freshStudent(id), SAMPLE_TEXT, NOW)).toMatch(/in person/);
    setOtherWay(who(check, id), { mode: "typed", factor: 1 });
    expect(questionsOf(id)).toEqual([]);
    expect(submitWork(check, freshStudent(id), SAMPLE_TEXT, NOW)).toBeNull();
    expect(main(id).some((q) => q.passageStart !== null)).toBe(true);
  });
  it("is refused for a student who stopped or finished", async () => {
    const { check } = await openTestCheck();
    const id = readyStudent(check).id;
    for (const status of ["stopped", "submitted", "not_invited"] as const) {
      getDb().update(participants).set({ status }).where(eq(participants.id, id)).run();
      expect(setOtherWay(who(check, id), { mode: "in_person", factor: 1 })).toMatch(/./);
      expect(freshStudent(id).answerMode).toBe("audio");
    }
  });
});
