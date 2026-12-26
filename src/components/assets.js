import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export async function emitComponentAssets(assets, cwd, outputDir) {
  const emitted = [];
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
      if (asset.type !== "js") throw new Error("Only JavaScript component entries support bundling");
      const { build } = await import("esbuild");
      const result = await build({
        entryPoints: [{ in: source, out: `ep-site-${basename(source, extension)}` }],
        outdir: outputDir,
        entryNames: "[name].[hash]",
        chunkNames: "ep-chunk.[hash]",
        bundle: true,
        format: "esm",
        splitting: true,
        minify: true,
        legalComments: "inline",
        write: false
      });
      for (const file of result.outputFiles) await writeFile(file.path, file.contents);
      const entry = result.outputFiles.find((file) => basename(file.path).startsWith("ep-site-"));
      filename = basename(entry.path);
    } else {
      const bytes = await readFile(source);
      const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
      filename = `ep-site-${basename(source, extension)}.${hash}${extension}`;
      await writeFile(join(outputDir, filename), bytes);
    }
    emitted.push({ ...asset, url: `/assets/${encodeURIComponent(filename)}` });
  }
  return emitted;
}
