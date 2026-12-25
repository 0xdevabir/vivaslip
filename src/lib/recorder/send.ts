export type Refused = { ok: false; status: number; code: string; error: string };
export type Reply<T> = ({ ok: true } & T) | Refused;

/** Seconds to wait before each new try. The last one repeats. */
export const WAITS = [2, 5, 15, 30, 60] as const;
export const waitAfter = (tries: number): number => (WAITS[Math.min(tries, WAITS.length - 1)] ?? 60) * 1000;

/** Sleeps, but wakes up at once when the network comes back. */
export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
  });
}

/** One request. Throws when there was no usable answer, so that the caller can try again. */
export async function call<T = object>(method: "POST" | "PUT", path: string, body?: unknown): Promise<Reply<T>> {
  const raw = body instanceof Blob;
  const response = await fetch(path, {
    method,
    ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body), headers: { "Content-Type": raw ? "application/octet-stream" : "application/json" } }),
  });
  if (response.status >= 500 || response.status === 429) throw new Error(`Status ${response.status}`);
  const reply = (await response.json()) as object;
  return response.ok ? (reply as Reply<T>) : { ...(reply as { code: string; error: string }), ok: false, status: response.status };
}

/** Repeats a request until the server has answered it, however long that takes. */
export async function callUntilAnswered<T = object>(method: "POST" | "PUT", path: string, body: unknown, waiting: () => void): Promise<Reply<T>> {
  for (let tries = 0; ; tries++) {
    try {
      return await call<T>(method, path, body);
    } catch {
      waiting();
      await pause(waitAfter(tries));
    }
  }
}

export async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
