"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A line that shortens, with the seconds in text. The time left comes from the clock, not from
 * counting ticks, so a slow or sleeping tab can't make it wrong.
 */
export function Timer({
  endsAt,
  totalMs,
  label,
  recording = false,
  onEnd,
}: {
  /** On the performance.now() clock. */
  endsAt: number;
  totalMs: number;
  label: string;
  recording?: boolean;
  onEnd: () => void;
}) {
  const [left, setLeft] = useState(totalMs);
  const [spoken, setSpoken] = useState("");
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });

  useEffect(() => {
    let last = Infinity;
    const tick = () => {
      const now = Math.max(0, endsAt - performance.now());
      setLeft(now);
      const seconds = Math.ceil(now / 1000);
      for (const mark of [30, 10]) if (last > mark && seconds <= mark && last !== Infinity) setSpoken(`${mark} seconds left`);
      last = seconds;
      if (now === 0) {
        clearInterval(timer);
        setSpoken("Time is up");
        end.current();
      }
    };
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [endsAt]);

  const seconds = Math.ceil(left / 1000);
  const shown = seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : `${seconds} s`;
  return (
    <div>
      <div className="h-2 bg-book-tint" aria-hidden="true">
        <div className={`h-full origin-left ${recording ? "bg-rec" : "bg-book"}`} style={{ transform: `scaleX(${Math.min(1, left / totalMs)})` }} />
      </div>
      <p className="flex items-baseline justify-between gap-4 px-5 pt-3 sm:px-8">
        <span className={recording ? "flex items-center gap-2 font-semibold text-rec" : "font-semibold"}>
          {recording ? <span className="inline-block size-3 rounded-full bg-rec" aria-hidden="true" /> : null}
          {label}
        </span>
        <span className="tnum text-xl font-semibold" role="timer">
          {shown}
        </span>
      </p>
      <p className="sr-only" aria-live="assertive">
        {spoken}
      </p>
    </div>
  );
}
