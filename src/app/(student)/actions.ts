"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import type { Check, Participant } from "@/db/schema";
import { STUDENT_COOKIE, cookieOptions, currentStudent } from "@/lib/access";
import { DAY, isOpen } from "@/lib/checks";
import { fieldErrors, type FormState } from "@/lib/form";
import { stopAndDelete } from "@/lib/retention";
import { studentToken } from "@/lib/student-links";
import { agree, askForAnotherWay, enter, findCheckByCode, labelField, noticeFacts, submitWork, workInput } from "@/lib/students";

const CHANGED: FormState = { error: "Your teacher changed this check while you were reading. Read the notice again, then continue." };
const CLOSED: FormState = { error: "This check has closed. Ask your teacher." };
const LOST: FormState = { error: "We can't tell who you are any more. Open your private link again." };

async function remember(check: Check, participant: Participant) {
  (await cookies()).set(STUDENT_COOKIE, studentToken(participant), cookieOptions(check.closesAt + 180 * DAY));
}

export async function enterAction(code: string, _previous: FormState, data: FormData): Promise<FormState> {
  const check = findCheckByCode(code);
  if (!check || !isOpen(check)) return CLOSED;
  const label = labelField(check.labelKind).safeParse(String(data.get("label") ?? ""));
  if (!label.success) return { fields: { label: label.error.issues[0]?.message ?? "Write this again." } };
  const otherWay = data.get("choice") === "other";
  if (!otherWay) {
    if (data.get("agree") !== "on") return { fields: { agree: "Tick this if you agree, or choose “I need another way”." } };
    if (data.get("version") !== noticeFacts(check).version) return CHANGED;
  }
  const result = enter(check, label.data, !otherWay);
  if (!result.ok) {
    const what = check.labelKind === "id" ? "ID" : "name";
    switch (result.reason) {
      case "closed":
        return CLOSED;
      case "list":
        return { error: "This check uses private links. Open the link your teacher sent you." };
      case "taken":
        return { fields: { label: `This ${what} has already started. If that was you, open your private link. If you don't have it, your teacher can send it again.` } };
      case "full":
        return { error: "This check has no more places. Ask your teacher." };
      case "busy":
        return { error: "Many people are starting right now. Wait a few minutes and try again." };
    }
  }
  await remember(check, result.participant);
  redirect("/s");
}

export async function agreeAction(_previous: FormState, data: FormData): Promise<FormState> {
  const student = await currentStudent();
  if (!student) return LOST;
  const { check, participant } = student;
  if (data.get("choice") === "other") {
    askForAnotherWay(getDb(), check, participant);
    redirect("/s");
  }
  if (data.get("agree") !== "on") return { fields: { agree: "Tick this if you agree, or choose “I need another way”." } };
  if (data.get("version") !== noticeFacts(check, participant).version) return CHANGED;
  if (!isOpen(check)) return CLOSED;
  agree(check, participant);
  redirect("/s");
}

export async function submitWorkAction(_previous: FormState, data: FormData): Promise<FormState> {
  const student = await currentStudent();
  if (!student) return LOST;
  const text = workInput.safeParse(String(data.get("work") ?? ""));
  if (!text.success) return fieldErrors(text.error);
  const problem = submitWork(student.check, student.participant, text.data);
  if (problem) return { fields: { work: problem } };
  redirect("/s");
}

export async function askAction(): Promise<FormState> {
  const student = await currentStudent();
  if (!student) return LOST;
  if (askForAnotherWay(getDb(), student.check, student.participant) === "open")
    return { error: "A question is still open. Its time runs out by itself. Then you can ask for another way, and your teacher can give you another question." };
  redirect("/s");
}

export async function stopAction(): Promise<FormState> {
  const student = await currentStudent();
  if (!student) return LOST;
  if (stopAndDelete(student.participant) === "too_late")
    return { error: "Your last answer has been sent, so this can no longer be stopped here. Ask your teacher to delete it." };
  redirect("/s");
}
