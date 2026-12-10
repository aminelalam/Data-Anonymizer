import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const port = Number(process.env.PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 2,
  use: {
    baseURL,
    launchOptions: { executablePath: existsSync(edge) ? edge : undefined },
  },
  webServer: {
    command: "node scripts/serve.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
