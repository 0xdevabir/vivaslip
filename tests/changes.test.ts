import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { answers, questions, type Check, type Question } from "@/db/schema";
import { commitAnswer, questionList, settle, showQuestion } from "@/lib/answers";
import { approve, changeWording, chooseSentence, giveAnother, newLink, nextToApprove, sentenceChoices, studentDetail, swapWithReserve, wordingField } from "@/lib/changes";
import { DAY } from "@/lib/checks";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { reviewPayload, saveReview, setScore } from "@/lib/review";
import { studentFromToken, studentToken } from "@/lib/student-links";
import { NOW, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();

const own = (check: Check, pid: string, qid: string) => ({
  check: freshCheck(check.id),
  participant: freshStudent(pid),
  question: getDb().select().from(questions).where(eq(questions.id, qid)).get()!,
});
const main = (pid: string): Question[] => questionsOf(pid).filter((q) => q.role === "main");
const reserve = (pid: string): Question[] => questionsOf(pid).filter((q) => q.role === "reserve");

function answer(check: Check, pid: string, qid: string, at: number): void {
  showQuestion(own(check, pid, qid), qid, at);
  const result = commitAnswer(own(check, pid, qid), qid, { kind: "audio", sha256: "a".repeat(64), bytes: 10, mime: "audio/webm", durationMs: 1000, reason: "finished" }, at + 40_000);
  if (!result.ok) throw new Error(result.code);
}

describe("approval", () => {
  it("keeps questions back until the teacher approves one student or all", async () => {
    const { check } = await openTestCheck({ questionMode: "approve" });
    const [a, b, c] = ["Ann", "Bob", "Cem"].map((label) => readyStudent(check, label).id) as [string, string, string];
    expect(freshStudent(a).status).toBe("awaiting_approval");
    expect(showQuestion(own(check, a, main(a)[0]!.id), main(a)[0]!.id, NOW + 1000).ok).toBe(false);
    expect(nextToApprove(check.id)).toBe(a);
    expect(approve(check, a)).toBe(1);
    expect(showQuestion(own(check, a, main(a)[0]!.id), main(a)[0]!.id, NOW + 1000).ok).toBe(true);
    expect(freshStudent(b).status).toBe("awaiting_approval");
    expect(approve(check)).toBe(2);
    expect([b, c].map((id) => freshStudent(id).status)).toEqual(["ready", "ready"]);
    // A student who is answering is not sent back to "ready".
    expect(freshStudent(a).status).toBe("in_progress");
    expect(nextToApprove(check.id)).toBeNull();
  });
  it("never touches another check", async () => {
    const one = await openTestCheck({ questionMode: "approve" });
    const two = await openTestCheck({ questionMode: "approve" });
    const id = readyStudent(two.check).id;
    expect(approve(one.check, id)).toBe(0);
    expect(approve(one.check)).toBe(0);
  });
});

describe("changing a question that nobody has seen", () => {
  it("takes new wording for the same sentence, or for the whole work", async () => {
    const { check } = await openTestCheck();
    const pid = readyStudent(check).id;
    const [first, second] = main(pid) as [Question, Question];
    expect(changeWording(own(check, pid, first.id), "Why this one?", false)).toBeNull();
    expect(main(pid)[0]).toMatchObject({ text: "Why this one?", passageStart: first.passageStart, edited: true });
    expect(changeWording(own(check, pid, second.id), "What did you leave out?", true)).toBeNull();
    expect(main(pid)[1]).toMatchObject({ type: "whole", passageStart: null, passageEnd: null });
    expect(main(pid)[2]!.edited).toBe(false);
    expect(wordingField.safeParse("  a \n b ").success).toBe(false);
    expect(wordingField.parse("Why\n this?")).toBe("Why this?");
  });
  it("makes the question again for another sentence, and only for a sentence of the work", async () => {
    const { check } = await openTestCheck();
    const pid = readyStudent(check).id;
    const q = main(pid)[0]!;
    const text = studentDetail(pid).text!;
    const target = sentenceChoices(check, text).find((c) => c.start !== q.passageStart)!;
    expect(chooseSentence(own(check, pid, q.id), target.start)).toBeNull();
    expect(main(pid)[0]).toMatchObject({ passageStart: target.start, passageEnd: target.end, type: target.type, edited: true });
    expect(chooseSentence(own(check, pid, q.id), target.start + 1)).toMatch(/one of the sentences/);
    expect(SAMPLE_TEXT).toContain(text.slice(target.start, target.end).slice(0, 20));
  });
  it("swaps with a spare question, which takes the exact place", async () => {
    const { check } = await openTestCheck();
    const pid = readyStudent(check).id;
    const [q, spare] = [main(pid)[1]!, reserve(pid)[0]!];
    expect(swapWithReserve(own(check, pid, q.id), spare.id)).toBeNull();
    expect(main(pid)[1]).toMatchObject({ id: spare.id, position: q.position, edited: true });
    expect(reserve(pid).map((r) => r.id)).toContain(q.id);
    expect(main(pid)).toHaveLength(3);
    // Another student's spare question is refused.
    const other = readyStudent(check, "Other").id;
    expect(swapWithReserve(own(check, pid, main(pid)[0]!.id), reserve(other)[0]!.id)).toMatch(/not there/);
  });
  it("refuses every change once the student has seen the question, also from an old page", async () => {
    const { check } = await openTestCheck();
    const pid = readyStudent(check).id;
    const q = main(pid)[0]!;
    const old = own(check, pid, q.id);
    const start = sentenceChoices(check, studentDetail(pid).text!)[0]!.start;
    showQuestion(old, q.id, NOW + 1000);
    const before = questionsOf(pid);
    for (const which of [old, own(check, pid, q.id)]) {
      expect(changeWording(which, "Something else?", false)).toMatch(/has seen/);
      expect(chooseSentence(which, start)).toMatch(/has seen/);
      expect(swapWithReserve(which, reserve(pid)[0]!.id)).toMatch(/has seen/);
    }
    expect(questionsOf(pid)).toEqual(before);
    // The next one is still free.
    expect(changeWording(own(check, pid, main(pid)[1]!.id), "Something else?", false)).toBeNull();
  });
});

describe("another question", () => {
  it("adds one, keeps the old one, and opens the check for that student again", async () => {
    const { teacher, check } = await openTestCheck({ questionCount: 2 });
    const pid = readyStudent(check).id;
    const [first, second] = main(pid) as [Question, Question];
    answer(check, pid, first.id, NOW);
    showQuestion(own(check, pid, second.id), second.id, NOW + 60_000);
    settle({ checkId: check.id }, NOW + 3_600_000);
    expect(freshStudent(pid).status).toBe("submitted");
    setScore(teacher.id, first.id, 3);
    saveReview(teacher.id, pid, { comment: "", talk: false, activeSeconds: 0, done: true }, NOW + 3_600_000);

    expect(giveAnother(own(check, pid, second.id), NOW + DAY)).toBeNull();
    expect(freshStudent(pid)).toMatchObject({ status: "in_progress", submittedAt: null });
    const { asked, replaced } = studentDetail(pid);
    expect(asked.map((q) => q.role)).toEqual(["main", "replacement"]);
    expect(replaced.map((q) => [q.id, q.status])).toEqual([[second.id, "missed"]]);
    expect(questionList(pid).map((q) => q.status)).toEqual(["committed", "pending"]);
    // Twice is refused.
    expect(giveAnother(own(check, pid, second.id), NOW + DAY)).toMatch(/can't be replaced/);

    answer(check, pid, asked[1]!.id, NOW + DAY);
    expect(freshStudent(pid).status).toBe("submitted");
    const payload = reviewPayload(teacher.id, pid, NOW + DAY + 60_000)!;
    expect(payload.questions.map((q) => q.id)).toEqual([first.id, asked[1]!.id, second.id]);
    expect(getDb().select().from(answers).all()).toHaveLength(2);
  });
  it("needs an open check, and makes a question when no spare one is left", async () => {
    const { check } = await openTestCheck({ questionCount: 1 });
    const pid = readyStudent(check).id;
    getDb().delete(questions).where(eq(questions.role, "reserve")).run();
    const q = main(pid)[0]!;
    expect(giveAnother(own(check, pid, q.id), NOW)).toMatch(/can't be replaced/);
    showQuestion(own(check, pid, q.id), q.id, NOW);
    settle({ checkId: check.id }, NOW + 3_600_000);
    expect(giveAnother(own(check, pid, q.id), NOW + 30 * DAY)).toMatch(/closed/);
    expect(giveAnother(own(check, pid, q.id), NOW + DAY)).toBeNull();
    expect(studentDetail(pid).asked).toMatchObject([{ role: "replacement", type: "whole", passageStart: null }]);
  });
});

it("makes the old private link useless when a new one is made", async () => {
  const { check } = await openTestCheck();
  const student = readyStudent(check);
  const old = studentToken(student);
  expect(studentFromToken(old)?.participant.id).toBe(student.id);
  newLink(student);
  expect(studentFromToken(old)).toBeNull();
  expect(studentFromToken(studentToken(freshStudent(student.id)))?.participant.id).toBe(student.id);
});
