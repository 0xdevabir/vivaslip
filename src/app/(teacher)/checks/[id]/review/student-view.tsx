"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Stopwatch, clock, type Player, type Saver, type Sound } from "@/lib/review-desk";
import { deskAction, placeOf, type DeskAction } from "@/lib/review-keys";
import type { ReviewPayload, ReviewQuestion } from "@/lib/review-types";

type Props = {
  student: ReviewPayload;
  sounds: Record<string, Sound>;
  again: () => void;
  rubric: string[];
  player: Player;
  saver: Saver;
  shortcuts: boolean;
  first: boolean;
  more: boolean;
  single: boolean;
  onSpeed: (by: 1 | -1) => void;
  onKeys: () => void;
  onDone: (unscored: number) => void;
  onSkip: () => void;
};

export function StudentView(props: Props) {
  const { student, sounds, again, rubric, player, saver, shortcuts, first, more, single } = props;
  const [at, setAt] = useState(0);
  /** Browsers block sound before the first key or click, so only the very first answer waits for one. */
  const [play, setPlay] = useState(!first);
  const [scores, setScores] = useState<Record<string, number | null>>(() => Object.fromEntries(student.questions.map((q) => [q.id, q.score])));
  const [history, setHistory] = useState<{ at: number; id: string; before: number | null }[]>([]);
  const [talk, setTalk] = useState(student.talk);
  const [comment, setComment] = useState(student.comment);
  const [fullText, setFullText] = useState(false);
  const [watch] = useState(() => new Stopwatch(student.activeSeconds));
  const playing = useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  const box = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const question = student.questions[at];
  const sound = question?.answer ? sounds[question.answer.id] : undefined;
  const url = sound?.state === "ready" ? sound.url : null;
  const length = (sound?.state === "ready" ? sound.seconds : null) ?? (question?.answer?.durationMs ?? 0) / 1000;
  const unscored = student.questions.filter((q) => !q.replaced && !scores[q.id]).length;

  useEffect(() => player.open(url, play), [player, url, play, at]);
  useEffect(() => () => player.open(null, false), [player]);
  useEffect(() => {
    if (!first) heading.current?.focus({ preventScroll: true });
  }, [first]);
  useEffect(() => {
    const events = ["keydown", "pointerdown", "pointermove", "wheel"] as const;
    events.forEach((name) => window.addEventListener(name, watch.touch, { passive: true }));
    const timer = setInterval(() => watch.tick(player.snapshot().on, document.visibilityState === "visible"), 1000);
    return () => {
      clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, watch.touch));
    };
  }, [watch, player]);

  function save(done: boolean, change: { talk?: boolean } = {}) {
    saver.put(`review ${student.id}`, `the review of ${student.label}`, `/api/review/${student.id}`, {
      comment: comment.slice(0, 2000),
      talk,
      activeSeconds: Math.min(watch.seconds, 86_400),
      done,
      ...change,
    });
  }
  function sendScore(id: string, index: number, value: number | null) {
    setScores((now) => ({ ...now, [id]: value }));
    saver.put(`score ${id}`, `question ${index + 1} of ${student.label}`, `/api/review/questions/${id}`, { score: value });
  }
  function go(to: number, andPlay: boolean) {
    if (!student.questions[to]) return;
    setAt(to);
    setPlay(andPlay);
  }
  function score(value: number) {
    if (!question || question.replaced) return;
    setHistory([...history, { at, id: question.id, before: scores[question.id] ?? null }]);
    sendScore(question.id, at, value);
    if (student.questions[at + 1] && !student.questions[at + 1]?.replaced) go(at + 1, true);
  }
  function undo() {
    const step = history.at(-1);
    if (!step) return;
    setHistory(history.slice(0, -1));
    sendScore(step.id, step.at, step.before);
    go(step.at, false);
  }
  function toggleTalk() {
    setTalk(!talk);
    save(false, { talk: !talk });
  }
  function finish() {
    save(true);
    props.onDone(unscored);
  }
  function skip() {
    if (more) save(false);
    props.onSkip();
  }

  const act = (action: DeskAction) => {
    switch (action) {
      case "play":
        // Pressed before the recording has loaded: it starts as soon as it is here.
        return url ? player.toggle() : setPlay(true);
      case "back":
        return player.move(-5);
      case "forward":
        return player.move(5);
      case "slower":
        return props.onSpeed(-1);
      case "faster":
        return props.onSpeed(1);
      case "score1":
      case "score2":
      case "score3":
      case "score4":
        return score(Number(action.at(-1)));
      case "previous":
        return go(at - 1, false);
      case "next":
        return go(at + 1, false);
      case "talk":
        return toggleTalk();
      case "comment":
        return box.current?.focus();
      case "save":
        return finish();
      case "skip":
        return skip();
      case "undo":
        return undo();
      case "keys":
        return props.onKeys();
    }
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const inDialog = Boolean(document.querySelector("dialog[open]"));
    const action = deskAction(event, placeOf(event.target), shortcuts);
    if (!action || (inDialog && action !== "keys")) return;
    event.preventDefault();
    act(action);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  if (!question) return <p className="px-5 py-10">This student has no questions.</p>;
  const whole = question.start === null || question.end === null;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start lg:content-stretch lg:grid-cols-[55fr_45fr]">
      <section
        aria-label="The student's text"
        className={`${fullText ? "" : "hidden"} order-2 min-h-0 min-w-0 border-t border-rule bg-sheet lg:order-1 lg:block lg:border-t-0 lg:border-r`}
      >
        {student.text === null ? (
          <p className="p-5 text-soft lg:p-8">{student.deleted ? "The text was deleted on the date the student was told." : "This student has not sent any text."}</p>
        ) : (
          <Work text={student.text} start={question.start} end={question.end} />
        )}
      </section>

      <section aria-label="Marking" className="order-1 min-h-0 min-w-0 px-5 pt-5 pb-64 lg:order-2 lg:overflow-y-auto lg:px-8 lg:pt-7 lg:pb-8">
        {student.notes.length ? <p className="mb-3 text-[0.9375rem] text-soft">{student.notes.join(", ")}</p> : null}
        <p className="text-[0.9375rem] text-soft">
          {question.replaced ? "Replaced by another question" : `Question ${at + 1}`}
          {whole && !student.deleted ? ", about the whole work" : ""}
        </p>
        {!whole && student.text !== null ? (
          <blockquote className="mt-1 font-serif leading-8 [overflow-wrap:anywhere] lg:hidden">
            <mark className="marked box-decoration-clone">{student.text.slice(question.start!, question.end!)}</mark>
          </blockquote>
        ) : null}
        <h2 ref={heading} tabIndex={-1} className="mt-2 text-question font-semibold outline-none [overflow-wrap:anywhere]">
          {question.text || "The wording is deleted."}
        </h2>
        {question.notes.length ? (
          <ul className="mt-2 text-[0.9375rem] text-soft">
            {question.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}
        {question.answer?.kind === "typed" ? (
          <div className="ruled writing mt-4 border border-rule bg-sheet px-4" tabIndex={0} role="group" aria-label="Typed answer">
            {question.answer.typedText ?? "The answer was deleted on the date the student was told."}
          </div>
        ) : null}
        <AnswerState question={question} sound={sound} inPerson={student.inPerson} again={again} />
        {playing.blocked ? <p className="mt-3">Your browser is waiting for you. Press the play button.</p> : null}

        <div className="lg:mt-5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-10 max-lg:border-t max-lg:border-rule max-lg:bg-sheet max-lg:px-5 max-lg:pt-2 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {question.answer?.kind === "audio" ? (
            <div className="flex items-center gap-3">
              <button type="button" className="btn w-24 shrink-0" disabled={!url} onClick={() => player.toggle()}>
                {playing.on ? "Pause" : "Play"}
              </button>
              <input
                type="range"
                aria-label="Place in the recording"
                aria-valuetext={`${clock(playing.seconds)} of ${clock(length)}`}
                className="h-11 min-w-0 flex-1 accent-book"
                min={0}
                max={Math.max(length, playing.seconds, 0.1)}
                step={0.1}
                value={playing.seconds}
                disabled={!url}
                onChange={(event) => player.seek(Number(event.target.value))}
              />
              <span className="tnum shrink-0 text-[0.9375rem]">
                {clock(playing.seconds)} / {clock(length)}
              </span>
            </div>
          ) : null}
          {question.replaced ? null : (
            <div role="group" aria-label={`Score for question ${at + 1}`} className="mt-2 grid grid-cols-2 gap-2 lg:mt-4">
              {rubric.map((name, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={scores[question.id] === i + 1}
                  onClick={() => score(i + 1)}
                  className="flex min-h-12 items-center gap-2.5 border border-soft bg-sheet px-3 py-1 text-left text-[0.9375rem] leading-tight hover:bg-book-tint aria-pressed:border-book aria-pressed:bg-book aria-pressed:text-sheet"
                >
                  <span className="tnum text-xl font-semibold">{i + 1}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <ol className="mt-6 divide-y divide-rule border-y border-rule" aria-label="All questions of this student">
          {student.questions.map((q, i) => (
            <li key={q.id}>
              <button
                type="button"
                aria-current={i === at ? "true" : undefined}
                onClick={() => go(i, false)}
                className="flex min-h-11 w-full items-baseline gap-3 px-2 py-2 text-left hover:bg-book-tint aria-[current]:bg-book-tint"
              >
                <span className="min-w-0 flex-1 truncate">
                  {q.replaced ? "Replaced: " : `${i + 1}. `}
                  {q.text}
                </span>
                {q.replaced ? null : <span className="tnum shrink-0 text-[0.9375rem]">{scores[q.id] ? `Score ${scores[q.id]}` : "No score"}</span>}
              </button>
            </li>
          ))}
        </ol>
        {history.length ? (
          <button type="button" className="btn-text" onClick={undo}>
            Undo the last score
          </button>
        ) : null}

        <label className="mt-3 flex min-h-11 items-center gap-3">
          <input type="checkbox" className="mt-0!" checked={talk} onChange={toggleTalk} />
          Talk in person with this student
        </label>
        <label className="mt-2 block" htmlFor="comment">
          Comment, for the student if you share feedback
        </label>
        <textarea
          id="comment"
          ref={box}
          className="input mt-1"
          rows={2}
          maxLength={2000}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          onBlur={() => save(false)}
          onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
        />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className="btn" onClick={finish}>
            {more ? "Save and open the next student" : "Save"}
          </button>
          {single ? null : (
            <button type="button" className="btn btn-quiet" onClick={skip}>
              Skip for now
            </button>
          )}
          {unscored ? (
            <p className="text-[0.9375rem] text-soft">
              {unscored} {unscored === 1 ? "question has" : "questions have"} no score
            </p>
          ) : null}
        </div>
        <button type="button" className="btn btn-quiet mt-6 lg:hidden" aria-expanded={fullText} onClick={() => setFullText(!fullText)}>
          {fullText ? "Hide the full text" : "Show the full text"}
        </button>
      </section>
    </div>
  );
}

function AnswerState({ question, sound, inPerson, again }: { question: ReviewQuestion; sound: Sound | undefined; inPerson: boolean; again: () => void }) {
  if (!question.answer) return inPerson && !question.replaced && question.text ? <p className="mt-3">Ask this question in person, then score the answer.</p> : null;
  if (question.answer.kind === "typed" || question.answer.state !== "ready") return null;
  if (!sound || sound.state === "loading") return <p className="mt-3 text-soft">Loading the recording…</p>;
  if (sound.state === "unplayable")
    return <p className="mt-3">This browser can&apos;t play this recording. Open VivaSlip in a current version of Chrome, Edge, Firefox or Safari.</p>;
  if (sound.state === "failed")
    return (
      <p className="mt-3">
        The recording could not be loaded.{" "}
        <button type="button" className="btn-text" onClick={again}>
          Try again
        </button>
      </p>
    );
  return null;
}

/** The whole text on ruled lines, with the active passage marked and about a third of the way down. */
function Work({ text, start, end }: { text: string; start: number | null; end: number | null }) {
  const sheet = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = sheet.current;
    if (!box) return;
    const top = mark.current ? mark.current.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop : 0;
    // A whole number of lines, as in the sample text on the first page, so that no line is cut in half at the top.
    const line = parseFloat(getComputedStyle(box).lineHeight);
    box.scrollTop = Math.floor(Math.max(0, Math.min(top - box.clientHeight / 3, box.scrollHeight - box.clientHeight)) / line) * line;
  }, [start, end]);
  return (
    <div ref={sheet} tabIndex={0} role="group" aria-label="Full text" className="ruled writing relative px-5 py-8 [overflow-anchor:none] lg:h-full lg:overflow-y-auto lg:px-10">
      {start === null || end === null ? (
        text
      ) : (
        <>
          {text.slice(0, start)}
          <mark key={start} ref={mark} className="marked marked-sweep box-decoration-clone">
            {text.slice(start, end)}
          </mark>
          {text.slice(end)}
        </>
      )}
    </div>
  );
}
