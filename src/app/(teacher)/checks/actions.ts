"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ownCheck, requireTeacher } from "@/lib/access";
import { approve } from "@/lib/changes";
import {
  closeCheck,
  createCheck,
  newCheckInput,
  openCheck,
  openCheckInput,
  saveTemplates,
  templatesInput,
  updateDraft,
  updateOpened,
} from "@/lib/checks";
import { NOT_DELETED, fieldErrors, type FormState } from "@/lib/form";
import { loadDemo } from "@/lib/demo";
import { shareFeedback } from "@/lib/results";
import { deleteCheck } from "@/lib/retention";

function readForm(data: FormData) {
  const text = (name: string) => String(data.get(name) ?? "");
  // An empty number box must not turn into 0.
  const number = (name: string) => (text(name).trim() === "" ? undefined : text(name));
  return {
    title: text("title"),
    promptText: text("promptText"),
    labelKind: text("labelKind"),
    entry: text("entry"),
    questionCount: number("questionCount"),
    thinkSeconds: number("thinkSeconds"),
    answerSeconds: number("answerSeconds"),
    questionMode: text("questionMode"),
    allowTypedForAll: data.get("allowTypedForAll") === "on",
    contact: text("contact"),
    closesAt: number("closesAt"),
    retentionDays: number("retentionDays"),
    rubric: data.getAll("rubric").map(String),
  };
}

export async function createCheckAction(_previous: FormState, data: FormData): Promise<FormState> {
  const teacher = await requireTeacher();
  const parsed = newCheckInput(Date.now()).safeParse(readForm(data));
  if (!parsed.success) return fieldErrors(parsed.error);
  const check = createCheck(teacher, parsed.data);
  redirect(`/checks/${check.id}/edit?step=questions`);
}

export async function updateCheckAction(checkId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  if (check.status === "draft") {
    const parsed = newCheckInput(Date.now()).safeParse(readForm(data));
    if (!parsed.success) return fieldErrors(parsed.error);
    updateDraft(check, parsed.data);
  } else {
    const parsed = openCheckInput(Date.now(), check.closesAt).safeParse(readForm(data));
    if (!parsed.success) return fieldErrors(parsed.error);
    updateOpened(check, parsed.data);
  }
  revalidatePath(`/checks/${check.id}`, "layout");
  return { ok: "Saved." };
}

export async function saveTemplatesAction(checkId: string, templates: unknown, previewed: boolean): Promise<Record<string, string>> {
  const { check } = await ownCheck(checkId);
  const parsed = templatesInput.safeParse(templates);
  if (!parsed.success) return { all: "These questions could not be read. Reload the page and try again." };
  const problems = saveTemplates(check, parsed.data, previewed === true);
  if (!Object.keys(problems).length) revalidatePath(`/checks/${check.id}`, "layout");
  return problems;
}

export async function openCheckAction(checkId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  const problem = openCheck(check, { permission: data.get("permission") === "on", age: data.get("age") === "on" });
  switch (problem) {
    case "preview":
      return { error: "Look at a preview of the questions first, and save it." };
    case "permission":
      return { fields: { permission: "Confirm this before you open the check." } };
    case "age":
      return { fields: { age: "Confirm this before you open the check." } };
    case "date":
      return { error: "The close date has passed. Choose a new one in Settings." };
  }
  revalidatePath(`/checks/${check.id}`, "layout");
  return {};
}

export async function loadDemoAction(): Promise<FormState> {
  const result = loadDemo(await requireTeacher());
  if ("error" in result) return { error: result.error };
  revalidatePath("/checks", "layout");
  redirect(`/checks/${result.id}`);
}

export async function deleteCheckAction(checkId: string): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  if (!deleteCheck(check.id)) return { error: NOT_DELETED };
  revalidatePath("/checks", "layout");
  redirect("/checks");
}

export async function closeCheckAction(checkId: string): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  closeCheck(check);
  revalidatePath(`/checks/${check.id}`, "layout");
  return {};
}

export async function approveAllAction(checkId: string): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  approve(check);
  revalidatePath(`/checks/${check.id}`, "layout");
  return {};
}

export async function shareAction(checkId: string, share: boolean): Promise<FormState> {
  const { check } = await ownCheck(checkId);
  shareFeedback(check, share === true);
  revalidatePath(`/checks/${check.id}`, "layout");
  return {};
}
