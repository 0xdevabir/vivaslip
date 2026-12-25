"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ShownQuestion } from "@/lib/answers";
import { call } from "@/lib/recorder/send";
import { inWords } from "@/lib/timing";

export type Item = { id: string; status: "pending" | "shown" | "recording" | "committed" | "saved" | "missed" | "replaced" };
export type SessionProps = { participantId: string; items: Item[]; thinkMs: number; answerMs: number };

const OPEN = ["shown", "recording"];

/** The list of questions, by id and state only. The wording comes from the server, one question at a time. */
export function useQuestions(first: Item[], results: Record<string, "committed" | "saved" | "missed"> = {}) {
  const router = useRouter();
  const [local, setItems] = useState(first);
  const [question, setQuestion] = useState<ShownQuestion | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const items = local.map((item) => ({ ...item, status: results[item.id] ?? item.status }));
  const index = items.findIndex((item) => item.status === "pending" || OPEN.includes(item.status));
  const next = items[index] ?? null;

  const change = (id: string, status: Item["status"]) => setItems((all) => all.map((item) => (item.id === id ? { ...item, status } : item)));

  /** Asks for the wording. Asking again while it is open gives the same question and the same times. */
  const show = async (id: string): Promise<ShownQuestion | null> => {
    setNote(null);
    try {
      const reply = await call<{ question: ShownQuestion }>("POST", `/api/student/questions/${id}/show`);
      if (!reply.ok) {
        setNote(reply.error);
        return null;
      }
      setQuestion(reply.question);
      change(id, "shown");
      return reply.question;
    } catch {
      setNote("There is no connection right now, so the question was not shown and no time is running. Try again.");
      return null;
    }
  };

  const ended = (id: string, status: "committed" | "saved" | "missed", text: string | null = null) => {
    change(id, status);
    setNote(text);
    setQuestion(null);
  };

  // The server decides when everything is handed in, so ask it for the last page.
  const done = next === null;
  useEffect(() => {
    if (done) router.refresh();
  }, [done, router]);

  return { items, question, note, next, number: index + 1, isOpen: next !== null && OPEN.includes(next.status), show, ended };
}

/** Asks the browser to warn before the page is closed. */
export function useLeaveWarning(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [on]);
}

/** The page between two questions. */
export function Between({
  number,
  total,
  note,
  open,
  thinkMs,
  answerMs,
  typed,
  busy,
  onShow,
}: {
  number: number;
  total: number;
  note: string | null;
  open: boolean;
  thinkMs: number;
  answerMs: number;
  typed: boolean;
  busy: boolean;
  onShow: () => void;
}) {
  return (
    <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
      <div aria-live="polite">{note ? <p className="notice mb-5">{note}</p> : null}</div>
      <h2 className="text-2xl">
        Question {number} of {total}
      </h2>
      {open ? (
        <p className="mt-3">This question has been shown already, and its time is still running. Go back to it now.</p>
      ) : (
        <>
          <p className="mt-3">
            {typed ? (
              <>
                When you choose to see it, the time starts: <strong>{inWords(thinkMs + answerMs)}</strong> to read, think and write.
              </>
            ) : (
              <>
                When you choose to see it, you get <strong>{inWords(thinkMs)}</strong> to think. Then recording starts by itself, for up to{" "}
                <strong>{inWords(answerMs)}</strong>.
              </>
            )}
          </p>
          <p className="mt-3 text-soft">You answer once. You can take a break before you go on, but not after the question is shown.</p>
        </>
      )}
      <button type="button" className="btn mt-6" disabled={busy} onClick={onShow}>
        {busy ? "One moment…" : open ? "Go back to the question" : `Show question ${number}`}
      </button>
    </section>
  );
}

export function AllDone() {
  return (
    <section className="sheet px-5 py-6 sm:px-8 sm:py-8" aria-live="polite">
      <h2 className="text-2xl">That was the last question</h2>
      <p className="mt-3">One moment, we are handing in your answers.</p>
    </section>
  );
}
