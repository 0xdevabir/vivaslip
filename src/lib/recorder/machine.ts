import type { Problem } from "./problems";

export type EndedReason = "finished" | "time_up" | "mic_lost";

export type State =
  | { at: "idle" | "asking" | "ready" | "thinking" | "recording" | "committing" | "uploading" | "saved" | "missed" }
  | { at: "stopping"; reason: EndedReason }
  | { at: "problem"; kind: Problem };

export type Event =
  | { type: "ask" }
  /** `open`: a question was already on the screen, so go back to it. */
  | { type: "granted"; open?: boolean }
  | { type: "problem"; kind: Problem }
  | { type: "shown" }
  | { type: "begin" }
  | { type: "stop"; reason: EndedReason }
  /** The recorder has handed over the file. A practice take goes no further. */
  | { type: "taken"; bytes: number; practice?: boolean }
  | { type: "committed" }
  | { type: "uploaded" }
  | { type: "missed" };

export const START: State = { at: "idle" };

/** Which events each state listens to. Anything else changes nothing, so a double click is harmless. */
export function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "ask":
      return state.at === "idle" || state.at === "problem" ? { at: "asking" } : state;
    case "granted":
      return state.at === "asking" ? { at: event.open ? "thinking" : "ready" } : state;
    case "problem":
      return state.at === "asking" || state.at === "ready" || state.at === "thinking" || state.at === "recording" || state.at === "idle"
        ? { at: "problem", kind: event.kind }
        : state;
    case "shown":
      return ["ready", "uploading", "saved", "missed"].includes(state.at) ? { at: "thinking" } : state;
    case "begin":
      // From "ready" for the microphone test, which has no thinking time.
      return state.at === "thinking" || state.at === "ready" ? { at: "recording" } : state;
    case "stop":
      return state.at === "recording" ? { at: "stopping", reason: event.reason } : state;
    case "taken":
      if (state.at !== "stopping" && state.at !== "recording") return state;
      if (event.practice) return { at: "ready" };
      return { at: event.bytes > 0 ? "committing" : "missed" };
    case "committed":
      return state.at === "committing" ? { at: "uploading" } : state;
    case "uploaded":
      return state.at === "uploading" ? { at: "saved" } : state;
    case "missed":
      return state.at === "saved" || state.at === "uploading" ? state : { at: "missed" };
  }
}
