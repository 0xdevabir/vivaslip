"use server";

import { revalidatePath } from "next/cache";
import { ownCheck, ownParticipant } from "@/lib/access";
import { addToList, invite, makeDraw, percentField, type LineProblem } from "@/lib/class-list";
import type { FormState } from "@/lib/form";
import { count } from "@/lib/words";

export type ListState = FormState & { problems?: LineProblem[]; added?: number };

export async function addAction(checkId: string, _previous: FormState, data: FormData): Promise<ListState> {
  const { check } = await ownCheck(checkId);
  const result = addToList(check, String(data.get("list") ?? ""));
  if ("error" in result) return { fields: { list: result.error } };
  revalidatePath(`/checks/${check.id}`, "layout");
  return { ...result, ok: result.added ? `${count(result.added, "student")} added.` : "No student was added." };
}

export async function inviteAllAction(checkId: string): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  const invited = invite(check);
  revalidatePath(`/checks/${check.id}`, "layout");
  return { ok: `${count(invited, "student")} chosen.` };
}

export async function inviteOneAction(participantId: string): Promise<FormState> {
  const { check } = await ownParticipant(participantId);
  invite(check, participantId);
  revalidatePath(`/checks/${check.id}`, "layout");
  return {};
}

export async function drawAction(checkId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  const percent = percentField.safeParse(data.get("percent") || undefined);
  if (!percent.success) return { fields: { percent: percent.error.issues[0]?.message ?? "Write a whole number from 1 to 100." } };
  const result = makeDraw(check, percent.data);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/checks/${check.id}`, "layout");
  return { ok: `${count(result.draw.drawn, "student")} of ${result.draw.listed} chosen at random.` };
}
