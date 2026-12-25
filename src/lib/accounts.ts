import { createHash, randomBytes } from "node:crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { sessions, teachers, type Teacher } from "@/db/schema";
import { newId } from "./ids";
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, verifyNothing, verifyPassword } from "./passwords";
import { limits } from "./rate-limit";

export const SESSION_MS = 14 * 24 * 60 * 60_000;

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Use an email address of at most 254 characters.")
  .pipe(z.email("Write a full email address, like name@school.edu."));
export const newPasswordField = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);
export const nameField = z.string().trim().min(1, "Write the name your students know you by.").max(80, "Use at most 80 characters.");

export const signupInput = z.object({ name: nameField, email: emailField, password: newPasswordField });

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createTeacher(input: z.infer<typeof signupInput>, now = Date.now()): Promise<Teacher | null> {
  const passwordHash = await hashPassword(input.password);
  const rows = getDb()
    .insert(teachers)
    .values({ id: newId(), email: input.email, name: input.name, passwordHash, createdAt: now })
    .onConflictDoNothing({ target: teachers.email })
    .returning()
    .all();
  return rows[0] ?? null;
}

export type LoginResult = { ok: true; teacher: Teacher } | { ok: false; reason: "wrong" | "too_many" };

export async function logIn(emailRaw: string, password: string, now = Date.now()): Promise<LoginResult> {
  const email = emailRaw.trim().toLowerCase().slice(0, 254);
  // Counted before the slow password check, so parallel tries can't slip through.
  if (!limits.login.take(email, now)) return { ok: false, reason: "too_many" };
  const teacher = getDb().select().from(teachers).where(eq(teachers.email, email)).get();
  const usable = password.length <= PASSWORD_MAX ? password : "";
  const right = teacher ? await verifyPassword(usable, teacher.passwordHash) : await verifyNothing(usable);
  if (!teacher || !right) return { ok: false, reason: "wrong" };
  limits.login.clear(email);
  return { ok: true, teacher };
}

export function createSession(teacherId: string, now = Date.now()): { token: string; expiresAt: number } {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + SESSION_MS;
  const db = getDb();
  db.delete(sessions).where(lt(sessions.expiresAt, now)).run();
  db.insert(sessions).values({ tokenHash: hashToken(token), teacherId, expiresAt }).run();
  return { token, expiresAt };
}

export function teacherFromToken(token: string | undefined, now = Date.now()): Teacher | null {
  if (!token) return null;
  const row = getDb()
    .select({ teacher: teachers, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(teachers, eq(teachers.id, sessions.teacherId))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();
  return row && row.expiresAt > now ? row.teacher : null;
}

export function endSession(token: string | undefined): void {
  if (token) getDb().delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run();
}

/** Changes the password and signs out every other device. */
export async function changePassword(teacher: Teacher, current: string, next: string, keepToken?: string): Promise<boolean> {
  if (!(await verifyPassword(current, teacher.passwordHash))) return false;
  await setPassword(teacher.id, next, keepToken);
  return true;
}

export async function setPassword(teacherId: string, next: string, keepToken?: string): Promise<void> {
  const passwordHash = await hashPassword(next);
  getDb().transaction((tx) => {
    tx.update(teachers).set({ passwordHash }).where(eq(teachers.id, teacherId)).run();
    tx.delete(sessions)
      .where(and(eq(sessions.teacherId, teacherId), keepToken ? ne(sessions.tokenHash, hashToken(keepToken)) : undefined))
      .run();
  });
}
