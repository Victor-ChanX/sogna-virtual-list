import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));

/**
 * Dev server for the Playwright fixture page. It serves the library straight
 * from `src`, so the suite exercises the code under development rather than a
 * stale `dist` build.
 */
export default defineConfig({
  root: fileURLToPath(new URL("./fixture", import.meta.url)),
  plugins: [react()],
  server: {
    port: 5183,
    strictPort: true,
    // The fixture imports `../../src`, which sits outside `root`.
    fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
  },
  cacheDir: `${here}.vite-cache`,
});
