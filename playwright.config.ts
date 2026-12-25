import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// The tests run on the production build, with an empty data folder that is made for this run and deleted after it.
// Test workers load this file too, so the folder is handed on through the environment.
const root = (process.env.VIVASLIP_E2E ??= fs.mkdtempSync(path.join(os.tmpdir(), "vivaslip-e2e-")));
const home = path.join(root, "firefox-home");
fs.mkdirSync(home, { recursive: true });
const url = "http://localhost:3104";

export default defineConfig({
  testDir: "e2e",
  globalTeardown: "./e2e/teardown.ts",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: { baseURL: url, actionTimeout: 20_000, screenshot: "only-on-failure" },
  webServer: {
    command: "pnpm build && pnpm start",
    url: `${url}/api/health`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: { DATA_DIR: path.join(root, "data"), APP_URL: url },
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        permissions: ["microphone"],
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
    {
      name: "firefox",
      use: {
        browserName: "firefox",
        launchOptions: {
          // On a Mac, Firefox does not start here when it shares its home folder with an installed Firefox.
          env: { ...(process.env as Record<string, string>), HOME: home, CFFIXED_USER_HOME: home },
          firefoxUserPrefs: {
            "media.navigator.streams.fake": true,
            "media.navigator.permission.disabled": true,
            // Tab stops at links and buttons too, as it does on Windows.
            "accessibility.tabfocus": 7,
          },
        },
      },
    },
  ],
});
