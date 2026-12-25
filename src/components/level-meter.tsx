"use client";

import { useEffect, useRef } from "react";
import { watchLevel } from "@/lib/recorder/mic";

const BARS = 24;

/** Shows that sound arrives. `onSound` runs once, the first time something is clearly heard. */
export function LevelMeter({ stream, onSound }: { stream: MediaStream; onSound?: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  const heard = useRef(onSound);
  useEffect(() => {
    heard.current = onSound;
  });
  useEffect(() => {
    let done = false;
    let shown = 0;
    return watchLevel(stream, (level) => {
      shown = Math.max(level, shown * 0.85);
      const lit = Math.round(Math.sqrt(shown) * BARS);
      [...(row.current?.children ?? [])].forEach((bar, i) => bar.classList.toggle("bg-book", i < lit));
      if (!done && level > 0.04) {
        done = true;
        heard.current?.();
      }
    });
  }, [stream]);
  return (
    <div ref={row} className="flex h-9 max-w-sm items-stretch gap-1" role="img" aria-label="Sound level of your microphone">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} className="flex-1 border-b border-rule bg-book-tint" />
      ))}
    </div>
  );
}
