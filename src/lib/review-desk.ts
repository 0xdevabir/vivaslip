import type { ReviewPayload } from "./review-types";

/** The parts of the review desk that are not React: saving, loading ahead and playing. */
class Store<T> {
  private listeners = new Set<() => void>();
  constructor(private value: T) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.value;
  protected set(value: T) {
    this.value = value;
    this.listeners.forEach((listener) => listener());
  }
}

export type SaveState = { busy: boolean; failed: { key: string; what: string; why: string | null }[] };
type Job = { what: string; path: string; body: unknown };
/** Resolves to null when saved, or to a sentence that says what went wrong. */
export type Send = (path: string, body: unknown) => Promise<string | null>;

/** One request at a time for each key, the newest value last. A value that could not be saved is kept for another try. */
export class Saver extends Store<SaveState> {
  private wanted = new Map<string, Job>();
  private running = new Map<string, Promise<void>>();
  private failed = new Map<string, { job: Job; why: string | null }>();
  constructor(private send: Send) {
    super({ busy: false, failed: [] });
  }
  put(key: string, what: string, path: string, body: unknown): void {
    this.failed.delete(key);
    this.wanted.set(key, { what, path, body });
    if (!this.running.has(key)) this.running.set(key, this.run(key));
    this.tell();
  }
  retry = () => {
    for (const [key, { job }] of [...this.failed]) this.put(key, job.what, job.path, job.body);
  };
  async settled(): Promise<void> {
    while (this.running.size) await Promise.all(this.running.values());
  }
  private async run(key: string): Promise<void> {
    await Promise.resolve();
    for (let job = this.wanted.get(key); job; job = this.wanted.get(key)) {
      this.wanted.delete(key);
      const why = await this.send(job.path, job.body).catch(() => "There is no answer from the server.");
      if (why !== null && !this.wanted.has(key)) this.failed.set(key, { job, why });
    }
    this.running.delete(key);
    this.tell();
  }
  private tell() {
    this.set({ busy: this.running.size > 0, failed: [...this.failed].map(([key, { job, why }]) => ({ key, what: job.what, why })) });
  }
}

export const sendPut: Send = async (path, body) => {
  const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (response.ok) return null;
  const reply = (await response.json().catch(() => null)) as { error?: string } | null;
  return reply?.error ?? "The server could not save it.";
};

/** loading, a blob address, or why there is no sound. */
export type Sound = { state: "loading" } | { state: "ready"; url: string } | { state: "failed" | "unplayable" };
export type Loaded = { student: ReviewPayload | null; error: string | null; sounds: Record<string, Sound> };

/** Holds the open student and the next one, sound included, and lets go of everyone else. */
export class Cache extends Store<Record<string, Loaded>> {
  private ids: string[] = [];
  private round = 0;
  constructor(private ready: () => Promise<void>) {
    super({});
  }
  async want(ids: string[]): Promise<void> {
    const round = ++this.round;
    this.ids = ids;
    for (const id of Object.keys(this.snapshot())) if (!ids.includes(id)) this.forget(id);
    for (const id of ids) {
      if (round !== this.round) return;
      await this.load(id);
    }
  }
  forget(id: string): void {
    const { [id]: gone, ...rest } = this.snapshot();
    for (const sound of Object.values(gone?.sounds ?? {})) if (sound.state === "ready") URL.revokeObjectURL(sound.url);
    this.set(rest);
  }
  /** Also used to try again: whatever is already here is not fetched twice. */
  async load(id: string): Promise<void> {
    if (!this.snapshot()[id]?.student) {
      // The last scores must be in the database before the student is read again.
      await this.ready();
      const loaded = await fetch(`/api/review/${id}`, { cache: "no-store" })
        .then(async (response) => {
          const reply = (await response.json()) as { student?: ReviewPayload; error?: string };
          return { student: reply.student ?? null, error: reply.student ? null : (reply.error ?? "This student could not be loaded."), sounds: {} };
        })
        .catch(() => ({ student: null, error: "This student could not be loaded. Check your connection.", sounds: {} }));
      if (!this.ids.includes(id)) return;
      this.set({ ...this.snapshot(), [id]: loaded });
    }
    const answers = this.snapshot()[id]?.student?.questions.flatMap((q) => (q.answer?.kind === "audio" && q.answer.state === "ready" ? [q.answer.id] : [])) ?? [];
    for (const answerId of answers) {
      const have = this.snapshot()[id]?.sounds[answerId]?.state;
      if (have === "ready" || have === "loading") continue;
      this.hear(id, answerId, { state: "loading" });
      const sound = await fetchSound(answerId);
      if (!this.hear(id, answerId, sound) && sound.state === "ready") URL.revokeObjectURL(sound.url);
    }
  }
  private hear(id: string, answerId: string, sound: Sound): boolean {
    const now = this.snapshot();
    const one = now[id];
    if (!one) return false;
    this.set({ ...now, [id]: { ...one, sounds: { ...one.sounds, [answerId]: sound } } });
    return true;
  }
}

