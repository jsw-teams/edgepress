import { lstat, mkdir, mkdtemp, readdir, realpath, rename, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const missing = error => {
  if (error.code !== "ENOENT") throw error;
  return null;
};

function contains(parent, path) {
  const part = relative(parent, path);
  return !isAbsolute(part) && part !== ".." && !part.startsWith(".." + sep);
}

// Resolve even a missing leaf through its nearest existing ancestor. Comparing only
// the configured strings misses links in a parent directory and Windows junctions.
async function physical(path) {
  const found = await realpath(path).catch(missing);
  if (found) return found;
  if (dirname(path) === path) throw new Error("Missing filesystem root: " + path);
  return join(await physical(dirname(path)), basename(path));
}

export async function checkBuildPaths(root, outputDir, cacheDir, sources) {
  for (const directory of [outputDir, cacheDir]) {
    const info = await lstat(directory).catch(missing);
    if (info && (!info.isDirectory() || info.isSymbolicLink())) {
      throw new Error("Build path must be a real directory: " + directory);
    }
  }
  const [project, out, cache, ...inputs] = await Promise.all([
    root, outputDir, cacheDir, ...sources,
    ...[".git", ".github", "node_modules", "src", "components", "scripts", "tests"].map(name => resolve(root, name))
  ].map(physical));
  if (contains(out, project) || contains(cache, project)) {
    throw new Error("Build output and cache must not contain the project root");
  }
  const overlap = (left, right) => contains(left, right) || contains(right, left);
  if (overlap(out, cache) || inputs.some(input => overlap(input, out) || overlap(input, cache))) {
    throw new Error("Build output directory overlaps a source or cache directory: " + outputDir);
  }
  const entries = await readdir(outputDir).catch(missing);
  if (entries?.length && !(entries.includes("index.html") && entries.includes("assets") &&
      (entries.includes("media-metadata.json") || entries.includes("404.html")))) {
    throw new Error("Refusing to replace a non-empty directory without a previous EdgePress build: " + outputDir);
  }
}

const building = new Set();

// Work in a sibling so the final renames cannot cross volumes. A failed parse,
// generator, asset copy or afterBuild hook never exposes a half-written release.
export async function stageOutput(outputDir, produce) {
  await mkdir(dirname(outputDir), { recursive: true });
  const target = await physical(outputDir);
  if (building.has(target)) throw new Error("A build is already writing " + outputDir);
  building.add(target);
  let stage;
  let keepBackup = false;
  try {
    stage = await mkdtemp(join(dirname(target), ".edgepress-release-"));
    const next = join(stage, "next");
    const previous = join(stage, "previous");
    await mkdir(next);
    const result = await produce(next);
    const existing = await lstat(target).catch(missing);
    if (existing) {
      if (!existing.isDirectory() || existing.isSymbolicLink()) throw new Error("Output changed during build");
      await rename(target, previous);
    }
    try {
      await rename(next, target);
    } catch (error) {
      if (existing) {
        try { await rename(previous, target); }
        catch (restoreError) {
          keepBackup = true;
          throw new AggregateError([error, restoreError], "Could not restore the previous release at " + previous);
        }
      }
      throw error;
    }
    return { ...result, outputDir };
  } finally {
    building.delete(target);
    if (stage && !keepBackup && dirname(stage) === dirname(target) && basename(stage).startsWith(".edgepress-release-")) {
      await rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
