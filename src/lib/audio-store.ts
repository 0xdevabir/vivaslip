import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env";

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
