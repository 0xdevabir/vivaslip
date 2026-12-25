import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/db/client";
import { teachers } from "../src/db/schema";
import { setPassword } from "../src/lib/accounts";

/** pnpm reset-password teacher@school.edu */
async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  if (!email) {
    console.error("Write the teacher's email: pnpm reset-password teacher@school.edu");
    process.exitCode = 1;
    return;
  }
  const teacher = getDb().select().from(teachers).where(eq(teachers.email, email)).get();
  if (!teacher) {
    console.error("There is no account with this email.");
    process.exitCode = 1;
    return;
  }
  const password = randomBytes(12).toString("base64url");
  await setPassword(teacher.id, password);
  console.log(`New password: ${password}`);
  console.log("Every device is logged out. Ask the teacher to change this password in Settings.");
}

main().finally(closeDb);