async function fetchSound(answerId: string): Promise<Sound> {
  try {
    const response = await fetch(`/api/audio/${answerId}`, { cache: "no-store" });
    if (!response.ok) return { state: "failed" };
    const blob = await response.blob();
    if (!new Audio().canPlayType(blob.type)) return { state: "unplayable" };
    return { state: "ready", url: URL.createObjectURL(blob) };
  } catch {
    return { state: "failed" };
  }
}

export type Playing = { url: string | null; on: boolean; seconds: number; blocked: boolean };

/** One audio element for the whole visit: some browsers only trust the element that a key or click started. */
export class Player extends Store<Playing> {
  private audio: HTMLAudioElement | null = null;
  private rate = 1;
  /** Recordings made in the browser carry no length. Jumping far ahead once makes the browser find it, and seeking work. */
  private measuring = false;
  private startWhenMeasured = false;
  constructor() {
    super({ url: null, on: false, seconds: 0, blocked: false });
  }
  open(url: string | null, play: boolean): void {
    const audio = this.element();
    if (this.snapshot().url === url) {
      if (play && url) this.play();
      return;
    }
    audio.pause();
    this.measuring = false;
    this.startWhenMeasured = play;
    this.set({ url, on: false, seconds: 0, blocked: false });
    if (!url) return audio.removeAttribute("src");
    audio.src = url;
    audio.playbackRate = audio.defaultPlaybackRate = this.rate;
  }
  play(): void {
    if (!this.snapshot().url) return;
    if (this.measuring || this.element().readyState === 0) return void (this.startWhenMeasured = true);
    this.element()
      .play()
      .catch((error: Error) => error.name === "NotAllowedError" && this.set({ ...this.snapshot(), blocked: true }));
  }
  toggle(): void {
    if (this.snapshot().on) this.element().pause();
    else this.play();
  }
  pause = () => this.audio?.pause();
  seek(seconds: number): void {
    if (!this.snapshot().url || this.measuring) return;
    const audio = this.element();
    audio.currentTime = Math.max(0, Number.isFinite(audio.duration) ? Math.min(seconds, audio.duration) : seconds);
    this.set({ ...this.snapshot(), seconds: audio.currentTime });
  }
  move(by: number): void {
    this.seek(this.element().currentTime + by);
  }
  speed(rate: number): void {
    this.rate = rate;
    if (this.audio) this.audio.playbackRate = this.audio.defaultPlaybackRate = rate;
  }
  private element(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = (this.audio = new Audio());
    const ready = () => {
      this.measuring = false;
      if (this.startWhenMeasured) this.play();
      this.startWhenMeasured = false;
    };
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration)) return ready();
      this.measuring = true;
      audio.currentTime = 1e7;
    });
    audio.addEventListener("timeupdate", () => {
      if (!this.measuring) return this.set({ ...this.snapshot(), seconds: audio.currentTime });
      if (audio.currentTime === 0) return ready();
      audio.currentTime = 0;
    });
    audio.addEventListener("playing", () => this.set({ ...this.snapshot(), on: true, blocked: false }));
    for (const name of ["pause", "ended"]) audio.addEventListener(name, () => this.set({ ...this.snapshot(), on: false }));
    return audio;
  }
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
export const SPEEDS = [1, 1.25, 1.5, 1.75, 2] as const;

const IDLE_MS = 30_000;
/** Counts working time: the page is visible, and there was a key, a pointer or playback in the last 30 seconds. */
export class Stopwatch {
  private last = Date.now();
  constructor(public seconds: number) {}
  touch = () => void (this.last = Date.now());
  tick(playing: boolean, visible: boolean): void {
    if (playing) this.touch();
    if (visible && Date.now() - this.last < IDLE_MS) this.seconds++;
  }
}
