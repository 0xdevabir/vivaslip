import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rawDb } from "@/db/client";
import { appSecret, dataDir } from "@/lib/env";
import { CODE_ALPHABET, newCode, newId } from "@/lib/ids";
import { withTempData } from "./helpers";

describe("base", () => {
  withTempData();

  it("migrates on first open and turns the safety settings on", () => {
    const db = rawDb();
    const tables = db.prepare("select name from sqlite_master where type='table'").pluck().all();
    expect(tables).toEqual(expect.arrayContaining(["teachers", "checks", "participants", "answers", "deletion_log"]));
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("secure_delete", { simple: true })).toBe(1);
  });

  it("creates one secret that only the owner can read", () => {
    const first = appSecret();
    expect(first.length).toBeGreaterThan(40);
    expect(appSecret()).toBe(first);
    expect(fs.statSync(path.join(dataDir(), "secret")).mode & 0o777).toBe(0o600);
  });

  it("makes random ids and readable codes", () => {
    expect(newId()).toHaveLength(22);
    expect(newId()).not.toBe(newId());
    expect(newCode()).toMatch(new RegExp(`^[${CODE_ALPHABET}]{8}$`));
  });
});
