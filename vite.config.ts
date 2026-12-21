import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

/**
 * Two entry points: the library itself, and `sogna-virtual-list/testing`,
 * which keeps the test helpers out of application bundles. Code both need
 * (the testing context the component reads) lands in a shared chunk, so the
 * context object is the same instance from either entry.
 */
export default defineConfig({
  build: {
    lib: {
      entry: {
        index: "src/index.ts",
        testing: "src/testing/index.ts",
      },
      fileName: (format, name) => `${name}.${format === "es" ? "js" : "cjs"}`,
      formats: ["es", "cjs"],
    },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "react-dom"],
      output: {
        exports: "named",
      },
    },
  },
  plugins: [
    react(),
    dts({
      exclude: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/testing/setup.ts"],
      rollupTypes: true,
    }),
  ],
});
