import { describe, expect, it } from "vitest";
import { chooseFormat, fileType } from "@/lib/recorder/format";
import { START, reduce, type Event, type State } from "@/lib/recorder/machine";
import { PROBLEMS, problemFrom } from "@/lib/recorder/problems";

const browser = (...types: string[]) => ({ isTypeSupported: (type: string) => types.includes(type) });

describe("recording format", () => {
  it("takes the first type the browser can record", () => {
    expect(chooseFormat(browser("audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2"))).toBe("audio/webm;codecs=opus");
    expect(chooseFormat(browser("audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"))).toBe("audio/webm;codecs=opus");
    expect(chooseFormat(browser("audio/mp4", "audio/mp4;codecs=mp4a.40.2"))).toBe("audio/mp4;codecs=mp4a.40.2");
    expect(chooseFormat(browser("audio/mp4"))).toBe("audio/mp4");
    expect(chooseFormat(browser())).toBe("");
    expect(chooseFormat({})).toBe("");
    expect(chooseFormat(undefined)).toBeNull();
  });

  it("knows which files the server takes", () => {
    expect(fileType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(fileType("Audio/MP4; codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(fileType("audio/wav")).toBeNull();
    expect(fileType("")).toBeNull();
  });
});

describe("microphone problems", () => {
  it.each([
    ["NotAllowedError", "blocked"],
    ["SecurityError", "blocked"],
    ["NotFoundError", "missing"],
    ["OverconstrainedError", "missing"],
    ["NotReadableError", "busy"],
    ["AbortError", "busy"],
    ["NotSupportedError", "unsupported"],
    ["Something new", "busy"],
  ])("%s gives its own message", (name, kind) => {
    expect(problemFrom({ name })).toBe(kind);
    expect(PROBLEMS[problemFrom({ name })].length).toBeGreaterThan(20);
  });

  it("has a different message for every problem", () => {
    expect(new Set(Object.values(PROBLEMS)).size).toBe(6);
  });
});

describe("recorder states", () => {
  const run = (...events: Event[]): State => events.reduce(reduce, START);
  const recording: Event[] = [{ type: "ask" }, { type: "granted" }, { type: "shown" }, { type: "begin" }];

  it("goes from the first press to saved", () => {
    const events: Event[] = [...recording, { type: "stop", reason: "finished" }, { type: "taken", bytes: 900 }, { type: "committed" }, { type: "uploaded" }];
    const seen: string[] = [];
    events.reduce((state, event) => {
      const next = reduce(state, event);
      seen.push(next.at);
      return next;
    }, START);
    expect(seen).toEqual(["asking", "ready", "thinking", "recording", "stopping", "committing", "uploading", "saved"]);
  });

  it("moves on to the next question while the last one uploads", () => {
    expect(run(...recording, { type: "stop", reason: "time_up" }, { type: "taken", bytes: 9 }, { type: "committed" }, { type: "shown" }).at).toBe("thinking");
  });

  it("treats an empty recording as missed, and a missed question does not block the next", () => {
    const missed = run(...recording, { type: "stop", reason: "mic_lost" }, { type: "taken", bytes: 0 });
    expect(missed.at).toBe("missed");
    expect(reduce(missed, { type: "shown" }).at).toBe("thinking");
  });

  it("keeps practice away from the server", () => {
    expect(run(...recording, { type: "stop", reason: "finished" }, { type: "taken", bytes: 900, practice: true }).at).toBe("ready");
  });

  it("ignores double presses and events that make no sense", () => {
    const now = run(...recording);
    expect(reduce(now, { type: "begin" })).toBe(now);
    expect(reduce(now, { type: "shown" })).toBe(now);
    expect(reduce(START, { type: "stop", reason: "finished" })).toBe(START);
    expect(reduce(START, { type: "committed" })).toBe(START);
    const saved: State = { at: "saved" };
    expect(reduce(saved, { type: "problem", kind: "busy" })).toBe(saved);
    expect(reduce(saved, { type: "missed" })).toBe(saved);
  });

  it("returns to an open question after a microphone problem", () => {
    const lost = run({ type: "ask" }, { type: "granted" }, { type: "shown" }, { type: "problem", kind: "busy" });
    expect(lost).toEqual({ at: "problem", kind: "busy" });
    expect([{ type: "ask" } as Event, { type: "granted" } as Event, { type: "shown" } as Event].reduce(reduce, lost).at).toBe("thinking");
    expect(run({ type: "ask" }, { type: "problem", kind: "blocked" }, { type: "ask" }).at).toBe("asking");
  });
});
