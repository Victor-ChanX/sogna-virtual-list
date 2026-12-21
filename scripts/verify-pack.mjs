// Runs as `postpack`: after npm has built the tarball, before `npm publish`
// uploads it. It fails the publish when a file that package.json points at is
// missing from the working tree.
//
// 0.4.0 went out without `dist/` because two publish runs overlapped in this
// directory and one packed while the other was rebuilding. This check cannot
// see inside the tarball, but an entry point that is absent right after
// packing is the same symptom, and stopping here is cheap.
import { existsSync, readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
/** Every file path anywhere in an `exports` map, however deeply nested. */
function exportTargets(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(exportTargets);

  return [];
}

const entries = new Set(
  [pkg.main, pkg.module, pkg.types, ...exportTargets(pkg.exports)]
    .filter((file) => typeof file === "string" && !file.includes("*"))
    .map((file) => file.replace(/^\.\//, "")),
);

const missing = [...entries].filter(
  (file) => file && !existsSync(new URL(`../${file}`, import.meta.url)),
);

if (missing.length > 0) {
  console.error(
    `\nRefusing to continue: package.json points at files that do not exist: ${missing.join(", ")}.\n` +
      "The tarball that was just packed is broken. Make sure no other build or publish is running here, then try again.\n",
  );
  process.exit(1);
}
