import type { FileType } from "./format";
import type { EndedReason } from "./machine";
import { callUntilAnswered, type Reply } from "./send";

/**
 * Recordings that have not arrived yet. Each one is written to the browser's own storage before
 * anything is sent, and leaves it only when the server has said that it has the file.
 */
type Waiting = {
  questionId: string;
  participantId: string;
  input: { kind: "audio"; sha256: string; bytes: number; mime: FileType; durationMs: number; reason: EndedReason };
  buffer: ArrayBuffer;
  /** Known once the server has fixed the answer. */
  answerId: string | null;
  at: number;
};
type Commit = Reply<{ answerId: string | null; missed: boolean }>;

export type Outbox = {
  /** False until the browser's storage has been read. */
  loaded: boolean;
  waiting: { questionId: string; participantId: string; stage: "commit" | "upload" }[];
  /** Questions finished since this page was opened. */
  results: Record<string, "committed" | "saved" | "missed">;
  offline: boolean;
  /** The browser refused to store something, so the only copy is in this page. */
  memoryOnly: boolean;
  error: string | null;
};

export const EMPTY: Outbox = { loaded: false, waiting: [], results: {}, offline: false, memoryOnly: false, error: null };
const KEEP_MS = 2 * 86_400_000;

let state = EMPTY;
const listeners = new Set<() => void>();
const items = new Map<string, Waiting>();

export const snapshot = (): Outbox => state;
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function tell(change: Partial<Outbox> = {}): void {
  const waiting = [...items.values()].map((item) => ({
    questionId: item.questionId,
    participantId: item.participantId,
    stage: item.answerId ? ("upload" as const) : ("commit" as const),
  }));
  state = { ...state, ...change, waiting };
  for (const listener of listeners) listener();
}

/** One step in IndexedDB. Some private windows refuse, and some never answer. */
function store<T>(mode: IDBTransactionMode, step: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("No answer from storage")), 3000);
    const no = (error: unknown) => {
      clearTimeout(timer);
      reject(error);
    };
    const opening = indexedDB.open("vivaslip", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("answers", { keyPath: "questionId" });
    opening.onerror = () => no(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const change = db.transaction("answers", mode);
      const request = step(change.objectStore("answers"));
      change.oncomplete = () => {
        clearTimeout(timer);
        db.close();
        resolve(request.result);
      };
      change.onerror = change.onabort = () => no(change.error);
    };
  });
}

async function keep(item: Waiting): Promise<void> {
  try {
    await store("readwrite", (table) => table.put(item));
  } catch {
    tell({ memoryOnly: true });
  }
}
async function forget(questionId: string): Promise<void> {
  items.delete(questionId);
  await store("readwrite", (table) => table.delete(questionId)).catch(() => {});
}

/** The server doesn't know this browser any more. The recording is still good, so it stays here. */
const isLoginProblem = (status: number) => status === 401 || status === 403;

async function run(item: Waiting, committed?: (reply: Commit) => void): Promise<void> {
  const offline = () => tell({ offline: true });
  const finish = async (status: "saved" | "missed" | null, error: string | null) => {
    if (status) await forget(item.questionId);
    else items.delete(item.questionId);
    tell({ offline: false, error, results: status ? { ...state.results, [item.questionId]: status } : state.results });
  };

  if (!item.answerId) {
    const reply: Commit = await callUntilAnswered("POST", `/api/student/questions/${item.questionId}/commit`, item.input, offline);
    if (!items.has(item.questionId)) return;
    if (reply.ok && reply.answerId) {
      item.answerId = reply.answerId;
      await keep(item);
      tell({ offline: false, results: { ...state.results, [item.questionId]: "committed" } });
      committed?.(reply);
    } else {
      await finish(!reply.ok && isLoginProblem(reply.status) ? null : "missed", reply.ok ? null : reply.error);
      return committed?.(reply);
    }
  }
  const body = new Blob([item.buffer], { type: item.input.mime });
  const reply = await callUntilAnswered("PUT", `/api/student/answers/${item.answerId}/audio`, body, offline);
  if (!items.has(item.questionId)) return;
  if (reply.ok) return finish("saved", null);
  // Gone or refused for good: nothing to keep. Damaged on the way: keep it, and try again after a reload.
  if ([404, 409, 410, 413].includes(reply.status)) await forget(item.questionId);
  await finish(null, reply.error);
}

/** Stores a recording, sends it, and answers as soon as the server has fixed it. The file follows by itself. */
export async function add(participantId: string, blob: Blob, input: Waiting["input"], questionId: string): Promise<Commit> {
  const item: Waiting = { questionId, participantId, input, buffer: await blob.arrayBuffer(), answerId: null, at: Date.now() };
  items.set(questionId, item);
  await keep(item);
  tell({ error: null });
  return new Promise((resolve) => void run(item, resolve));
}

let started: string | null = null;
/** Goes on with what was left on this device. */
export async function resume(participantId: string): Promise<void> {
  if (started === participantId) return;
  started = participantId;
  let found: Waiting[] = [];
  try {
    found = (await store("readonly", (table) => table.getAll())) as Waiting[];
  } catch {
    // Nothing was stored, or it can't be read. New recordings say so themselves.
  }
  for (const item of found) {
    if (item.at < Date.now() - KEEP_MS) await forget(item.questionId);
    else if (item.participantId === participantId && !items.has(item.questionId)) {
      items.set(item.questionId, item);
      void run(item);
    }
  }
  tell({ loaded: true });
}

/** After "Stop and delete", nothing stays on this device either. */
export async function discard(participantId: string): Promise<void> {
  const found = (await store("readonly", (table) => table.getAll()).catch(() => [])) as Waiting[];
  for (const item of [...items.values(), ...found]) if (item.participantId === participantId) await forget(item.questionId);
  tell();
}
