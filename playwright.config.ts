import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const authStatePaths = {
  desktop: "test-results/.auth/desktop-user.json",
  mobile: "test-results/.auth/mobile-user.json",
};
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";
const appServerEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[0] !== "SUPABASE_SERVICE_ROLE_KEY" && typeof entry[1] === "string",
  ),
);

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "html",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "auth-setup",
      testMatch: /auth\.setup\.ts/,
      teardown: "auth-cleanup",
    },
    {
      name: "desktop-chromium",
      dependencies: ["auth-setup"],
      testIgnore: [/auth\.setup\.ts/, /auth\.cleanup\.ts/],
      use: {
        ...devices["Desktop Chrome"],
        storageState: authStatePaths.desktop,
      },
    },
    {
      name: "mobile-chromium",
      dependencies: ["auth-setup"],
      testIgnore: [/auth\.setup\.ts/, /auth\.cleanup\.ts/],
      use: {
        ...devices["iPhone 13"],
        browserName: "chromium",
        storageState: authStatePaths.mobile,
      },
    },
    {
      name: "auth-cleanup",
      testMatch: /auth\.cleanup\.ts/,
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1",
        env: appServerEnv,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
