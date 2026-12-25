import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { answers, checks, participants, questions, reviews, scores, type Check, type Participant } from "@/db/schema";
import { readRubric } from "./checks";
import { answerNotes, markedStudents, studentNotes } from "./review";
import { listStudents } from "./students";
import { labelWord, statusWords } from "./words";

const COUNTS = ["main", "replacement"] as const;

export type Overview = { invited: number; started: number; finished: number; marked: number; scores: number[] };

/** Counts only. No average, no order of students. Students who stopped or were not chosen are left out. */
export function overview(check: Check, students = listStudents(check.id), marked = markedStudents(check.id)): Overview {
  const taking = students.filter((s) => s.status !== "not_invited" && s.status !== "stopped");
  const finished = taking.filter((s) => s.status === "submitted");
  const given = getDb()
    .select({ score: scores.score })
    .from(scores)
    .innerJoin(questions, eq(questions.id, scores.questionId))
    .innerJoin(participants, eq(participants.id, questions.participantId))
    .where(and(eq(participants.checkId, check.id), inArray(questions.role, COUNTS)))
    .all();
  return {
    invited: taking.length,
    started: taking.filter((s) => s.agreedAt !== null || s.status === "submitted").length,
    finished: finished.length,
    marked: finished.filter((s) => marked.has(s.id)).length,
    scores: readRubric(check).map((_, i) => given.filter((g) => g.score === i + 1).length),
  };
}

/** One row per student: name, status, a score per question, talk in person, comment, neutral notes. */
export function resultRows(check: Check, now = Date.now()): (string | number)[][] {
  const db = getDb();
  const rows = db
    .select({ question: questions, answer: answers, score: scores.score })
    .from(questions)
    .innerJoin(participants, eq(participants.id, questions.participantId))
    .leftJoin(answers, eq(answers.questionId, questions.id))
    .leftJoin(scores, eq(scores.questionId, questions.id))
    .where(and(eq(participants.checkId, check.id), ne(questions.role, "reserve")))
    .orderBy(asc(questions.position))
    .all();
  const reviewOf = new Map(
    db
      .select({ review: reviews })
      .from(reviews)
      .innerJoin(participants, eq(participants.id, reviews.participantId))
      .where(eq(participants.checkId, check.id))
      .all()
      .map(({ review }) => [review.participantId, review]),
  );
  const width = check.questionCount;
  const students = listStudents(check.id).map((student) => {
    const own = rows.filter((row) => row.question.participantId === student.id);
    const asked = own.filter((row) => row.question.role !== "replaced");
    const review = reviewOf.get(student.id);
    const inPerson = student.answerMode === "in_person";
    const replaced = own.length - asked.length;
    const notes = [
      ...studentNotes(student),
      ...asked.flatMap(({ question, answer }, i) =>
        inPerson && question.status === "pending"
          ? []
          : answerNotes(question, answer?.committedAt ? answer : null, now).map((note) => `Question ${i + 1}: ${note}`),
      ),
      ...(replaced ? [replaced === 1 ? "1 question replaced by you" : `${replaced} questions replaced by you`] : []),
    ];
    return [
      student.label,
      statusWords(student, Boolean(review?.reviewedAt)),
      ...Array.from({ length: width }, (_, i) => asked[i]?.score ?? ""),
      review?.talkInPerson ? "Yes" : "",
      review?.comment ?? "",
      notes.join("; "),
    ];
  });
  return [
    [labelWord(check), "Status", ...Array.from({ length: width }, (_, i) => `Question ${i + 1}`), "Talk in person", "Comment", "Notes"],
    ...students,
  ];
}

/** Sharing covers everyone marked now and everyone marked later. It can be taken back. */
export function shareFeedback(check: Pick<Check, "id">, share: boolean, now = Date.now()): void {
  getDb().update(checks).set({ feedbackReleasedAt: share ? now : null }).where(eq(checks.id, check.id)).run();
}

export type Feedback = { comment: string; items: { text: string; score: number | null; name: string | null }[] };

/** What the student may see: marks and the comment, and only after the teacher has both marked and shared. */
export function feedbackFor(check: Check, participant: Participant): Feedback | null {
  if (check.feedbackReleasedAt === null || participant.checkId !== check.id || participant.status !== "submitted") return null;
  const db = getDb();
  const review = db.select().from(reviews).where(eq(reviews.participantId, participant.id)).get();
  if (!review?.reviewedAt) return null;
  const rubric = readRubric(check);
  const items = db
    .select({ text: questions.text, score: scores.score })
    .from(questions)
    .leftJoin(scores, eq(scores.questionId, questions.id))
    .where(and(eq(questions.participantId, participant.id), inArray(questions.role, COUNTS)))
    .orderBy(asc(questions.position))
    .all()
    .map(({ text, score }) => ({ text, score, name: score === null ? null : (rubric[score - 1] ?? null) }));
  return { comment: review.comment, items };
}
