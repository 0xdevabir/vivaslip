export type Problem = "insecure" | "unsupported" | "blocked" | "missing" | "busy" | "silent";

export const PROBLEMS: Record<Problem, string> = {
  insecure: "Recording needs a secure (https) address. Ask your teacher for the correct link.",
  unsupported: "This browser can't record. Try a current version of Chrome, Edge, Firefox or Safari.",
  blocked:
    "The microphone is blocked for this site. Allow it in the address bar settings, and check your device's privacy settings. Then try again.",
  missing: "No microphone found. Plug one in or switch to a phone.",
  busy: "Another app may be using the microphone. Close it and try again.",
  silent: "We can't hear anything. Check that the microphone is not muted.",
};

export const STILL_WAITING = "Look for a box asking to use the microphone, and choose Allow.";

export function problemFrom(error: unknown): Problem {
  switch ((error as { name?: string } | null)?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "blocked";
    case "NotFoundError":
    case "OverconstrainedError":
      return "missing";
    case "NotSupportedError":
      return "unsupported";
    default:
      return "busy";
  }
}
