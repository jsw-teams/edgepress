import { readdir, lstat } from "node:fs/promises";
import { join, resolve, relative } from "node:path";

const MiB = 1024 * 1024;
export const railwayLimits = Object.freeze({ file: 25 * MiB, release: 1024 * MiB });

/** Check a generated multi-page site without starting a server or modifying its files. */
export async function verifyRailwayStatic(directory, limits = railwayLimits) {
  const root = resolve(directory);
  for (const name of ["index.html", "404.html"]) {
    const st = await lstat(join(root, name)).catch(error => {
      if (error.code === "ENOENT") throw new Error("Missing static entry: " + join(root, name));
      throw error;
    });
    if (!st.isFile() || !st.size) throw new Error("Invalid static entry: " + join(root, name));
  }
  let files = 0, bytes = 0;
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop();
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { pending.push(path); continue; }
      if (!entry.isFile()) throw new Error("Unsupported static file type: " + relative(root, path));
      const stat = await lstat(path);
      if (stat.size > limits.file) throw new Error("Railway single-file limit exceeded: " + relative(root, path) + " (" + stat.size + " bytes)");
      files++;
      bytes += stat.size;
      if (bytes > limits.release) throw new Error("Railway release size limit exceeded: " + bytes + " bytes");
    }
  }
  return { root, files, bytes };
}
