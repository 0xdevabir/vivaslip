import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3104").replace(/\/+$/, "");
}

export function isHttps(): boolean {
  return appUrl().startsWith("https://");
}

export function dataDir(): string {
  // The comment below keeps the bundler from tracing the whole project.
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR || "./data");
}

export function signupAllowed(): boolean {
  return (process.env.ALLOW_SIGNUP || "true").toLowerCase() !== "false";
}

export function maxStorageBytes(): number {
  const mb = Number(process.env.MAX_STORAGE_MB || 5000);
  return (Number.isFinite(mb) && mb > 0 ? mb : 5000) * 1024 * 1024;
}

export function operatorContact(): string {
  return (process.env.OPERATOR_CONTACT || "").trim();
}

let cached: { dir: string; secret: string } | null = null;

/** Uses APP_SECRET, or creates one in the data folder on first run. */
export function appSecret(): string {
  const fromEnv = (process.env.APP_SECRET || "").trim();
  if (fromEnv) {
    if (fromEnv.length < 16) throw new Error("APP_SECRET must have at least 16 characters.");
    return fromEnv;
  }
  const dir = dataDir();
  if (cached?.dir === dir) return cached.secret;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, "secret");
  try {
    fs.writeFileSync(file, randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const secret = fs.readFileSync(file, "utf8").trim();
  cached = { dir, secret };
  return secret;
}
