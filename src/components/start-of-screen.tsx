"use client";

import { useEffect, useRef } from "react";

/**
 * The steps replace each other on one page, so a new step would keep the scroll position of the last one
 * and could open below its own heading. This goes back to the start of the step when it changes. That is the
 * start of main and not the sheet, because the line about saved answers above the sheet can still change height.
 * It never moves the page on first load, or when the step already starts in view. A start in the last quarter
 * of the screen does not count, because its heading can be below the screen.
 */
export function useStartOfScreen(screen: string) {
  const last = useRef(screen);
  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    const main = document.getElementById("main");
    const top = main?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.75) window.scrollBy(0, top);
  }, [screen]);
}

/**
 * Moves the focus to the question and scrolls only as far as needed. Left to itself, a browser puts the middle of
 * the question in the middle of the screen, which hides the first lines of a long one behind the time.
 */
export function focusQuestion() {
  const question = document.querySelector<HTMLElement>("[data-question]");
  question?.focus({ preventScroll: true });
  question?.scrollIntoView({ block: "nearest" });
}

/** The start of the screen, for steps that come from the server. */
export function StartOfScreen({ screen }: { screen: string }) {
  useStartOfScreen(screen);
  return null;
}
