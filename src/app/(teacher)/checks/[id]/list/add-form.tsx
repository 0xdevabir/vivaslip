"use client";

import { useActionState, useId, useTransition } from "react";
import { addAction, type ListState } from "./actions";

export function AddForm({ checkId, what }: { checkId: string; what: string }) {
  const [state, dispatch, waiting] = useActionState<ListState, FormData>(addAction.bind(null, checkId), {});
  const [starting, start] = useTransition();
  const id = useId();
  const error = state.fields?.list;
  const busy = waiting || starting;
  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        start(async () => {
          await dispatch(data);
        });
      }}
    >
      <label htmlFor={id} className="font-semibold">
        {what}, one per line
      </label>
      <p id={`${id}-hint`} className="text-[0.9375rem] text-soft">
        Up to 300. You can copy a column from a spreadsheet.
      </p>
      <textarea
        key={state.added === undefined ? "same" : `${state.added} ${state.problems?.length}`}
        id={id}
        name="list"
        rows={8}
        className="input mt-1.5"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
      />
      <div aria-live="polite">
        {error ? (
          <p id={`${id}-error`} className="mt-1.5 font-semibold">
            {error}
          </p>
        ) : null}
        {state.ok ? (
          <div className="notice mt-3">
            <p>{state.ok}</p>
            {state.problems?.length ? (
              <>
                <p className="mt-2 font-semibold">{state.problems.length === 1 ? "1 line was left out:" : `${state.problems.length} lines were left out:`}</p>
                <ul className="mt-1 max-h-60 overflow-y-auto">
                  {state.problems.map((problem) => (
                    <li key={problem.line} className="[overflow-wrap:anywhere]">
                      Line {problem.line}
                      {problem.text ? `, “${problem.text}”` : ""}: {problem.why.charAt(0).toLowerCase() + problem.why.slice(1)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      <button type="submit" className="btn mt-4" disabled={busy}>
        {busy ? "Adding…" : "Add to the list"}
      </button>
    </form>
  );
}
