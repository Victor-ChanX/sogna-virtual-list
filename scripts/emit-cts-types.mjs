// Runs after `vite build`. The package is ESM ("type": "module"), so a
// `.d.ts` file is read as the types of an ES module. CommonJS consumers that
// resolve the "require" condition under TypeScript's node16/nodenext
// resolution need declarations that describe a CommonJS module, which is
// what a `.d.cts` file is. The declarations only contain named exports, so
// the same text is correct for both.
import { copyFileSync, existsSync } from "node:fs";

for (const entry of ["index", "chat", "testing"]) {
  const source = new URL(`../dist/${entry}.d.ts`, import.meta.url);

  if (!existsSync(source)) {
    console.error(`Missing dist/${entry}.d.ts; did the build run?`);
    process.exit(1);
  }

  copyFileSync(source, new URL(`../dist/${entry}.d.cts`, import.meta.url));
}
