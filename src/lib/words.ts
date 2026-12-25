import type { Check, Participant } from "@/db/schema";

/** One short, neutral state for a student in lists and exports. */
export function statusWords(p: Pick<Participant, "status" | "agreedAt" | "answerMode">, marked: boolean): string {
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
