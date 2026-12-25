import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { participants, questions, submissions, type Check, type Participant } from "@/db/schema";
import { openQuestionOf } from "./answers";
import { DAY, readTemplates } from "./checks";
import { generate } from "./questions";
import { insertQuestions, seedFor } from "./students";

export const FACTORS = [1, 1.25, 1.5, 2] as const;
export const otherWayInput = z.object({
  mode: z.enum(["audio", "typed", "in_person"]),
  factor: z.coerce.number().refine((value) => (FACTORS as readonly number[]).includes(value)),
});

/** Typed answers, more time or a talk. No reason is asked for or stored. */
export function setOtherWay(
  { check, participant }: { check: Check; participant: Participant },
  { mode, factor }: z.infer<typeof otherWayInput>,
): string | null {
  if (participant.status === "stopped" || participant.contentDeletedAt !== null) return "The work of this student is deleted.";
  if (participant.status === "not_invited") return "This student was not chosen for this check.";
  if (participant.status === "submitted") return "This student has finished. Give another question first, then choose how they answer it.";
  return getDb().transaction((tx) => {
    if (openQuestionOf(tx, participant.id)) return "The student has a question open right now. Try again in a few minutes.";
    const sent = tx.select({ id: submissions.participantId }).from(submissions).where(eq(submissions.participantId, participant.id)).get();
    if (!sent) {
      // Questions made without a text belong to a talk. A student who sends work gets questions about it.
      if (mode !== "in_person") tx.delete(questions).where(eq(questions.participantId, participant.id)).run();
      else if (!tx.select({ id: questions.id }).from(questions).where(eq(questions.participantId, participant.id)).get())
        insertQuestions(tx, participant.id, generate("", { count: check.questionCount, seed: seedFor(participant.id), templates: readTemplates(check) }));
    }
    tx.update(participants)
      .set({
        answerMode: mode,
        timeFactor: mode === "in_person" ? 1 : factor,
        // Whatever the teacher chose, the request is dealt with. The student can ask again.
        otherWayRequestedAt: null,
        deleteContentAt: sql`coalesce(${participants.deleteContentAt}, ${check.closesAt + check.retentionDays * DAY})`,
      })
      .where(eq(participants.id, participant.id))
      .run();
    return null;
  });
}
