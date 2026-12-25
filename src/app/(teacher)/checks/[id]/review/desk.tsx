"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { minutesAndSeconds } from "@/lib/marking";
import { Cache, Player, SPEEDS, Saver, sendPut } from "@/lib/review-desk";
import { KEY_HELP } from "@/lib/review-keys";
import { StudentView } from "./student-view";

type Props = {
  check: { id: string; title: string; demo: boolean };
  start: { id: string; label: string }[];
  /** One student, opened from the list, and not the queue. */
  single: boolean;
  finished: number;
  marked: number;
  rubric: string[];
  rate: number;
  shortcuts: boolean;
  usual: number | null;
};

export function Desk({ check, start, single, finished, marked, rubric, rate: savedRate, shortcuts, usual }: Props) {
  const [saver] = useState(() => new Saver(sendPut));
  const [cache] = useState(() => new Cache(() => saver.settled()));
  const [player] = useState(() => new Player());
  const saves = useSyncExternalStore(saver.subscribe, saver.snapshot, saver.snapshot);
  const loaded = useSyncExternalStore(cache.subscribe, cache.snapshot, cache.snapshot);

  const [queue, setQueue] = useState(start);
  const [turn, setTurn] = useState(0);
  const [rate, setRate] = useState(savedRate);
  const [last, setLast] = useState<{ id: string; label: string; unscored: number } | null>(null);
  const [said, setSaid] = useState("");
  const keys = useRef<HTMLDialogElement>(null);

  const current = queue[0];
  const currentId = current?.id;
  const nextId = queue[1]?.id;
  useEffect(() => {
    void cache.want([currentId, nextId].filter((id) => id !== undefined));
    return () => void cache.want([]);
  }, [cache, currentId, nextId]);
  useEffect(() => player.speed(rate), [player, rate]);
  useEffect(() => player.pause, [player]);

  const unsaved = saves.busy || saves.failed.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function changeSpeed(by: 1 | -1) {
    const next = SPEEDS[SPEEDS.indexOf(rate as (typeof SPEEDS)[number]) + by];
    if (!next) return;
    setRate(next);
    saver.put("speed", "the playback speed", "/api/review/speed", { rate: next });
  }
  function toggleKeys() {
    if (keys.current?.open) keys.current.close();
    else keys.current?.showModal();
  }
  function done(unscored: number) {
    if (!current) return;
    setLast({ ...current, unscored });
    setSaid("");
    setQueue(queue.slice(1));
    setTurn(turn + 1);
  }
  function skip() {
    if (!current) return;
    if (queue.length === 1) return setSaid("No other student is waiting. Save this one, or go back to the check.");
    cache.forget(current.id);
    setLast(null);
    setSaid(`${current.label} is skipped for now and comes back at the end.`);
    setQueue([...queue.slice(1), current]);
    setTurn(turn + 1);
  }

  const entry = currentId ? loaded[currentId] : undefined;
  const doneCount = marked + start.length - queue.length;
  const back = `/checks/${check.id}`;

  return (
    <main id="main" className="flex w-full flex-1 flex-col lg:h-[calc(100dvh-3.75rem)] lg:flex-none lg:overflow-hidden">
      <div className="border-b border-rule bg-book-tint px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <div className="min-w-0 flex-1 basis-56">
            <p className="flex flex-wrap items-center gap-x-1.5 text-[0.9375rem]">
              <Link href={back} className="inline-flex min-h-8 items-center [overflow-wrap:anywhere] pointer-coarse:min-h-11">
                {check.demo ? "Demo: " : ""}
                {check.title}
              </Link>
              {check.demo ? <span className="text-soft">The recordings are tones, not voices.</span> : null}
            </p>
            <h1 className="text-2xl [overflow-wrap:anywhere]" id="student">
              {current ? current.label : "Review desk"}
            </h1>
          </div>
          {current ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              {single ? null : (
                <p className="tnum" title="Marked students, out of all who finished">
                  {doneCount + 1} of {finished}
                </p>
              )}
              <div role="group" aria-label="Playback speed" className="flex items-center gap-1">
                <button type="button" className="btn btn-quiet btn-small w-11 px-0!" aria-label="Slower" disabled={rate <= 1} onClick={() => changeSpeed(-1)}>
                  −
                </button>
                <output className="tnum w-28 text-center">
                  Speed {rate}x
                </output>
                <button type="button" className="btn btn-quiet btn-small w-11 px-0!" aria-label="Faster" disabled={rate >= 2} onClick={() => changeSpeed(1)}>
                  +
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div role="status" className="empty:hidden">
        {said || (last && !saves.failed.length) ? (
          <p className="border-b border-rule bg-sheet px-5 py-2 text-[0.9375rem]">
            {said ||
              (last && (
                <>
                  {saves.busy ? `Saving ${last.label}…` : `${last.label} is saved.`}
                  {last.unscored ? ` ${last.unscored} ${last.unscored === 1 ? "question has" : "questions have"} no score.` : ""}{" "}
                  <a href={`${back}/review?student=${last.id}`}>Open again</a>
                </>
              ))}
          </p>
        ) : null}
      </div>
      {saves.failed.length ? (
        <div role="alert" className="notice flex flex-wrap items-center justify-between gap-3 px-5!">
          <p>
            <strong>Not saved yet:</strong> {saves.failed.map((f) => f.what).join(", ")}. {saves.failed[0]?.why} Your marks are kept on this page.
          </p>
          <button type="button" className="btn btn-small" onClick={saver.retry}>
            Try again
          </button>
        </div>
      ) : null}

      {!current ? (
        <div className="mx-auto w-full max-w-2xl px-5 py-10">
          <div className="sheet p-6 sm:p-8">
            <h2 className="text-xl">{single ? "Saved" : start.length ? "You have marked everyone who is ready" : "Nobody is waiting to be marked"}</h2>
            <p className="mt-3">
              {single
                ? "The marks are with the check."
                : "Students appear here when they finish. A recording that is still on its way can take up to a day."}
            </p>
            {usual ? <p className="mt-3">Your usual time is {minutesAndSeconds(usual)} a student. Half took less, half took more.</p> : null}
            <Link href={back} className="btn mt-6">
              Back to the check
            </Link>
          </div>
        </div>
      ) : !entry ? (
        <p className="px-5 py-10" role="status">
          Opening {current.label}…
        </p>
      ) : !entry.student ? (
        <div className="px-5 py-10" role="alert">
          <p>{entry.error}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => void cache.load(current.id)}>
              Try again
            </button>
            <button type="button" className="btn btn-quiet" onClick={skip}>
              Skip for now
            </button>
          </div>
        </div>
      ) : (
        <StudentView
          key={`${turn} ${current.id}`}
          student={entry.student}
          sounds={entry.sounds}
          again={() => void cache.load(current.id)}
          rubric={rubric}
          player={player}
          saver={saver}
          shortcuts={shortcuts}
          first={turn === 0}
          more={queue.length > 1}
          single={single}
          onSpeed={changeSpeed}
          onKeys={toggleKeys}
          onDone={done}
          onSkip={skip}
        />
      )}

      {current ? (
        <footer className="hidden items-center gap-x-6 border-t border-rule bg-sheet px-5 py-2 text-[0.9375rem] text-soft lg:flex">
          {shortcuts ? (
            <>
              <span><kbd>Space</kbd> play or pause</span>
              <span><kbd>1</kbd> to <kbd>4</kbd> score</span>
              <span><kbd>Enter</kbd> save and next</span>
              <span><kbd>S</kbd> skip</span>
              <button type="button" className="btn-text min-h-8!" onClick={toggleKeys}>
                All keys
              </button>
            </>
          ) : (
            <span>
              Single keys are off. You can switch them on in <Link href="/settings">Settings</Link>.
            </span>
          )}
          {usual ? <span className="ml-auto">Your usual time is {minutesAndSeconds(usual)} a student</span> : null}
        </footer>
      ) : null}

      <dialog ref={keys} aria-labelledby="keys-title" className="sheet m-auto w-[min(32rem,calc(100vw-2rem))] p-6 backdrop:bg-ink/50">
        <h2 id="keys-title" className="text-xl">
          Keys
        </h2>
        <dl className="mt-4 divide-y divide-rule">
          {KEY_HELP.map(([key, what]) => (
            <div key={key} className="flex gap-4 py-1.5">
              <dt className="w-32 shrink-0 font-semibold">{key}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <form method="dialog" className="mt-5">
          <button className="btn">Close</button>
        </form>
      </dialog>
    </main>
  );
}
