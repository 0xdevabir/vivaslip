"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LevelMeter } from "@/components/level-meter";
import { Passage } from "@/components/passage";
import { useStartOfScreen } from "@/components/start-of-screen";
import { Timer } from "@/components/timer";
import { START, reduce } from "@/lib/recorder/machine";
import type { ShownQuestion } from "@/lib/answers";
import { askForMicrophone, isLive, keepAwake, record, whyNot, type Take } from "@/lib/recorder/mic";
import { PROBLEMS, STILL_WAITING, problemFrom } from "@/lib/recorder/problems";
import { add } from "@/lib/recorder/outbox";
import { call, callUntilAnswered, sha256 } from "@/lib/recorder/send";
import { phaseOf } from "@/lib/timing";
import { AskForAnotherWay } from "./parts";
import { useOutbox } from "./uploads";
import { AllDone, Between, useLeaveWarning, useQuestions, type SessionProps } from "./questions";

const TEST_MS = 10_000;
const PRACTICE = {
  thinkMs: 10_000,
  answerMs: 20_000,
  shown: {
    before: "",
    passage: "Penguins are birds that cannot fly, but they are among the fastest swimmers of all birds.",
    after: "",
    text: "Explain this in your own words. How could one lead to the other?",
  },
};

/** A moment on the clock that the timer reads. */
const later = (ms: number) => performance.now() + ms;

type Step = "test" | "practice" | "questions";

