import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const STYLE_ROOT = fileURLToPath(new URL("../app/src/styles/", import.meta.url));
const ALLOWED_MAX_WIDTHS = new Set(["640", "960", "1280"]);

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

if (violations.length > 0) {
  console.error("UI responsive contract failed:\n" + violations.join("\n"));
  process.exit(1);
}

console.log("UI responsive contract passed.");
