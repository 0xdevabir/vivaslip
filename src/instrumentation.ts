/** Deletion must not depend on anybody opening a page: it runs when the server starts, and every hour. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    (await import("./lib/purge-timer")).startPurging();
  }
}
