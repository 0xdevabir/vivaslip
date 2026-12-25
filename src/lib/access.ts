import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { answers, checks, participants, questions, type Answer, type Check, type Participant, type Question, type Teacher } from "@/db/schema";
import { teacherFromToken } from "./accounts";
import { appUrl, isHttps } from "./env";
import { studentFromToken, type Student } from "./student-links";

/**
 * Who may see what. Every page, action and route handler goes through here.
 * Something that belongs to another teacher looks the same as something that does not exist.
 */

export const TEACHER_COOKIE = "vs_teacher";
export const STUDENT_COOKIE = "vs_student";

export function cookieOptions(expiresAt?: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps(),
    path: "/",
    ...(expiresAt ? { expires: new Date(expiresAt) } : {}),
  };
}

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim());
  }
  return undefined;
}

/** Route handlers that change something accept only our own pages. */
export function sameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(appUrl()).origin;
}

export async function currentTeacher(): Promise<Teacher | null> {
  return teacherFromToken((await cookies()).get(TEACHER_COOKIE)?.value);
}

/** For pages and server actions. */
export async function requireTeacher(): Promise<Teacher> {
  return (await currentTeacher()) ?? redirect("/login");
}

/** For route handlers. */
export function teacherFromRequest(request: Request): Teacher | null {
  return teacherFromToken(readCookie(request, TEACHER_COOKIE));
}

export function findOwnCheck(teacherId: string, checkId: string): Check | null {
  return (
    getDb()
      .select()
      .from(checks)
      .where(and(eq(checks.id, checkId), eq(checks.teacherId, teacherId)))
      .get() ?? null
  );
}

export function findOwnParticipant(teacherId: string, participantId: string): { check: Check; participant: Participant } | null {
  return (
    getDb()
      .select({ check: checks, participant: participants })
      .from(participants)
      .innerJoin(checks, eq(checks.id, participants.checkId))
      .where(and(eq(participants.id, participantId), eq(checks.teacherId, teacherId)))
      .get() ?? null
  );
}

export type OwnQuestion = { check: Check; participant: Participant; question: Question };

export function findOwnQuestion(teacherId: string, questionId: string): OwnQuestion | null {
  return (
    getDb()
      .select({ check: checks, participant: participants, question: questions })
      .from(questions)
      .innerJoin(participants, eq(participants.id, questions.participantId))
      .innerJoin(checks, eq(checks.id, participants.checkId))
      .where(and(eq(questions.id, questionId), eq(checks.teacherId, teacherId)))
      .get() ?? null
  );
}

export function findOwnAnswer(teacherId: string, answerId: string): (OwnQuestion & { answer: Answer }) | null {
  return (
    getDb()
      .select({ check: checks, participant: participants, question: questions, answer: answers })
      .from(answers)
      .innerJoin(questions, eq(questions.id, answers.questionId))
      .innerJoin(participants, eq(participants.id, questions.participantId))
      .innerJoin(checks, eq(checks.id, participants.checkId))
      .where(and(eq(answers.id, answerId), eq(checks.teacherId, teacherId)))
      .get() ?? null
  );
}

export async function ownCheck(checkId: string): Promise<{ teacher: Teacher; check: Check }> {
  const teacher = await requireTeacher();
  return { teacher, check: findOwnCheck(teacher.id, checkId) ?? notFound() };
}

export async function ownParticipant(participantId: string): Promise<{ teacher: Teacher; check: Check; participant: Participant }> {
  const teacher = await requireTeacher();
  return { teacher, ...(findOwnParticipant(teacher.id, participantId) ?? notFound()) };
}

/** The student's cookie holds the same signed token as the private link. */
export async function currentStudent(): Promise<Student | null> {
  return studentFromToken((await cookies()).get(STUDENT_COOKIE)?.value);
}

export function studentFromRequest(request: Request): Student | null {
  return studentFromToken(readCookie(request, STUDENT_COOKIE));
}
