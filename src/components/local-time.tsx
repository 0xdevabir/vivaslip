"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

function format(ms: number, withTime: boolean, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone,
  }).format(ms);
}

/** The server can't know the reader's time zone, so it writes UTC and the browser corrects it. */
export function LocalTime({ ms, time = false }: { ms: number; time?: boolean }) {
  const text = useSyncExternalStore(
    never,
    () => format(ms, time),
    () => format(ms, time, "UTC") + (time ? " UTC" : ""),
  );
  return <time dateTime={new Date(ms).toISOString()}>{text}</time>;
}

/** True only in the browser, after the first render. */
export function useInBrowser(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
