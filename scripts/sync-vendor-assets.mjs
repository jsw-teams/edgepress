import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tablerDir = dirname(require.resolve("@tabler/icons/package.json"));
const bootstrapDir = dirname(require.resolve("bootstrap/package.json"));
const motionDir = dirname(require.resolve("motion/package.json"));
const editorDir = join(root, "src", "editor");
const runtimeVendorDir = join(root, "src", "runtime", "vendor");
const checkOnly = process.argv.includes("--check");
const outdated = [];

const tablerNames = [
  "adjustments-horizontal", "align-left", "arrow-back-up", "arrow-down", "arrow-forward-up", "arrow-up",
  "article", "box", "circle-check", "code", "columns", "components", "copy", "device-desktop",
  "device-mobile", "device-tablet", "file-text", "forms", "heading", "layout-grid", "layout-navbar",
  "layout-sidebar-left-expand", "link", "list", "news", "photo", "player-pause", "player-play",
  "pointer", "plus", "quote", "search", "stack-2", "table", "trash", "upload", "video", "volume", "x"
];

async function tablerSprite() {
  const symbols = [];
  for (const name of tablerNames) {
    const source = await readFile(join(tablerDir, "icons", "outline", `${name}.svg`), "utf8");
    const match = source.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/i);
    if (!match) throw new Error(`Invalid Tabler SVG: ${name}`);
    const body = match[1].replace(/\s*<path\b(?=[^>]*\bstroke="none")(?=[^>]*\bd="M0 0h24v24H0z")[^>]*\/>/g, "");
    symbols.push(`  <symbol id="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true">\n${symbols.join("\n")}\n</svg>\n`;
}

async function syncFile(relativePath, contents) {
  const target = join(root, relativePath);
  const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
  if (checkOnly) {
    try {
      const current = await readFile(target);
      if (!current.equals(bytes)) outdated.push(relativePath);
    } catch {
      outdated.push(relativePath);
    }
    return;
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

await syncFile("src/editor/bootstrap.min.css", await readFile(join(bootstrapDir, "dist", "css", "bootstrap.min.css")));
await syncFile("src/editor/Bootstrap.LICENSE", await readFile(join(bootstrapDir, "LICENSE")));
await syncFile("src/editor/icons.svg", await tablerSprite());
await syncFile("src/editor/TablerIcons.LICENSE", await readFile(join(tablerDir, "LICENSE")));
await syncFile("src/runtime/vendor/motion.js", await readFile(join(motionDir, "dist", "motion.js")));
await syncFile("src/runtime/vendor/Motion.LICENSE", await readFile(join(motionDir, "LICENSE.md")));

if (checkOnly && outdated.length) {
  console.error(`Vendored library assets need refresh:\n${outdated.map((file) => `- ${file}`).join("\n")}\nRun npm run vendor:sync after updating the design-library dependencies.`);
  process.exitCode = 1;
} else if (checkOnly) {
  console.log("Vendored Bootstrap, Tabler Icons, and Motion assets match package-lock.json.");
} else {
  console.log("Synced Bootstrap, Tabler Icons, and Motion assets from installed packages.");
}
