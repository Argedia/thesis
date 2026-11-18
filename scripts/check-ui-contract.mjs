import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const STYLE_ROOT = fileURLToPath(new URL("../app/src/styles/", import.meta.url));
const ALLOWED_MAX_WIDTHS = new Set(["640", "960", "1280"]);
const SHARED_COLOR_FILES = ["base.css", "ui-primitives.css"];

async function cssFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.isFile() && entry.name.endsWith(".css") ? [path] : [];
  }));
  return nested.flat();
}

const violations = [];
for (const file of await cssFiles(STYLE_ROOT)) {
  const source = await readFile(file, "utf8");
  for (const match of source.matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)) {
    if (!ALLOWED_MAX_WIDTHS.has(match[1])) {
      violations.push(`${file}: unsupported max-width ${match[1]}px`);
    }
  }
}

for (const name of SHARED_COLOR_FILES) {
  const file = join(STYLE_ROOT, name);
  const source = await readFile(file, "utf8");
  if (/#(?:[\da-f]{3,8})\b/i.test(source)) {
    violations.push(`${file}: shared styles must use semantic color tokens, not raw hexadecimal values`);
  }
}

if (violations.length > 0) {
  console.error("UI responsive contract failed:\n" + violations.join("\n"));
  process.exit(1);
}

console.log("UI responsive and shared-color contracts passed.");
