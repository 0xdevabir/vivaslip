"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { countWords, generate, prepareText } from "@/lib/questions";
import { SAMPLE_TEXT } from "@/lib/questions/sample";

const MAX = 60_000;

/** The real generator, running in the visitor's browser. Nothing is sent. */
export function QuestionMaker() {
  const [source, setSource] = useState(SAMPLE_TEXT);
  const [draft, setDraft] = useState<string | null>(null);
  const [seed, setSeed] = useState(1);
  const [active, setActive] = useState(0);
  const [problem, setProblem] = useState("");
  const paper = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const text = useMemo(() => prepareText(source), [source]);
  const list = useMemo(() => generate(text, { count: 3, seed }).main, [text, seed]);
  const shown = list[active] ?? list[0]!;
  const start = shown.start ?? 0;
  const end = shown.end ?? 0;

  // Bring the marked sentence into view inside the sheet, without moving the page.
  useEffect(() => {
    const box = paper.current;
    if (!box) return;
    if (!mark.current) box.scrollTop = 0;
    else {
      const top = box.scrollTop + mark.current.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
      // Always a whole number of lines, so that no line is cut in half at the top. The box has
      // scroll anchoring off, because Firefox moves it a few pixels when the web font arrives.
      const line = parseFloat(getComputedStyle(mark.current).lineHeight);
      box.scrollTop = Math.floor(Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight)) / line) * line;
    }
  }, [start, text, draft]);
  useEffect(() => {
    if (draft !== null) field.current?.focus();
  }, [draft === null]); // eslint-disable-line react-hooks/exhaustive-deps

  function make() {
    const words = countWords(prepareText(draft ?? ""));
    if (words < 25) return setProblem(words ? `This is ${words} ${words === 1 ? "word" : "words"}. Paste at least a paragraph.` : "Paste a paragraph first.");
    setSource(draft ?? "");
    setActive(0);
    setDraft(null);
    setProblem("");
  }

  return (
    <section aria-labelledby="try" className="sheet grid text-ink lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col border-b border-rule lg:border-b-0 lg:border-r">
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 px-5 py-2 sm:px-7">
          <h2 id="try" className="text-lg">
            {draft !== null ? "Your text" : source === SAMPLE_TEXT ? "A sample essay" : "Your text"}
          </h2>
          {draft === null ? (
            <button type="button" className="btn-text" onClick={() => setDraft("")}>
              Use your own text
            </button>
          ) : (
            <button
              type="button"
              className="btn-text"
              onClick={() => {
                setDraft(null);
                setProblem("");
              }}
            >
              Go back
            </button>
          )}
        </div>
        {draft === null ? (
          <div ref={paper} tabIndex={0} role="region" aria-label="The text" className="h-72 overflow-y-auto [overflow-anchor:none] border-t border-rule sm:h-96 lg:h-[27rem]">
            <div className="ruled writing px-5 pb-8 sm:px-7">
              {text.slice(0, start)}
              {end ? (
                <mark key={`${seed}-${start}`} ref={mark} className="marked marked-sweep box-decoration-clone">
                  {text.slice(start, end)}
                </mark>
              ) : null}
              {text.slice(end)}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col border-t border-rule">
            <textarea
              ref={field}
              aria-label="Your text"
              aria-describedby="maker-note"
              className="ruled block h-72 w-full shrink-0 resize-none lg:flex-1 px-5 sm:px-7"
              placeholder="Paste a paragraph or a whole essay."
              maxLength={MAX}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-rule px-5 py-3 sm:px-7">
              <button type="button" className="btn" onClick={make}>
                Make questions
              </button>
              <p role="alert" className="font-semibold empty:hidden">
                {problem}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="flex min-h-16 items-center px-5 py-2 text-lg font-semibold sm:px-7">Three questions this student could get</p>
        {draft === null ? null : <p className="border-t border-rule px-5 py-5 sm:px-7">They appear here when you press “Make questions”.</p>}
        <ol className="border-t border-rule" hidden={draft !== null}>
          {list.map((question, i) => (
            <li key={`${seed}-${i}-${question.templateId}`} className="border-b border-rule">
              <button
                type="button"
                aria-pressed={i === active}
                onClick={() => setActive(i)}
                className="group flex w-full gap-4 px-5 py-4 text-left hover:bg-book-tint aria-pressed:bg-book-tint sm:px-7"
              >
                <span className="tnum text-xl font-bold text-book">{i + 1}</span>
                <span className="text-lg leading-snug group-aria-pressed:font-semibold">{question.text}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-auto px-5 py-4 sm:px-7">
          <button
            type="button"
            className="btn-text"
            hidden={draft !== null}
            onClick={() => {
              setSeed(seed + 1);
              setActive(0);
            }}
          >
            See another student&apos;s questions
          </button>
          <p id="maker-note" className="mt-1 text-[0.9375rem] text-soft">
            Made in your browser by written rules, with no AI. The text is not sent or saved.
          </p>
        </div>
      </div>
    </section>
  );
}
