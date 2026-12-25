import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { dataDir } from "@/lib/env";
import * as schema from "./schema";

function open(dir: string) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const sqlite = new Database(path.join(dir, "vivaslip.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("secure_delete = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(/* turbopackIgnore: true */ process.cwd(), "src/db/migrations") });
  return { dir, sqlite, db };
}

type Handle = ReturnType<typeof open>;
export type Db = Handle["db"];
/** Either the database or an open transaction. */
export type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const store = globalThis as unknown as { __vivaslip?: Handle };

function handle(): Handle {
  const dir = dataDir();
  if (store.__vivaslip && store.__vivaslip.dir !== dir) closeDb();
  store.__vivaslip ??= open(dir);
  return store.__vivaslip;
}

/** Opens the database on first use, so a build never needs one. */
export function getDb(): Db {
  return handle().db;
}

export function rawDb(): Database.Database {
  return handle().sqlite;
}

export function closeDb(): void {
  store.__vivaslip?.sqlite.close();
  store.__vivaslip = undefined;
}
