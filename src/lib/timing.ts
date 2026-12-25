/** Deadline rules. Pure: the caller passes the time in. All values in milliseconds unless named otherwise. */
export const START_GRACE = 10_000;
export const END_GRACE = 15_000;
/** An answer this late is still taken, and marked as late. */
export const LATE_LIMIT_SECONDS = 600;

export type Times = { thinkMs: number; answerMs: number; typedMs: number };

export function timesFor(check: { thinkSeconds: number; answerSeconds: number }, factor: number): Times {
  const answerMs = check.answerSeconds * 1000 * factor;
  return { thinkMs: check.thinkSeconds * 1000 * factor, answerMs, typedMs: answerMs * 2 };
}

/** When speaking counts as started. Without word from the browser, that is the end of thinking time plus a little. */
export function answerStart(shownAt: number, thinkMs: number, reportedAt?: number): number {
  const latest = shownAt + thinkMs + START_GRACE;
  return reportedAt === undefined ? latest : Math.min(reportedAt, latest);
}

export function spokenDeadline(startedAt: number, answerMs: number): number {
  return startedAt + answerMs + END_GRACE;
}

export function typedDeadline(shownAt: number, times: Times): number {
  return shownAt + times.thinkMs + times.typedMs + END_GRACE;
}

export function lateSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((now - deadline) / 1000));
}

export const tooLate = (deadline: number, now: number): boolean => lateSeconds(deadline, now) > LATE_LIMIT_SECONDS;

/** Upper size of a recording. Far above speech at the rate we ask for, because browsers may ignore the rate. */
export function maxBytes(answerMs: number): number {
  return Math.min(12 * 1024 * 1024, (answerMs / 1000) * 24_000 + 262_144);
}

export type Clock = { typed: boolean; now: number; shownAt: number; startedAt: number | null; thinkMs: number; answerMs: number };
export type Phase = { at: "think" | "answer"; leftMs: number } | { at: "over" };

/** Where a question stands, for the student's page. Under two seconds there is nothing left to say. */
export function phaseOf({ typed, now, shownAt, startedAt, thinkMs, answerMs }: Clock): Phase {
  const answer = (end: number): Phase => (end - now < 2000 ? { at: "over" } : { at: "answer", leftMs: end - now });
  if (typed) return answer(shownAt + thinkMs + answerMs);
  if (startedAt === null && now < shownAt + thinkMs) return { at: "think", leftMs: shownAt + thinkMs - now };
  return answer((startedAt ?? answerStart(shownAt, thinkMs, now)) + answerMs);
}

export function inWords(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const parts = [];
  if (minutes) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  if (rest || !minutes) parts.push(`${rest} ${rest === 1 ? "second" : "seconds"}`);
  return parts.join(" and ");
}
