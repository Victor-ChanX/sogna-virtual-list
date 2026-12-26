import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

/**
 * Three entry points: the library itself; `sogna-virtual-list/chat`, the
 * optional renderers for rich messages; and `sogna-virtual-list/testing`,
 * which keeps the test helpers out of application bundles. Code they share
 * (the contexts the list provides or reads) lands in a shared chunk, so a
 * context object is the same instance from every entry.
 */
export default defineConfig({
  build: {
    lib: {
      entry: {
        index: "src/index.ts",
        chat: "src/chat/index.ts",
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
