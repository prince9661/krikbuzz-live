import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:4020",
    viewport: { width: 375, height: 812 },
    headless: true,
  },
});
