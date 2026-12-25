"use client";

import { useState } from "react";
import { ActionForm, FormMessage, Submit, TextArea, Tick } from "@/components/form";
import { sentenceAction, swapAction, wordingAction } from "./actions";

type Props = {
  question: { id: string; text: string; start: number | null };
  choices: { start: number; text: string }[];
  reserve: { id: string; text: string; sentence: string | null }[];
};

export function ChangeQuestion({ question, choices, reserve }: Props) {
  const [way, setWay] = useState<"" | "wording" | "sentence" | "spare">("");
  const ways = [
    { id: "wording", name: "Write it myself", on: true },
    { id: "sentence", name: "Choose another sentence", on: choices.length > 1 },
    { id: "spare", name: "Use a spare question", on: reserve.length > 0 },
  ] as const;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Change this question">
        {ways.map((item) =>
          item.on ? (
            <button key={item.id} type="button" className="btn btn-quiet btn-small" aria-expanded={way === item.id} onClick={() => setWay(way === item.id ? "" : item.id)}>
              {item.name}
            </button>
          ) : null,
        )}
      </div>

      {way === "wording" ? (
        <ActionForm action={wordingAction.bind(null, question.id)} className="mt-4 space-y-3">
          <TextArea name="text" label="Your question" rows={3} maxLength={300} defaultValue={question.text} />
          {question.start === null ? null : <Tick name="whole">Ask it about the whole work, without this sentence</Tick>}
          <FormMessage />
          <Submit>Save the question</Submit>
        </ActionForm>
      ) : null}

      {way === "sentence" ? (
        <ActionForm action={sentenceAction.bind(null, question.id)} className="mt-4">
          <fieldset>
            <legend className="font-semibold">Ask about this sentence</legend>
            <div className="mt-2 max-h-96 divide-y divide-rule overflow-y-auto border border-rule" tabIndex={0} role="group" aria-label="Sentences from the work">
              {choices.map((choice) => (
                <label key={choice.start} className="flex min-h-11 items-start gap-3 px-3 py-2.5 hover:bg-book-tint">
                  <input type="radio" name="start" value={choice.start} defaultChecked={choice.start === question.start} />
                  <span className="min-w-0 font-serif [overflow-wrap:anywhere]">{choice.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-2 text-[0.9375rem] text-soft">The question is made again for the sentence you choose.</p>
          <FormMessage />
          <Submit className="btn mt-3">Use this sentence</Submit>
        </ActionForm>
      ) : null}

      {way === "spare" ? (
        <ActionForm action={swapAction.bind(null, question.id)} className="mt-4">
          <ul className="divide-y divide-rule border-y border-rule">
            {reserve.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">
                  <p className="font-serif text-soft">{item.sentence ?? "About the whole work"}</p>
                  <p className="mt-1 font-semibold">{item.text}</p>
                </div>
                <Submit name="reserve" value={item.id} className="btn btn-small" aria-label={`Use this question: ${item.text}`}>
                  Use this one
                </Submit>
              </li>
            ))}
          </ul>
          <FormMessage />
        </ActionForm>
      ) : null}
    </div>
  );
}
