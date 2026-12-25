"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TEACHER_COOKIE, cookieOptions } from "@/lib/access";
import { createSession, createTeacher, endSession, signupInput } from "@/lib/accounts";
import { signupAllowed } from "@/lib/env";
import { fieldErrors, type FormState } from "@/lib/form";

export async function signUp(_previous: FormState, data: FormData): Promise<FormState> {
  if (!signupAllowed()) return { error: "New accounts are switched off on this server." };
  const parsed = signupInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return fieldErrors(parsed.error);
  const teacher = await createTeacher(parsed.data);
  if (!teacher) return { fields: { email: "There is already an account with this email. Log in instead." } };
  const session = createSession(teacher.id);
  (await cookies()).set(TEACHER_COOKIE, session.token, cookieOptions(session.expiresAt));
  redirect("/checks");
}

export async function logOut(): Promise<void> {
  const jar = await cookies();
  endSession(jar.get(TEACHER_COOKIE)?.value);
  jar.delete(TEACHER_COOKIE);
  redirect("/login");
}
