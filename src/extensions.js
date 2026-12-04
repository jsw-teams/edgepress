import { stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { registerElementType } from "./blocks.js";

const registrations = new Map();

/** Load trusted project extensions. Markdown and content data are never executed. */
export async function loadSiteExtensions(config, cwd = process.cwd()) {
  const configured = config.site?.extensions ?? config.extensions ?? [];
  if (!Array.isArray(configured)) throw new Error("site.extensions must be an array of trusted JavaScript module paths");
  const root = resolve(cwd);
  const requireFromProject = createRequire(resolve(root, "package.json"));
  const requested = new Set();
  const signatures = [];
  for (const value of configured) {
    if (typeof value !== "string" || !value.trim()) throw new Error("site.extensions entries must be non-empty file paths");
    const specifier = value.trim();
    const packageSpecifier = !specifier.startsWith(".") && !isAbsolute(specifier);
    let file;
    try { file = packageSpecifier ? requireFromProject.resolve(specifier) : resolve(root, specifier); }
    catch (error) { throw new Error(`Site extension could not be resolved: ${specifier} (${error.message})`); }
    if (!packageSpecifier) {
      const fromRoot = relative(root, file);
      if (isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(`..${sep}`)) {
        throw new Error(`Project-local site extension must remain inside the project: ${specifier}`);
      }
    }
    requested.add(file);
  }

  for (const [file, entry] of registrations) {
    if (!requested.has(file)) {
      for (const cleanup of entry.cleanups) cleanup();
      registrations.delete(file);
    }
  }

  for (const file of requested) {
    const info = await stat(file).catch((error) => {
      if (error.code === "ENOENT") throw new Error(`Site extension not found: ${file}`);
      throw error;
    });
    const modified = `${info.mtimeMs}:${info.size}`;
    signatures.push(`${file}:${modified}`);
    if (registrations.get(file)?.modified === modified) continue;
    const previous = registrations.get(file);
    if (previous) for (const cleanup of previous.cleanups) cleanup();
    const moduleUrl = pathToFileURL(file);
    moduleUrl.searchParams.set("edgepress-modified", String(info.mtimeMs));
    const extension = await import(moduleUrl.href);
    const register = extension.registerEdgePress || extension.default?.registerEdgePress || extension.default;
    if (typeof register !== "function") throw new Error(`Site extension must export a registration function: ${file}`);
    const result = await register({ registerElementType });
    const cleanups = typeof result === "function" ? [result] : Array.isArray(result) ? result.filter((value) => typeof value === "function") : [];
    registrations.set(file, { modified, cleanups });
  }
  return signatures.join("\n");
}
