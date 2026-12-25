import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";
import { closeDb } from "@/db/client";

/** Every test gets its own real folder and database. */
export function useTempData(): void {
  let dir = "";
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vivaslip-"));
    process.env.DATA_DIR = dir;
    delete process.env.APP_SECRET;
    delete process.env.APP_URL;
    delete process.env.MAX_STORAGE_MB;
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
