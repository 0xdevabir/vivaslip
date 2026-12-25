"use client";

import { useState } from "react";
import { ActionForm, FormMessage, Submit, Tick } from "@/components/form";
import type { Participant } from "@/db/schema";
import { otherWayAction } from "./actions";

const TIMES = [
  [1, "The usual time"],
  [1.25, "1.25 times the usual time"],
  [1.5, "1.5 times the usual time"],
  [2, "Twice the usual time"],
] as const;

export function OtherWayForm({ participantId, mode, factor }: { participantId: string; mode: Participant["answerMode"]; factor: number }) {
  const [chosen, setChosen] = useState(mode);
  const way = (value: Participant["answerMode"], name: string, hint: string) => (
    <Tick type="radio" name="mode" value={value} checked={chosen === value} onChange={() => setChosen(value)} hint={hint}>
      {name}
    </Tick>
  );
  return (
    <ActionForm action={otherWayAction.bind(null, participantId)} className="mt-3 space-y-4">
      <fieldset>
        <legend className="sr-only">How this student answers</legend>
        {way("audio", "Records spoken answers", "The usual way.")}
        {way("typed", "Types the answers", "Writing gets twice the speaking time.")}
        {way("in_person", "Talks with you in person", "You ask the questions, and give the marks on the marking page. Nothing is recorded.")}
      </fieldset>
      {chosen === "in_person" ? null : (
        <div>
          <label htmlFor="factor" className="block font-semibold">
            Time to think and answer
          </label>
          <select id="factor" name="factor" defaultValue={factor} className="input mt-1.5 max-w-xs">
            {TIMES.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      <FormMessage />
      <Submit className="btn btn-quiet">Save how they answer</Submit>
    </ActionForm>
  );
}
