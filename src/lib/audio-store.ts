import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env";
import { newId } from "./ids";
import type { FileType } from "./recorder/format";

/** The only code that touches audio files. Names are random and never come from a request. */

const NAME = /^[A-Za-z0-9_-]{22}\.bin$/;

export function audioDir(): string {
  return path.join(dataDir(), "audio");
}

export function audioPath(fileName: string): string {
  if (!NAME.test(fileName)) throw new Error("Not an audio file name.");
  return path.join(audioDir(), fileName);
}

/** A file that is already gone counts as deleted. */
export function removeAudio(fileName: string): void {
  fs.rmSync(audioPath(fileName), { force: true });
}

/** Audio files that no answer knows, and unfinished uploads, last written before `before`. Other files are left alone. */
export function strayFiles(known: ReadonlySet<string | null>, before: number): string[] {
  const tmp = path.join(audioDir(), "tmp");
  const list = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => NAME.test(name)).map((name) => path.join(dir, name)) : []);
  return [...list(audioDir()).filter((file) => !known.has(path.basename(file))), ...list(tmp)].filter(
    (file) => (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) < before,
  );
}

/** For sound that the program itself makes. Recordings from students go through `storeAudio`. */
export function writeAudio(bytes: Uint8Array): string {
  fs.mkdirSync(audioDir(), { recursive: true, mode: 0o700 });
  const fileName = `${newId()}.bin`;
  fs.writeFileSync(audioPath(fileName), bytes, { flag: "wx", mode: 0o600 });
  return fileName;
}

export type StoreError = "too_big" | "mismatch" | "wrong_type" | "cut_off";

const looksLike = (mime: FileType, head: Buffer): boolean =>
  mime === "audio/webm"
    ? head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    : mime === "audio/mp4"
      ? head.subarray(4, 8).toString("latin1") === "ftyp"
      : head.subarray(0, 4).toString("latin1") === "OggS";

/**
 * Writes the stream to a temporary file while counting and hashing, and gives it its real name
 * only when size, hash and first bytes are right. Nothing is left behind otherwise.
 */
export async function storeAudio(
  body: ReadableStream<Uint8Array>,
  expected: { bytes: number; sha256: string; mime: FileType; cap: number },
): Promise<{ ok: true; fileName: string } | { ok: false; error: StoreError }> {
  const tmpDir = path.join(audioDir(), "tmp");
  fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });
  const fileName = `${newId()}.bin`;
  const tmp = path.join(tmpDir, fileName);
  const reader = body.getReader();
  const file = await fs.promises.open(tmp, "wx", 0o600);
  const hash = createHash("sha256");
  let size = 0;
  let head = Buffer.alloc(0);
  let error: StoreError | null = null;
  try {
    for (;;) {
      let part;
      try {
        part = await reader.read();
      } catch {
        error = "cut_off";
        break;
      }
      if (part.done) break;
      size += part.value.byteLength;
      if (size > expected.cap) {
        error = "too_big";
        break;
      }
      if (head.length < 12) head = Buffer.concat([head, part.value.subarray(0, 12)]);
      hash.update(part.value);
      await file.writeFile(part.value);
    }
    if (!error && (size !== expected.bytes || hash.digest("hex") !== expected.sha256)) error = "mismatch";
    if (!error && !looksLike(expected.mime, head)) error = "wrong_type";
    if (!error) {
      await file.sync();
      fs.renameSync(tmp, audioPath(fileName));
      return { ok: true, fileName };
    }
    return { ok: false, error };
  } finally {
    await file.close();
    await reader.cancel().catch(() => {});
    fs.rmSync(tmp, { force: true });
  }
}
