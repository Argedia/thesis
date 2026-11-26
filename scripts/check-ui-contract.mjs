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

const BREAKPOINTS_MODULE = fileURLToPath(new URL("../app/src/layout/breakpoints.ts", import.meta.url));
const breakpointsSource = await readFile(BREAKPOINTS_MODULE, "utf8");
const tokensSource = await readFile(join(STYLE_ROOT, "tokens.css"), "utf8");
const scriptBreakpoints = new Map(
  [...breakpointsSource.matchAll(/^\s*(sm|md|lg):\s*(\d+),?\s*$/gm)].map((match) => [match[1], match[2]])
);
const tokenBreakpoints = new Map(
  [...tokensSource.matchAll(/--breakpoint-(sm|md|lg):\s*([\d.]+)rem/g)].map((match) => [match[1], String(Number(match[2]) * 16)])
);
for (const name of ["sm", "md", "lg"]) {
  const scriptValue = scriptBreakpoints.get(name);
  if (!scriptValue || !ALLOWED_MAX_WIDTHS.has(scriptValue)) {
    violations.push(`${BREAKPOINTS_MODULE}: breakpoint ${name} must be one of ${[...ALLOWED_MAX_WIDTHS].join(", ")}`);
  }
  if (scriptValue !== tokenBreakpoints.get(name)) {
    violations.push(`tokens.css --breakpoint-${name} does not match ${BREAKPOINTS_MODULE}`);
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
