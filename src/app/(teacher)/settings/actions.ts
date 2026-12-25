"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { teachers } from "@/db/schema";
import { TEACHER_COOKIE, requireTeacher } from "@/lib/access";
import { changePassword, nameField, newPasswordField } from "@/lib/accounts";
import { NOT_DELETED, fieldErrors, type FormState } from "@/lib/form";
import { limits } from "@/lib/rate-limit";
import { deleteAccount } from "@/lib/retention";
import { verifyPassword } from "@/lib/passwords";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

export async function saveProfile(_previous: FormState, data: FormData): Promise<FormState> {
  const teacher = await requireTeacher();
  const parsed = z.object({ name: nameField }).safeParse({ name: data.get("name") });
  if (!parsed.success) return fieldErrors(parsed.error);
  getDb()
    .update(teachers)
    .set({ name: parsed.data.name, shortcutsOn: data.get("shortcuts") === "on" })
    .where(eq(teachers.id, teacher.id))
    .run();
  revalidatePath("/settings");
  return { ok: "Saved." };
}

export async function deleteAccountAction(_previous: FormState, data: FormData): Promise<FormState> {
  const teacher = await requireTeacher();
  const password = z.string().min(1).max(1000).safeParse(data.get("password"));
  if (!password.success) return { fields: { password: "Write your password." } };
  if (!limits.login.take(teacher.email)) return { error: "Too many tries. Wait 15 minutes and try again." };
  if (!(await verifyPassword(password.data, teacher.passwordHash))) return { fields: { password: "This is not your password." } };
  limits.login.clear(teacher.email);
  if (!deleteAccount(teacher.id)) return { error: NOT_DELETED };
  (await cookies()).delete(TEACHER_COOKIE);
  redirect("/login?deleted=1");
}

export async function savePassword(_previous: FormState, data: FormData): Promise<FormState> {
  const teacher = await requireTeacher();
  const parsed = z
    .object({ current: z.string().min(1, "Write your current password.").max(1000), next: newPasswordField })
    .safeParse({ current: data.get("current"), next: data.get("next") });
  if (!parsed.success) return fieldErrors(parsed.error);
  if (!limits.login.take(teacher.email)) return { error: "Too many tries. Wait 15 minutes and try again." };
  const keep = (await cookies()).get(TEACHER_COOKIE)?.value;
  if (!(await changePassword(teacher, parsed.data.current, parsed.data.next, keep))) {
    return { fields: { current: "This is not your current password." } };
  }
  limits.login.clear(teacher.email);
  return { ok: "Password changed. Your other devices are logged out." };
}