export function Session({ participantId, items, thinkMs, answerMs }: SessionProps) {
  const outbox = useOutbox(participantId);
  const session = useQuestions(items, outbox.results);
  // Someone who has already seen a question doesn't need the test again.
  const [started] = useState(() => items.some((item) => item.status !== "pending"));
  const [state, send] = useReducer(reduce, START);
  const [step, setStep] = useState<Step>(started ? "questions" : "test");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [slow, setSlow] = useState(false);
  const [heard, setHeard] = useState(false);
  const [silent, setSilent] = useState(false);
  const [playback, setPlayback] = useState<string | null>(null);
  const [endsAt, setEndsAt] = useState(0);
  const recorder = useRef<ReturnType<typeof record> | null>(null);
  const live = useRef<MediaStream | null>(null);
  const [loading, setLoading] = useState(false);

  // Leaving the page turns the microphone off.
  useEffect(() => () => live.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => () => void (playback && URL.revokeObjectURL(playback)), [playback]);
  // Before the focus below, so that the question can still be brought into view on a small screen.
  useStartOfScreen(
    state.at === "problem" || state.at === "idle" || state.at === "asking"
      ? state.at.replace("asking", "idle")
      : step === "questions"
        ? `${session.question ? "question" : "next"} ${session.next?.id}`
        : `${step} ${step === "practice" && (state.at === "thinking" || state.at === "recording" || state.at === "stopping")}`,
  );
  useEffect(() => {
    if (state.at === "thinking") document.querySelector<HTMLElement>("[data-question]")?.focus();
  }, [state.at]);

  const inQuestion = session.question !== null;
  useLeaveWarning(inQuestion);
  useEffect(() => {
    if (!inQuestion) return;
    const lock = keepAwake();
    return () => void lock.then((release) => release());
  }, [inQuestion]);

  const connect = async () => {
    const problem = whyNot();
    if (problem) return send({ type: "problem", kind: problem });
    send({ type: "ask" });
    const timer = setTimeout(() => setSlow(true), 15_000);
    try {
      const next = isLive(live.current) ? live.current : await askForMicrophone();
      live.current = next;
      setStream(next);
      setHeard(false);
      setSilent(false);
      send({ type: "granted" });
      // After a microphone problem or a reload, go straight back: the time is running.
      if (session.next && session.isOpen) await openQuestion(session.next.id);
    } catch (error) {
      send({ type: "problem", kind: problemFrom(error) });
    } finally {
      clearTimeout(timer);
      setSlow(false);
    }
  };

  const taken = useCallback((take: Take) => {
    recorder.current = null;
    send({ type: "taken", bytes: take.blob.size, practice: true });
    if (!isLive(live.current)) send({ type: "problem", kind: "busy" });
    else setPlayback(take.blob.size ? URL.createObjectURL(take.blob) : null);
  }, []);

  /** A real answer: fix it on the server as soon as it ends. */
  const answered = async (question: ShownQuestion, take: Take) => {
    recorder.current = null;
    send({ type: "taken", bytes: take.blob.size });
    const { id } = question;
    const { blob, mime, durationMs, reason } = take;
    const reply = blob.size
      ? await add(participantId, blob, { kind: "audio", sha256: await sha256(blob), bytes: blob.size, mime, durationMs, reason }, id)
      : await callUntilAnswered<{ missed: boolean }>("POST", `/api/student/questions/${id}/commit`, { kind: "nothing" }, () => {});
    if (!reply.ok) {
      send({ type: "missed" });
      return session.ended(id, "missed", reply.error);
    }
    if (reply.missed) {
      send({ type: "missed" });
      return session.ended(id, "missed", "Nothing was recorded for this question. Your teacher can give you another one.");
    }
    send({ type: "committed" });
    session.ended(
      id,
      "committed",
      reason === "mic_lost" ? "The microphone stopped. What you said until then has been kept." : null,
    );
  };

  const openQuestion = async (id: string) => {
    if (!isLive(live.current)) return send({ type: "problem", kind: "busy" });
    setLoading(true);
    const question = await session.show(id);
    setLoading(false);
    if (!question) return;
    send({ type: "shown" });
    const phase = phaseOf(question);
    if (phase.at === "think") setEndsAt(later(phase.leftMs));
    else if (phase.at === "answer") answer(question, phase.leftMs);
    else await answered(question, { blob: new Blob(), mime: "audio/webm", durationMs: 0, reason: "time_up" });
  };

  const answer = (question: ShownQuestion, limitMs: number) => {
    // The server only needs this to know the time is running. Without it, it counts from the end of thinking time.
    if (begin(limitMs, (take) => void answered(question, take)) && question.startedAt === null)
      call("POST", `/api/student/questions/${question.id}/record-start`).catch(() => {});
  };

  const begin = (limitMs: number, done: (take: Take) => void = taken): boolean => {
    if (recorder.current) return false;
    if (!isLive(live.current)) {
      send({ type: "problem", kind: "busy" });
      return false;
    }
    setPlayback(null);
    try {
      recorder.current = record(live.current, done);
    } catch (error) {
      send({ type: "problem", kind: problemFrom(error) });
      return false;
    }
    setEndsAt(later(limitMs));
    send({ type: "begin" });
    return true;
  };

  const finish = (reason: "finished" | "time_up") => {
    send({ type: "stop", reason });
    recorder.current?.stop(reason);
  };

  const busy = state.at === "recording" || state.at === "stopping";

  if (state.at === "problem") {
    return (
      <section className="sheet px-5 py-6 sm:px-8 sm:py-8" role="alert">
        <h2 className="text-2xl">The microphone isn&apos;t working yet</h2>
        <p className="mt-4">{PROBLEMS[state.kind]}</p>
        {session.isOpen ? <p className="mt-3 font-semibold">Your question is still open and its time is running.</p> : null}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" className="btn" onClick={() => void connect()}>
            Try again
          </button>
          <AskForAnotherWay>I can&apos;t record</AskForAnotherWay>
        </div>
      </section>
    );
  }

  if (!session.next) return <AllDone />;

  // After a reload: the answer to the open question is on this device and on its way.
  const { next } = session;
  if (!inQuestion && outbox.waiting.some((item) => item.questionId === next.id)) {
    return (
      <section className="sheet px-5 py-6 sm:px-8 sm:py-8" role="status">
        <h2 className="text-2xl">Your last answer is being sent</h2>
        <p className="mt-3">
          {outbox.offline ? "You're offline. Your answer is stored on this device, and we keep trying to send it." : "It was stored on this device. This takes a moment."}
        </p>
      </section>
    );
  }

  if (state.at === "idle" || state.at === "asking") {
    return (
      <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
        <h2 className="text-2xl">{!started ? "Your questions are ready" : session.isOpen ? "Your question is still open" : "Go on with your questions"}</h2>
        <p className="mt-4">
          {!started
            ? "Start with your microphone. Find a quiet place. First you hear yourself back, then you try one practice question. Nothing from the test or the practice is sent, and no time runs until you choose to see a real question."
            : session.isOpen
              ? "Its time kept running while you were away. Turn your microphone on to go back to it."
              : `Next is question ${session.number} of ${session.items.length}. Turn your microphone on first. No time runs until you choose to see the question.`}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" className="btn" disabled={state.at === "asking" || !outbox.loaded} onClick={() => void connect()}>
            {state.at === "asking" ? "Waiting for your permission…" : started ? "Turn on my microphone" : "Test my microphone"}
          </button>
          <AskForAnotherWay>I can&apos;t record</AskForAnotherWay>
        </div>
        <div aria-live="polite">{slow ? <p className="notice mt-5">{STILL_WAITING}</p> : null}</div>
      </section>
    );
  }

  if (step === "test") {
    return (
      <section className="sheet">
        {busy ? <Timer key={endsAt} endsAt={endsAt} totalMs={TEST_MS} label="Recording the test" recording onEnd={() => finish("time_up")} /> : null}
        <div className="px-5 py-6 sm:px-8 sm:py-8">
          <h2 className="text-2xl">Say a few words</h2>
          <p className="mt-3">Record up to 10 seconds, for example what you had for breakfast. The bars move when we hear you.</p>
          {stream ? (
            <div className="mt-5">
              <LevelMeter
                stream={stream}
                onSound={() => {
                  setHeard(true);
                  setSilent(false);
                }}
              />
            </div>
          ) : null}
          <div aria-live="polite">
            {silent && !heard ? <p className="notice mt-5 font-semibold">{PROBLEMS.silent}</p> : null}
            {playback && heard ? <p className="mt-5">Listen to it. Can you understand yourself?</p> : null}
          </div>
          {playback ? <audio className="mt-3 w-full max-w-sm" controls src={playback} aria-label="Your test recording" /> : null}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {busy ? (
              <button type="button" className="btn" onClick={() => { finish("finished"); setSilent(!heard); }}>
                Stop
              </button>
            ) : playback && heard ? (
              <>
                <button type="button" className="btn" onClick={() => { setPlayback(null); setStep("practice"); }}>
                  Yes, go on
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => begin(TEST_MS)}>
                  Record again
                </button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => begin(TEST_MS)}>
                {playback ? "Try again" : "Record a test"}
              </button>
            )}
            {busy ? null : <AskForAnotherWay>I can&apos;t record</AskForAnotherWay>}
          </div>
        </div>
      </section>
    );
  }

  if (step === "practice") {
    if (state.at === "thinking" || busy) {
      return (
        <section className="sheet">
          {state.at === "thinking" ? (
            <Timer key="think" endsAt={endsAt} totalMs={PRACTICE.thinkMs} label="Time to think" onEnd={() => begin(PRACTICE.answerMs)} />
          ) : (
            <Timer key="speak" endsAt={endsAt} totalMs={PRACTICE.answerMs} label="Recording" recording onEnd={() => finish("time_up")} />
          )}
          <div className="px-5 pb-7 pt-5 sm:px-8 sm:pb-9">
            <Passage shown={PRACTICE.shown} source="Practice sentence" />
            <div className="mt-7">
              {state.at === "thinking" ? (
                <button type="button" className="btn" onClick={() => begin(PRACTICE.answerMs)}>
                  Start answering now
                </button>
              ) : (
                <button type="button" className="btn" disabled={state.at === "stopping"} onClick={() => finish("finished")}>
                  I&apos;m finished
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }
    return (
      <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
        <h2 className="text-2xl">{playback ? "That's all there is to it" : "Try a practice question"}</h2>
        {playback ? (
          <>
            <p className="mt-3">The real questions work in the same way, with more time and with sentences from your own work. This recording is not sent.</p>
            <audio className="mt-4 w-full max-w-sm" controls src={playback} aria-label="Your practice answer" />
          </>
        ) : (
          <p className="mt-3">
            It has nothing to do with your work and is not sent. You get 10 seconds to think. Then recording starts by itself,
            for up to 20 seconds.
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          {playback ? (
            <button type="button" className="btn" onClick={() => { setPlayback(null); setStep("questions"); }}>
              Go to my questions
            </button>
          ) : null}
          <button
            type="button"
            className={playback ? "btn btn-quiet" : "btn"}
            onClick={() => {
              setPlayback(null);
              setEndsAt(later(PRACTICE.thinkMs));
              send({ type: "shown" });
            }}
          >
            {playback ? "Practise again" : "Show the practice question"}
          </button>
          {playback ? null : (
            <button type="button" className="btn-text px-2" onClick={() => setStep("questions")}>
              Skip the practice
            </button>
          )}
        </div>
      </section>
    );
  }

  const { question } = session;
  if (question) {
    return (
      <section className="sheet">
        {state.at === "thinking" ? (
          <Timer key={`think ${question.id}`} endsAt={endsAt} totalMs={question.thinkMs} label="Time to think" onEnd={() => answer(question, question.answerMs)} />
        ) : state.at === "recording" ? (
          <Timer key={`speak ${question.id}`} endsAt={endsAt} totalMs={question.answerMs} label="Recording" recording onEnd={() => finish("time_up")} />
        ) : (
          <p className="px-5 pt-5 font-semibold sm:px-8" role="status">
            {!outbox.offline
              ? "Sending your answer…"
              : outbox.memoryOnly
                ? "You're offline. Keep this page open. We keep trying to send your answer."
                : "You're offline. Your answer is stored on this device, and we keep trying to send it."}
          </p>
        )}
        <div className="px-5 pb-7 pt-5 sm:px-8 sm:pb-9">
          <Passage shown={question} />
          <div className="mt-7">
            {state.at === "thinking" ? (
              <button type="button" className="btn" onClick={() => answer(question, question.answerMs)}>
                Start answering now
              </button>
            ) : (
              <button type="button" className="btn" disabled={state.at !== "recording"} onClick={() => finish("finished")}>
                I&apos;m finished
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <Between
      number={session.number}
      total={session.items.length}
      note={session.note}
      open={session.isOpen}
      thinkMs={thinkMs}
      answerMs={answerMs}
      typed={false}
      busy={loading}
      onShow={() => void openQuestion(next.id)}
    />
  );
}
