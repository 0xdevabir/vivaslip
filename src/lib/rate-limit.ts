/** Counts events in memory. Limits start again when the server restarts. */
export class WindowLimit {
  private events = new Map<string, number[]>();
  constructor(
    readonly max: number,
    readonly windowMs: number,
  ) {}

  private recent(key: string, now: number): number[] {
    const list = (this.events.get(key) ?? []).filter((at) => at > now - this.windowMs);
    if (list.length) this.events.set(key, list);
    else this.events.delete(key);
    return list;
  }

  /** Counts one event. False when the limit is already reached. */
  take(key: string, now = Date.now()): boolean {
    if (this.events.size > 10_000) for (const other of [...this.events.keys()]) this.recent(other, now);
    const list = this.recent(key, now);
    if (list.length >= this.max) return false;
    this.events.set(key, [...list, now]);
    return true;
  }

  reset(): void {
    this.events.clear();
  }

  clear(key: string): void {
    this.events.delete(key);
  }
}

const store = globalThis as unknown as { __vivaslipLimits?: { login: WindowLimit; entry: WindowLimit } };

export const limits = (store.__vivaslipLimits ??= {
  login: new WindowLimit(10, 15 * 60_000),
  entry: new WindowLimit(300, 60 * 60_000),
});
