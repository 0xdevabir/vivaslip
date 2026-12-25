"use client";

import { useEffect, useRef } from "react";

/**
 * The steps replace each other on one page, so a new step would keep the scroll position of the last one
 * and could open below its own heading. This goes back to the start of the step when it changes. That is the
 * start of main and not the sheet, because the line about saved answers above the sheet can still change height.
 * It never moves the page on first load, or when the step already starts in view.
 */
export function useStartOfScreen(screen: string) {
  const last = useRef(screen);
  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    const main = document.getElementById("main");
    if (main && main.getBoundingClientRect().top < 0) main.scrollIntoView();
  }, [screen]);
}

/** The same, for steps that come from the server. */
export function StartOfScreen({ screen }: { screen: string }) {
  useStartOfScreen(screen);
  return null;
}
