import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as exportRoute } from "@/app/(teacher)/checks/[id]/export.csv/route";
import { getDb } from "@/db/client";
import { answers, participants, questions } from "@/db/schema";
import { createSession } from "@/lib/accounts";
import { addToList } from "@/lib/class-list";
import { newId } from "@/lib/ids";
import { feedbackFor, overview, resultRows, shareFeedback } from "@/lib/results";
import { saveReview, setScore } from "@/lib/review";
import { stopAndDelete } from "@/lib/retention";
import { NOW, enterTestStudent, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();

/** Finished: the first question answered by typing, the others opened without an answer. */
function finished(check: Parameters<typeof readyStudent>[0], label: string) {
  const student = readyStudent(check, label);
  const own = questionsOf(student.id).filter((q) => q.role === "main");
  own.forEach((q, i) => {
    getDb().update(questions).set({ status: i ? "missed" : "saved" }).where(eq(questions.id, q.id)).run();
    if (!i) getDb().insert(answers).values({ id: newId(), questionId: q.id, kind: "typed", typedText: "Because.", committedAt: NOW, lateSeconds: 3 }).run();
  });
  getDb().update(participants).set({ status: "submitted", submittedAt: NOW }).where(eq(participants.id, student.id)).run();
  return { student: freshStudent(student.id), own };
}
const review = (comment: string, done = true, talk = false) => ({ comment, talk, activeSeconds: 60, done });

describe("overview", () => {
  it("counts students and answers per score, and leaves out who stopped or was not chosen", async () => {
    const { teacher, check } = await openTestCheck({ entry: "list" });
    addToList(check, "Not Chosen", NOW);
    const link = { ...check, entry: "link" as const };
    enterTestStudent(link, "Only Agreed");
    getDb().insert(participants).values({ id: newId(), checkId: check.id, label: "Invited", labelKey: "invited", createdAt: NOW }).run();
    const gone = readyStudent(link, "Gone");
    stopAndDelete(gone, NOW);
    const a = finished(link, "Ana");
    finished(link, "Bo");
    setScore(teacher.id, a.own[0]!.id, 4);
    setScore(teacher.id, a.own[1]!.id, 1);
    setScore(teacher.id, a.own[2]!.id, 1);
    expect(overview(check)).toEqual({ invited: 4, started: 3, finished: 2, marked: 0, scores: [2, 0, 0, 1] });
    saveReview(teacher.id, a.student.id, review(""), NOW);
    expect(overview(check).marked).toBe(1);
  });
});

describe("CSV export", () => {
  it("has a score per question, the comment and neutral notes, all safe to open", async () => {
    const { teacher, check } = await openTestCheck();
    const { student, own } = finished(check, "=HYPERLINK(1)");
    enterTestStudent(check, "Zed");
    setScore(teacher.id, own[0]!.id, 3);
    saveReview(teacher.id, student.id, review("+1 for the source", true, true), NOW);
    expect(resultRows(check, NOW)).toEqual([
      ["Name", "Status", "Question 1", "Question 2", "Question 3", "Talk in person", "Comment", "Notes"],
      [
        "=HYPERLINK(1)",
        "Marked",
        3,
        "",
        "",
        "Yes",
        "+1 for the source",
        "Question 1: Typed answer; Question 1: Arrived 3 s after the time limit; Question 2: Opened, no answer; Question 3: Opened, no answer",
      ],
      ["Zed", "Has not sent the work yet", "", "", "", "", "", ""],
    ]);
    const get = (teacherId?: string) =>
      exportRoute(new Request("http://localhost/x", { headers: teacherId ? { cookie: `vs_teacher=${createSession(teacherId).token}` } : {} }), {
        params: Promise.resolve({ id: check.id }),
      });
    const mine = await get(teacher.id);
    expect(mine.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await mine.text();
    expect(body).toContain(`"'=HYPERLINK(1)",Marked,3,,,Yes,"'+1 for the source"`);
    expect((await get()).status).toBe(404);
    expect((await get((await openTestCheck()).teacher.id)).status).toBe(404);
  });
});

describe("feedback", () => {
  it("shows nothing until the teacher has marked and shared, and can be taken back", async () => {
    const { teacher, check } = await openTestCheck();
    const { student, own } = finished(check, "Ana");
    const other = finished(check, "Bo");
    const see = (s = student) => feedbackFor(freshCheck(check.id), freshStudent(s.id));
    setScore(teacher.id, own[0]!.id, 4);
    saveReview(teacher.id, student.id, review("Draft", false), NOW);
    expect(see()).toBeNull();
    shareFeedback(check, true, NOW);
    expect(see()).toBeNull(); // shared, but this student is not marked yet
    saveReview(teacher.id, student.id, review("Clear answer.", true, true), NOW);
    const feedback = see()!;
    expect(feedback.comment).toBe("Clear answer.");
    expect(feedback.items.map((item) => item.score)).toEqual([4, null, null]);
    expect(feedback.items[0]!.text).toBe(own[0]!.text);
    // Nothing about the talk in person, times or notes.
    expect(Object.keys(feedback).sort()).toEqual(["comment", "items"]);
    expect(Object.keys(feedback.items[0]!).sort()).toEqual(["name", "score", "text"]);
    expect(see(other.student)).toBeNull();
    shareFeedback(check, false, NOW);
    expect(see()).toBeNull();
  });
});
