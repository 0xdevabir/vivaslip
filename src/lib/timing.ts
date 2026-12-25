/** Deadline rules. Pure: the caller passes the time in. All values in milliseconds unless named otherwise. */
export const START_GRACE = 10_000;
export const END_GRACE = 15_000;

export type Times = { thinkMs: number; answerMs: number; typedMs: number };

export function timesFor(check: { thinkSeconds: number; answerSeconds: number }, factor: number): Times {
  const answerMs = check.answerSeconds * 1000 * factor;
  return { thinkMs: check.thinkSeconds * 1000 * factor, answerMs, typedMs: answerMs * 2 };
}
