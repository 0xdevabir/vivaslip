"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ownParticipant, requireTeacher, findOwnQuestion } from "@/lib/access";
import { approve, changeWording, chooseSentence, giveAnother, newLink, nextToApprove, swapWithReserve, wordingField } from "@/lib/changes";
import { NOT_DELETED, type FormState } from "@/lib/form";
import { otherWayInput, setOtherWay } from "@/lib/other-way";
import { deleteStudent } from "@/lib/retention";

const MISSING: FormState = { error: "This question is not there any more. Reload the page." };

async function onQuestion(questionId: string, change: (own: NonNullable<ReturnType<typeof findOwnQuestion>>) => string | null, ok: string): Promise<FormState> {
  const teacher = await requireTeacher();
  const own = findOwnQuestion(teacher.id, questionId);
  if (!own) return MISSING;
  const problem = change(own);
  revalidatePath(`/checks/${own.check.id}/students/${own.participant.id}`);
  return problem ? { error: problem } : { ok };
}

export async function wordingAction(questionId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const text = wordingField.safeParse(String(data.get("text") ?? ""));
  if (!text.success) return { fields: { text: text.error.issues[0]?.message ?? "Write a question." } };
  return onQuestion(questionId, (own) => changeWording(own, text.data, data.get("whole") === "on"), "Question changed.");
}

export async function sentenceAction(questionId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const start = Number(data.get("start") ?? NaN);
  if (!Number.isInteger(start)) return { error: "Choose a sentence first." };
  return onQuestion(questionId, (own) => chooseSentence(own, start), "Question changed.");
}

export async function swapAction(questionId: string, _previous: FormState, data: FormData): Promise<FormState> {
  return onQuestion(questionId, (own) => swapWithReserve(own, String(data.get("reserve") ?? "")), "Question changed.");
}

export async function anotherAction(questionId: string): Promise<FormState> {
  return onQuestion(questionId, (own) => giveAnother(own), "Another question is ready for this student.");
}

export async function approveAction(participantId: string): Promise<FormState> {
  const { check } = await ownParticipant(participantId);
  approve(check, participantId);
  const next = nextToApprove(check.id);
  revalidatePath(`/checks/${check.id}`);
  redirect(next ? `/checks/${check.id}/students/${next}` : `/checks/${check.id}`);
}

export async function deleteStudentAction(participantId: string): Promise<FormState> {
  const { check, participant } = await ownParticipant(participantId);
  if (!deleteStudent(participant.id)) return { error: NOT_DELETED };
  revalidatePath(`/checks/${check.id}`, "layout");
  redirect(`/checks/${check.id}`);
}

export async function newLinkAction(participantId: string): Promise<FormState> {
  const { check, participant } = await ownParticipant(participantId);
  newLink(participant);
  revalidatePath(`/checks/${check.id}/students/${participantId}`);
  return { ok: "The old link has stopped working. Send the student the new one." };
}

export async function otherWayAction(participantId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const { check, participant } = await ownParticipant(participantId);
  const input = otherWayInput.safeParse({ mode: data.get("mode"), factor: data.get("factor") ?? 1 });
  if (!input.success) return { error: "Choose one of the ways to answer." };
  const problem = setOtherWay({ check, participant }, input.data);
  revalidatePath(`/checks/${check.id}`, "layout");
  return problem ? { error: problem } : { ok: "Saved. The student sees it on their page." };
}
