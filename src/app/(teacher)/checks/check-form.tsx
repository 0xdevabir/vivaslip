"use client";

import { useState } from "react";
import { ActionForm, Field, FormMessage, Submit, TextArea, Tick } from "@/components/form";
import { useInBrowser } from "@/components/local-time";
import type { FormAction } from "@/lib/form";
import { estimateSeconds, minutesAndSeconds } from "@/lib/marking";

export type CheckFormValues = {
  title: string;
  promptText: string;
  labelKind: "name" | "id";
  entry: "link" | "list";
  questionCount: number;
  thinkSeconds: number;
  answerSeconds: number;
  questionMode: "auto" | "approve";
  allowTypedForAll: boolean;
  contact: string;
  closesAt: number | null;
  retentionDays: number;
  rubric: string[];
};

function Part({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-x-10 gap-y-4 border-t border-rule py-8 md:grid-cols-[15rem_1fr]">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-xl" aria-hidden="true">
          {title}
        </h2>
        {note ? <p className="mt-1 text-[0.9375rem] text-soft">{note}</p> : null}
      </div>
      <div className="max-w-xl space-y-5">{children}</div>
    </fieldset>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const localValue = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function twoWeeksAhead(): number {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  d.setHours(23, 59, 0, 0);
  return d.getTime();
}

/** Shows local time, sends milliseconds, so the server never has to guess a time zone. */
function CloseDate({ initial }: { initial: number | null }) {
  const [value, setValue] = useState(() => initial ?? twoWeeksAhead());
  const [shown, setShown] = useState(() => localValue(value));
  return (
    <>
      <Field
        name="closesAtLocal"
        label="Closes"
        hint="In your time zone. No new question can be opened after this."
        type="datetime-local"
        value={shown}
        onChange={(event) => {
          setShown(event.target.value);
          setValue(new Date(event.target.value).getTime());
        }}
        inputClassName="max-w-64"
      />
      <input type="hidden" name="closesAt" value={Number.isFinite(value) ? value : ""} />
    </>
  );
}

export function CheckForm({
  action,
  values,
  fixed = false,
  submit,
}: {
  action: FormAction;
  values: CheckFormValues;
  /** True once the check has been opened: the notice already promised these. */
  fixed?: boolean;
  submit: string;
}) {
  const [count, setCount] = useState(String(values.questionCount));
  const [answer, setAnswer] = useState(String(values.answerSeconds));
  const inBrowser = useInBrowser();
  const estimate = estimateSeconds(Number(count) || 0, Number(answer) || 0);

  // The server names the field "closesAt"; the visible box is "closesAtLocal".
  const wrapped: FormAction = async (previous, data) => {
    const state = await action(previous, data);
    const wrong = state?.fields?.closesAt;
    return wrong ? { ...state, fields: { ...state.fields, closesAtLocal: wrong } } : (state ?? {});
  };

  return (
    <ActionForm action={wrapped} className="mt-8">
      <Part title="The work">
        <Field name="title" label="Title" hint="Students see this." defaultValue={values.title} maxLength={120} placeholder="History 201, essay 2" />
        {fixed ? null : (
          <TextArea
            name="promptText"
            label="Assignment text (optional)"
            hint="Paste what you asked for. Sentences copied from it are not used for questions."
            rows={4}
            maxLength={10000}
            defaultValue={values.promptText}
          />
        )}
      </Part>

      {fixed ? null : (
        <Part title="Questions and time" note="Every student gets the same number and the same times.">
          <div className="grid gap-5 sm:grid-cols-3">
            <Field name="questionCount" label="Questions" type="number" min={1} max={6} value={count} onChange={(e) => setCount(e.target.value)} />
            <Field name="thinkSeconds" label="Time to think" unit="s" type="number" min={0} max={120} defaultValue={values.thinkSeconds} />
            <Field name="answerSeconds" label="Time to answer" unit="s" type="number" min={30} max={180} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </div>
          <div className="notice" aria-live="polite">
            <p>
              Marking should take <strong>about {minutesAndSeconds(estimate)} a student</strong>.
              {estimate > 180 ? " Fewer or shorter questions would bring it under 3 minutes." : ""}
            </p>
            <p className="text-[0.9375rem] text-soft">
              This is arithmetic, not a measurement: answers played at 1.5x, plus 15 s a question to read and score.
            </p>
          </div>
          <div role="radiogroup" aria-label="How questions reach students">
            <p className="font-semibold">How questions reach students</p>
            <Tick type="radio" name="questionMode" value="auto" defaultChecked={values.questionMode === "auto"} hint="A student can finish in one visit.">
              Straight away
            </Tick>
            <Tick
              type="radio"
              name="questionMode"
              value="approve"
              defaultChecked={values.questionMode === "approve"}
              hint="Each student sends the work, waits for you, and comes back later."
            >
              After I approve them
            </Tick>
          </div>
        </Part>
      )}

      <Part title="Students">
        {fixed ? null : (
          <>
            <div role="radiogroup" aria-label="How students come in">
              <p className="font-semibold">How students come in</p>
              <Tick type="radio" name="entry" value="link" defaultChecked={values.entry === "link"} hint="Good for one class. Students write who they are.">
                One link for everybody
              </Tick>
              <Tick
                type="radio"
                name="entry"
                value="list"
                defaultChecked={values.entry === "list"}
                hint="You paste a class list, and can invite everyone or a random part of it."
              >
                A private link for each student
              </Tick>
            </div>
            <div role="radiogroup" aria-label="What students write about themselves">
              <p className="font-semibold">Students are known by</p>
              <Tick type="radio" name="labelKind" value="name" defaultChecked={values.labelKind === "name"}>
                Name
              </Tick>
              <Tick type="radio" name="labelKind" value="id" defaultChecked={values.labelKind === "id"}>
                Student ID
              </Tick>
            </div>
          </>
        )}
        <Tick
          name="allowTypedForAll"
          defaultChecked={values.allowTypedForAll}
          hint="Without this, a student who can't record asks you, and you choose what fits."
        >
          Anyone may type their answers instead of recording
        </Tick>
        <Field
          name="contact"
          label="Who students can ask about their data"
          hint="An email address or an office. It appears in the notice."
          defaultValue={values.contact}
          maxLength={200}
        />
      </Part>

      <Part title="Dates">
        {inBrowser ? <CloseDate initial={values.closesAt} /> : <div className="h-28" />}
        <Field
          name="retentionDays"
          label="Keep recordings and student work after closing"
          hint="Then they are deleted from the disk. For students who have already agreed, the date can only come closer."
          unit="days"
          type="number"
          min={7}
          max={180}
          defaultValue={values.retentionDays}
          inputClassName="max-w-28"
        />
      </Part>

      <Part title="Score names" note="Only you give scores. VivaSlip never adds them up.">
        {values.rubric.map((name, index) => (
          <Field key={index} name="rubric" label={`Score ${index + 1}`} defaultValue={name} maxLength={60} />
        ))}
      </Part>

      <div className="space-y-4 border-t border-rule py-6 md:pl-[17.5rem]">
        <FormMessage />
        <Submit disabled={!inBrowser}>{submit}</Submit>
      </div>
    </ActionForm>
  );
}
