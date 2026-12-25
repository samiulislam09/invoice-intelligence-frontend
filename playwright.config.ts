import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

/** Starts the real backend with an empty database next to this site, so nothing of yours is touched. */
const WEB = 3299;
const API = 8099;
const candidates = [process.env.BACKEND_DIR, "../backend", "../invoice-intelligence-backend"].filter((d): d is string => !!d);
const backend = candidates.map((d) => path.resolve(__dirname, d)).find((d) => existsSync(path.join(d, "tests/e2e_server.py")));
if (!backend) throw new Error("The backend was not found. Set BACKEND_DIR to its folder.");

// Set once by the main process and inherited by the test processes.
process.env.E2E_API_KEY ??= randomBytes(24).toString("hex");
process.env.E2E_FILES ??= path.resolve(__dirname, "test-results/files");
const key = process.env.E2E_API_KEY;
const next = "node node_modules/next/dist/bin/next";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results/output",
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  use: {
    baseURL: `http://127.0.0.1:${WEB}`,
    channel: process.env.E2E_CHANNEL ?? "chrome",
    viewport: { width: 1360, height: 850 },
    locale: "en-GB",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: ".venv/bin/python -m tests.e2e_server",
      cwd: backend,
      url: `http://127.0.0.1:${API}/health`,
      env: { E2E_API_PORT: String(API), E2E_API_KEY: key, E2E_FILES: process.env.E2E_FILES },
      gracefulShutdown: { signal: "SIGTERM", timeout: 45_000 },
      timeout: 60_000,
    },
    {
      command: `${next} build && ${next} start -H 127.0.0.1 -p ${WEB}`,
      url: `http://127.0.0.1:${WEB}/login`,
      env: { NEXT_DIST_DIR: ".next-e2e", API_URL: `http://127.0.0.1:${API}`, API_KEY: key, ALLOWED_HOSTS: "127.0.0.1" },
      timeout: 120_000,
    },
  ],
});
