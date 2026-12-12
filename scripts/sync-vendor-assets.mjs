import { createRequire } from "node:module";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webfontDir = dirname(require.resolve("@tabler/icons-webfont/package.json"));
const webfontRequire = createRequire(join(webfontDir, "package.json"));
const webfontIconsDir = dirname(webfontRequire.resolve("@tabler/icons/package.json"));
const checkOnly = process.argv.includes("--check");
const outdated = [];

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

await syncFile("src/icons/tabler-icons.css", await readFile(join(webfontDir, "dist", "tabler-icons.min.css")));
await syncFile("src/icons/TablerIcons.LICENSE", await readFile(join(webfontDir, "LICENSE")));
const catalog = JSON.parse(await readFile(join(webfontIconsDir, "icons.json"), "utf8"));
await syncFile("src/icons/tabler-icons.json", `${JSON.stringify(Object.fromEntries(Object.values(catalog).filter((icon) => icon.styles?.outline?.unicode).map((icon) => [icon.name, icon.styles.outline.unicode])))}\n`);
const fontDirectory = join(webfontDir, "dist", "fonts");
const fontEntries = await readdir(fontDirectory, { withFileTypes: true });
const outlineFonts = fontEntries.filter((entry) => entry.isFile() && /^tabler-icons\.[a-z0-9-]+\.woff2$/i.test(entry.name) && !/^(?:200|300|filled)\./i.test(entry.name.replace(/^tabler-icons\./i, "")));
for (const entry of outlineFonts) await syncFile(join("src/icons/fonts", entry.name), await readFile(join(fontDirectory, entry.name)));
for (const obsolete of ["src/editor", "src/runtime/vendor/motion.js", "src/runtime/vendor/Motion.LICENSE"]) {
  const target = join(root, obsolete);
  if (checkOnly) {
    try { await stat(target); outdated.push(`${obsolete} (obsolete editor or animation asset)`); }
    catch {}
  } else await rm(target, { recursive: true, force: true });
}

if (checkOnly && outdated.length) {
  console.error(`Vendored library assets need refresh:\n${outdated.map((file) => `- ${file}`).join("\n")}\nRun npm run vendor:sync after updating the design-library dependencies.`);
  process.exitCode = 1;
} else if (checkOnly) {
  console.log("Vendored Tabler Icons assets match package-lock.json.");
} else {
  console.log("Synced Tabler Icons assets from installed packages.");
}
