import { createRequire } from "node:module";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webfontDir = dirname(require.resolve("@tabler/icons-webfont/package.json"));
const webfontRequire = createRequire(join(webfontDir, "package.json"));
const webfontIconsDir = dirname(webfontRequire.resolve("@tabler/icons/package.json"));
const bootstrapDir = dirname(require.resolve("bootstrap/package.json"));
const editorDir = join(root, "src", "editor");
const runtimeVendorDir = join(root, "src", "runtime", "vendor");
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

await syncFile("src/editor/bootstrap.min.css", await readFile(join(bootstrapDir, "dist", "css", "bootstrap.min.css")));
await syncFile("src/editor/Bootstrap.LICENSE", await readFile(join(bootstrapDir, "LICENSE")));
await syncFile("src/editor/tabler-icons.css", await readFile(join(webfontDir, "dist", "tabler-icons.min.css")));
await syncFile("src/editor/TablerIcons.LICENSE", await readFile(join(webfontDir, "LICENSE")));
const catalog = JSON.parse(await readFile(join(webfontIconsDir, "icons.json"), "utf8"));
await syncFile("src/editor/tabler-icons.json", `${JSON.stringify(Object.fromEntries(Object.values(catalog).filter((icon) => icon.styles?.outline?.unicode).map((icon) => [icon.name, icon.styles.outline.unicode])))}\n`);
const fontDirectory = join(webfontDir, "dist", "fonts");
const fontEntries = await readdir(fontDirectory, { withFileTypes: true });
const outlineFonts = fontEntries.filter((entry) => entry.isFile() && /^tabler-icons\.[a-z0-9-]+\.woff2$/i.test(entry.name) && !/^(?:200|300|filled)\./i.test(entry.name.replace(/^tabler-icons\./i, "")));
for (const entry of outlineFonts) await syncFile(join("src/editor/fonts", entry.name), await readFile(join(fontDirectory, entry.name)));
const oldSprite = join(root, "src", "editor", "icons.svg");
if (checkOnly) {
  try { await readFile(oldSprite); outdated.push("src/editor/icons.svg (remove obsolete SVG icon sprite)"); }
  catch {}
} else await rm(oldSprite, { force: true });
for (const oldAsset of ["src/runtime/vendor/motion.js", "src/runtime/vendor/Motion.LICENSE"]) {
  const target = join(root, oldAsset);
  if (checkOnly) {
    try { await readFile(target); outdated.push(`${oldAsset} (remove obsolete animation dependency)`); }
    catch {}
  } else await rm(target, { force: true });
}

if (checkOnly && outdated.length) {
  console.error(`Vendored library assets need refresh:\n${outdated.map((file) => `- ${file}`).join("\n")}\nRun npm run vendor:sync after updating the design-library dependencies.`);
  process.exitCode = 1;
} else if (checkOnly) {
  console.log("Vendored Bootstrap and Tabler Icons assets match package-lock.json.");
} else {
  console.log("Synced Bootstrap and Tabler Icons assets from installed packages.");
}
