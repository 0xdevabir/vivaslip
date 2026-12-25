"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LevelMeter } from "@/components/level-meter";
import { Passage } from "@/components/passage";
import { Timer } from "@/components/timer";
import { START, reduce } from "@/lib/recorder/machine";
import { askForMicrophone, isLive, record, whyNot, type Take } from "@/lib/recorder/mic";
import { PROBLEMS, STILL_WAITING, problemFrom } from "@/lib/recorder/problems";
import { AskForAnotherWay } from "./parts";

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

type Step = "test" | "practice" | "questions";

export function Session() {
  const [state, send] = useReducer(reduce, START);
  const [step, setStep] = useState<Step>("test");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [slow, setSlow] = useState(false);
  const [heard, setHeard] = useState(false);
  const [silent, setSilent] = useState(false);
  const [playback, setPlayback] = useState<string | null>(null);
  const [endsAt, setEndsAt] = useState(0);
  const recorder = useRef<ReturnType<typeof record> | null>(null);
  const live = useRef<MediaStream | null>(null);

  // Leaving the page turns the microphone off.
  useEffect(() => () => live.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => () => void (playback && URL.revokeObjectURL(playback)), [playback]);
  useEffect(() => {
    if (state.at === "thinking") document.querySelector<HTMLElement>("[data-question]")?.focus();
  }, [state.at]);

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

  const begin = (limitMs: number) => {
    if (recorder.current) return;
    if (!isLive(live.current)) return send({ type: "problem", kind: "busy" });
    setPlayback(null);
    try {
      recorder.current = record(live.current, taken);
    } catch (error) {
      return send({ type: "problem", kind: problemFrom(error) });
    }
    setEndsAt(performance.now() + limitMs);
    send({ type: "begin" });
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
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" className="btn" onClick={() => void connect()}>
            Try again
          </button>
          <AskForAnotherWay>I can&apos;t record</AskForAnotherWay>
        </div>
      </section>
    );
  }

  if (state.at === "idle" || state.at === "asking") {
    return (
      <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
        <h2 className="text-2xl">Your questions are ready</h2>
        <p className="mt-4">
          Start with your microphone. Find a quiet place. First you hear yourself back, then you try one practice question. Nothing from the test or the
          practice is sent, and no time runs until you choose to see a real question.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" className="btn" disabled={state.at === "asking"} onClick={() => void connect()}>
            {state.at === "asking" ? "Waiting for your permission…" : "Test my microphone"}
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
              setEndsAt(performance.now() + PRACTICE.thinkMs);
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

  return (
    <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
      <h2 className="text-2xl">Your microphone works</h2>
      <p className="mt-3">Come back with your private link when you are ready.</p>
    </section>
  );
}
