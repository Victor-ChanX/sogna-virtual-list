import { defineConfig, devices } from "@playwright/test";

const PORT = 5183;

/**
 * Real-browser suite. The Vitest suite runs in jsdom with a mocked
 * `ResizeObserver`, which cannot tell whether scroll repair actually holds in
 * a browser's layout and frame pipeline — this suite does, in all three
 * engines.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    // Desktop: one fixed window size everywhere, since the specs scroll by
    // pixel distances.
    ...(
      [
        ["chromium", "Desktop Chrome"],
        ["firefox", "Desktop Firefox"],
        ["webkit", "Desktop Safari"],
      ] as const
    ).map(([name, device]) => ({
      name,
      testIgnore: "**/mobile.spec.ts",
      use: { ...devices[device], viewport: { width: 800, height: 700 } },
    })),
    // Phones: touch input, phone viewports, and high pixel densities.
    ...(
      [
        ["mobile-chromium", "Pixel 7"],
        ["mobile-webkit", "iPhone 15"],
      ] as const
    ).map(([name, device]) => ({
      name,
      testMatch: "**/mobile.spec.ts",
      use: { ...devices[device] },
    })),
  ],
  webServer: {
    command: "npx vite --config e2e/vite.config.ts",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
