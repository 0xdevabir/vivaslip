"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { QuestionCard } from "@/components/question-preview";
import {
  DEFAULT_TEMPLATES,
  TYPE_NAMES,
  TYPE_ORDER,
  countWords,
  generate,
  prepareText,
  templateProblems,
  type QuestionType,
  type Template,
} from "@/lib/questions";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { saveTemplatesAction } from "../../actions";

export function TemplateEditor({
  checkId,
  initial,
  count,
  prompt,
  previewed,
}: {
  checkId: string;
  initial: Template[];
  count: number;
  prompt: string;
  previewed: boolean;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState(initial);
  const [sample, setSample] = useState(SAMPLE_TEXT);
  const [seed, setSeed] = useState(0);
  const [serverProblems, setServerProblems] = useState<Record<string, string>>({});
  const [saving, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const local = useMemo(() => templateProblems(templates), [templates]);
  const problems = { ...serverProblems, ...local };
  const usable = Object.keys(local).length === 0;

  const slowTemplates = useDeferredValue(templates);
  const slowSample = useDeferredValue(sample);
  const preview = useMemo(() => {
    if (Object.keys(templateProblems(slowTemplates)).length) return null;
    const text = prepareText(slowSample.slice(0, 60_000));
    return { text, ...generate(text, { count, seed, prompt, templates: slowTemplates }) };
  }, [slowTemplates, slowSample, count, seed, prompt]);

  const change = (id: string, part: Partial<Template>) => {
    setServerProblems({});
    setTemplates((list) => list.map((item) => (item.id === id ? { ...item, ...part } : item)));
  };
  const add = (type: QuestionType) => {
    const id = `X${crypto.randomUUID().slice(0, 8)}`;
    setTemplates((list) => {
      const last = list.findLastIndex((item) => item.type === type);
      const next = [...list];
      next.splice(last + 1 || list.length, 0, { id, type, text: "", on: true });
      return next;
    });
  };

  const save = () =>
    start(async () => {
      setFailed(false);
      try {
        const result = await saveTemplatesAction(checkId, templates, preview !== null);
        setServerProblems(result);
        if (!Object.keys(result).length) router.push(`/checks/${checkId}`);
      } catch {
        setFailed(true);
      }
    });

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-labelledby="preview-title" className="sheet lg:sticky lg:top-6 lg:order-2">
        <div className="border-b border-rule p-5 sm:p-6">
          <h2 id="preview-title" className="text-xl">
            Preview
          </h2>
          <label className="mt-3 block font-semibold" htmlFor="sample">
            Sample text
          </label>
          <p id="sample-hint" className="text-[0.9375rem] text-soft">
            Paste any student text. It stays in your browser and is not saved. {countWords(sample)} words.
          </p>
          <textarea
            id="sample"
            aria-describedby="sample-hint"
            className="input ruled mt-2 h-40 resize-y px-4 text-[0.9375rem]"
            value={sample}
            maxLength={60000}
            onChange={(event) => setSample(event.target.value)}
          />
        </div>
        <div className="p-5 sm:p-6" aria-live="polite">
          {preview ? (
            <>
              <ol className="space-y-7">
                {preview.main.map((question, index) => (
                  <li key={index}>
                    <QuestionCard text={preview.text} question={question} />
                  </li>
                ))}
              </ol>
              <details className="mt-6 border-t border-rule pt-4">
                <summary className="min-h-11 py-2 font-semibold">Spare questions you could swap in</summary>
                <ol className="mt-3 space-y-7">
                  {preview.reserve.map((question, index) => (
                    <li key={index}>
                      <QuestionCard text={preview.text} question={question} />
                    </li>
                  ))}
                </ol>
              </details>
              <button type="button" className="btn-text mt-4" onClick={() => setSeed((n) => n + 1)}>
                Show what another student would get
              </button>
            </>
          ) : (
            <p>Fix the marked questions to see a preview.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="set-title" className="lg:order-1">
        <h2 id="set-title" className="text-xl">
          The questions
        </h2>
        <p className="mt-2">
          VivaSlip picks sentences by written rules, looks at what each one does, and asks a question of that kind. No AI
          is used. <code className="font-semibold">{"{term}"}</code> becomes the thing being defined, and{" "}
          <code className="font-semibold">{"{keys}"}</code> becomes two important words from the sentence.
        </p>
        {TYPE_ORDER.map((type) => {
          const list = templates.filter((item) => item.type === type);
          return (
            <details key={type} className="border-b border-rule" open={list.some((item) => problems[item.id]) || undefined}>
              <summary className="flex min-h-12 items-center justify-between gap-4 py-2">
                <span className="font-semibold">{TYPE_NAMES[type]}</span>
                <span className="text-[0.9375rem] text-soft underline-offset-4 hover:underline">
                  {list.filter((item) => item.on).length} of {list.length} on
                </span>
              </summary>
              <div className="space-y-4 pb-5 pt-1">
                {list.map((item, index) => {
                  const original = DEFAULT_TEMPLATES.find((other) => other.id === item.id);
                  return (
                    <div key={item.id} className="sheet p-3">
                      <textarea
                        className="input border-transparent! bg-transparent! p-1!"
                        rows={2}
                        maxLength={300}
                        aria-label={`${TYPE_NAMES[type]}, question ${index + 1}`}
                        aria-invalid={problems[item.id] ? true : undefined}
                        value={item.text}
                        onChange={(event) => change(item.id, { text: event.target.value })}
                      />
                      {problems[item.id] ? <p className="px-1 pb-1 font-semibold">{problems[item.id]}</p> : null}
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <label className="flex min-h-11 items-center gap-2.5">
                          <input type="checkbox" checked={item.on} onChange={(event) => change(item.id, { on: event.target.checked })} />
                          Use this question
                        </label>
                        {original ? (
                          original.text !== item.text ? (
                            <button type="button" className="btn-text" onClick={() => change(item.id, { text: original.text })}>
                              Back to the original
                            </button>
                          ) : null
                        ) : (
                          <button
                            type="button"
                            className="btn-text"
                            onClick={() => setTemplates((all) => all.filter((other) => other.id !== item.id))}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <button type="button" className="btn-text" onClick={() => add(type)}>
                  Add a question
                </button>
              </div>
            </details>
          );
        })}
        <div className="mt-6 space-y-4" aria-live="polite">
          {problems.all ? <p className="notice font-semibold">{problems.all}</p> : null}
          {failed ? <p className="notice font-semibold">The server did not answer. Your changes are still here. Try again.</p> : null}
          <button type="button" className="btn" disabled={saving || !usable || !preview} onClick={save}>
            {saving ? "Saving…" : previewed ? "Save the questions" : "Use these questions"}
          </button>
          <p className="text-[0.9375rem] text-soft">You can change them until the check is open. After that they stay the same for everyone.</p>
        </div>
      </section>
    </div>
  );
}
