import { HOUR, purge } from "./retention";

const store = globalThis as unknown as { __vivaslipPurge?: NodeJS.Timeout };

function run(): void {
  try {
    purge();
  } catch (error) {
    // The next hour tries again. The server must not stop because of it.
    console.error(`The hourly deletion did not finish: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}

/** One timer for each process. */
export function startPurging(): void {
  if (store.__vivaslipPurge) return;
  store.__vivaslipPurge = setInterval(run, HOUR);
  store.__vivaslipPurge.unref();
  run();
}
