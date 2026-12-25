import { closeDb } from "../src/db/client";
import { count } from "../src/lib/words";
import { purge } from "../src/lib/retention";

/** pnpm purge: deletes everything whose date has come. The running server does the same every hour. */
async function main() {
  const done = purge();
  console.log(`Work deleted: ${count(done.students, "student")}, ${count(done.files, "recording")}.`);
  console.log(`Checks deleted, a year after they closed: ${done.checks}.`);
  console.log(`Files that belonged to nothing: ${done.strays}.`);
  if (!done.failed) return;
  console.error(`${done.failed} could not be deleted. The reasons are above. Run this again when they are solved.`);
  process.exitCode = 1;
}

main().finally(closeDb);
