import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export async function emitComponentAssets(assets, cwd, outputDir) {
  const emitted = [];
  const seen = new Set();
  for (const asset of assets) {
    const source = asset.path instanceof URL ? fileURLToPath(asset.path) : resolve(cwd, asset.path);
    const fromProject = relative(cwd, source);
    if (!(asset.path instanceof URL) && (isAbsolute(fromProject) || fromProject.startsWith(`..${sep}`))) {
      throw new Error(`Component asset must stay inside the project: ${asset.path}`);
    }
    const extension = extname(source).toLowerCase();
    if (asset.type === "css" ? extension !== ".css" : ![".js", ".mjs"].includes(extension)) {
      throw new Error(`Component asset type does not match its file: ${asset.path}`);
    }
    let filename;
    if (asset.bundle) {
      throw new Error("Bundled component assets are not supported; use native browser modules and local static imports");
    }
    const key = JSON.stringify([source, asset.type, asset.component || "", asset.view || "", [...(asset.routes || [])].sort()]);
    if (seen.has(key)) continue;
    seen.add(key);
    const bytes = await readFile(source);
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    filename = `ep-site-${basename(source, extension)}.${hash}${extension}`;
    await writeFile(join(outputDir, filename), bytes);
    emitted.push({ ...asset, url: `/assets/${encodeURIComponent(filename)}` });
  }
  return emitted;
}
