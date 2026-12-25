"use client";

import { ActionForm, Field, FormMessage, Submit, Tick } from "@/components/form";
import { LocalTime } from "@/components/local-time";
import type { FormAction } from "@/lib/form";
import type { NoticeFacts } from "@/lib/students";

/** The words students agree to. Changing them needs a new NOTICE_VERSION. */
export function Notice({
  action,
  facts,
  teacher,
  contact,
  labelKind,
  askLabel,
  asked = false,
}: {
  action: FormAction;
  facts: NoticeFacts;
  teacher: string;
  contact: string;
  labelKind: "name" | "id";
  askLabel: boolean;
  /** The student already asked for another way. */
  asked?: boolean;
}) {
  const label = labelKind === "id" ? "ID" : "name";
  return (
    <ActionForm action={action} className="sheet px-5 py-6 sm:px-8 sm:py-8">
      <h2 className="text-2xl">Before you start</h2>
      <div className="mt-4 space-y-4">
        <p>
          Your teacher, <strong>{teacher}</strong>, asks you to answer{" "}
          <strong>
            {facts.count} {facts.count === 1 ? "question" : "questions"}
          </strong>{" "}
          about your own work. For each one you get <strong>{facts.think} seconds</strong> to think and{" "}
          <strong>{facts.answer} seconds</strong> to {facts.typed ? "write" : "speak"}. You answer once.
        </p>
        <p>
          <strong>What is saved:</strong> the {label} you type, the text you send, and{" "}
          {facts.typed ? "the answers you type" : "a recording of your voice"}.
        </p>
        <p>
          <strong>Who can {facts.typed ? "read" : "hear"} it:</strong> your teacher, through their account. The people who
          run this VivaSlip server also have technical access to stored files.
        </p>
        <p>
          <strong>How long:</strong> {facts.typed ? "answers" : "recordings"} and text are deleted on{" "}
          <strong>
            <LocalTime ms={facts.deleteAt} />
          </strong>
          . Marks and comments can stay for up to a year after the check closes.
        </p>
        <p>
          <strong>What it is not used for:</strong> VivaSlip does not detect cheating or AI, does not identify you by your
          voice, does not mark you automatically, and does not send your work to an AI service.
        </p>
        <p>
          <strong>You have a choice:</strong> if you can&apos;t {facts.typed ? "type your answers" : "record"}, or would rather
          not, choose &ldquo;I need another way&rdquo;. You don&apos;t have to say why. You can stop and delete everything you
          sent at any time before your last answer. After that, ask your teacher.
        </p>
        <p>
          Questions about your data: <strong className="[overflow-wrap:anywhere]">{contact}</strong>.
        </p>
      </div>

      <div className="mt-6 space-y-4 border-t border-rule pt-6">
        {askLabel ? (
          <Field name="label" label={labelKind === "id" ? "Your student ID" : "Your name"} autoComplete="off" maxLength={80} inputClassName="max-w-md" />
        ) : null}
        <Tick name="agree">
          {facts.typed ? "I have read this and I agree to take part." : "I have read this and I agree to be recorded for this check."}
        </Tick>
        <input type="hidden" name="version" value={facts.version} />
        <FormMessage />
        <div className="flex flex-wrap gap-3">
          <Submit name="choice" value="continue" busy="One moment…">
            Continue
          </Submit>
          {asked ? null : (
            <Submit name="choice" value="other" className="btn btn-quiet" busy="One moment…">
              I need another way
            </Submit>
          )}
        </div>
        {asked ? null : (
          <p className="text-[0.9375rem] text-soft">
            &ldquo;I need another way&rdquo; {askLabel ? `saves only your ${label}, and` : ""} doesn&apos;t need the tick.
          </p>
        )}
      </div>
    </ActionForm>
  );
}
