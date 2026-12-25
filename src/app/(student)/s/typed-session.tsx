"use client";

import { useEffect, useRef, useState } from "react";
import { Passage } from "@/components/passage";
import { useStartOfScreen } from "@/components/start-of-screen";
import { Timer } from "@/components/timer";
import { call, callUntilAnswered } from "@/lib/recorder/send";
import { phaseOf } from "@/lib/timing";
import { AllDone, Between, useLeaveWarning, useQuestions, type SessionProps } from "./questions";

const SAVE_EVERY = 5000;
const MAX_LENGTH = 10_000;

/** The same questions, answered in writing. */
export function TypedSession({ items, thinkMs, answerMs }: SessionProps) {
  const session = useQuestions(items);
  const { question } = session;
  const [text, setText] = useState("");
  const [endsAt, setEndsAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<"" | "saved" | "offline">("");
  const current = useRef("");
  const sending = useRef(false);

  useLeaveWarning(question !== null);

  const start = async (id: string) => {
    setBusy(true);
    const shown = await session.show(id);
    setBusy(false);
    if (!shown) return;
    setText(shown.draft);
    current.current = shown.draft;
    setSaving("");
    const phase = phaseOf(shown);
    setEndsAt(performance.now() + (phase.at === "over" ? 0 : phase.leftMs));
  };

  const id = question?.id;
  useStartOfScreen(`${id ? "question" : "next"} ${session.next?.id}`);
  useEffect(() => {
    if (!id) return;
    document.querySelector<HTMLElement>("[data-question]")?.focus();
    let saved = current.current;
    const timer = setInterval(async () => {
      const now = current.current;
      if (now === saved || sending.current) return;
      try {
        const reply = await call("PUT", `/api/student/questions/${id}/draft`, { text: now });
        if (reply.ok) saved = now;
        setSaving(reply.ok ? "saved" : "");
      } catch {
        setSaving("offline");
      }
    }, SAVE_EVERY);
    return () => clearInterval(timer);
  }, [id]);

  const send = async () => {
    if (!question || sending.current) return;
    sending.current = true;
    setBusy(true);
    const reply = await callUntilAnswered<{ missed: boolean }>("POST", `/api/student/questions/${question.id}/commit`, { kind: "typed", text: current.current }, () =>
      setSaving("offline"),
    );
    sending.current = false;
    setBusy(false);
    if (!reply.ok && reply.code !== "already") session.ended(question.id, "missed", reply.error);
    else if (reply.ok && reply.missed) session.ended(question.id, "missed", "The time ran out before you wrote anything. Your teacher can give you another question.");
    else session.ended(question.id, "saved", "Your answer is saved.");
  };

  if (question) {
    return (
      <section className="sheet">
        <Timer key={endsAt} endsAt={endsAt} totalMs={question.thinkMs + question.answerMs} label="Time left" onEnd={() => void send()} />
        <div className="px-5 pb-7 pt-5 sm:px-8 sm:pb-9">
          <Passage shown={question} />
          <label htmlFor="answer" className="mt-6 block font-semibold">
            Your answer
          </label>
          <textarea
            id="answer"
            className="input mt-2 min-h-48"
            value={text}
            maxLength={MAX_LENGTH}
            readOnly={busy}
            onChange={(event) => {
              setText(event.target.value);
              current.current = event.target.value;
            }}
          />
          <p className="mt-2 text-[0.9375rem] text-soft" aria-live="polite">
            {saving === "offline"
              ? "You're offline. Keep this page open. We keep trying to save what you wrote."
              : saving === "saved"
                ? "What you wrote is saved. It counts if the time runs out."
                : "We save what you write every few seconds."}
          </p>
          <button type="button" className="btn mt-5" disabled={busy || !text.trim()} onClick={() => void send()}>
            {busy ? "Sending…" : "Send my answer"}
          </button>
        </div>
      </section>
    );
  }

  const { next } = session;
  if (!next) return <AllDone />;
  return (
    <Between
      number={session.number}
      total={session.items.length}
      note={session.note}
      open={session.isOpen}
      thinkMs={thinkMs}
      answerMs={answerMs}
      typed
      busy={busy}
      onShow={() => void start(next.id)}
    />
  );
}
