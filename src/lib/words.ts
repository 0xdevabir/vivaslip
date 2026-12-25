import type { Check, Participant } from "@/db/schema";

/** The student asked for another way to answer, and the teacher has not chosen one yet. */
export const isAsking = (p: Pick<Participant, "status" | "otherWayRequestedAt" | "contentDeletedAt">): boolean =>
  p.otherWayRequestedAt !== null && p.contentDeletedAt === null && ["invited", "awaiting_approval", "ready", "in_progress"].includes(p.status);

/** What the teacher chose for one student, or null for recording at the normal time. */
export function otherWayWords(p: Pick<Participant, "answerMode" | "timeFactor">): string | null {
  if (p.answerMode === "in_person") return "Talks in person";
  const time = p.timeFactor === 1 ? "" : `${p.timeFactor} times the usual time`;
  return [p.answerMode === "typed" ? "Types answers" : "", time].filter(Boolean).join(", with ") || null;
}

/** One short, neutral state for a student in lists and exports. */
export function statusWords(p: Pick<Participant, "status" | "agreedAt" | "answerMode" | "otherWayRequestedAt" | "contentDeletedAt">, marked: boolean): string {
  if (isAsking(p)) return "Asks for another way";
  if (p.contentDeletedAt !== null && p.status !== "stopped" && !marked) return p.status === "submitted" ? "Finished, work deleted" : "Did not finish, work deleted";
  if (p.answerMode === "in_person" && p.status !== "submitted" && p.status !== "stopped") return "Talks in person";
  switch (p.status) {
    case "not_invited":
      return "Not chosen";
    case "invited":
      return p.agreedAt === null ? "Not started" : "Has not sent the work yet";
    case "awaiting_approval":
      return "Questions wait for you";
    case "ready":
      return "Ready to answer";
    case "in_progress":
      return "Answering";
    case "submitted":
      return marked ? "Marked" : "Finished";
    case "stopped":
      return "Stopped and deleted";
  }
}

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const labelWord = (check: Pick<Check, "labelKind">): string => (check.labelKind === "id" ? "Student ID" : "Name");
