import { readdir, readFile } from "node:fs/promises";
import { resolve, join, basename, extname } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { loadViews } from "./views.js";
import { createProjectFilmBlocks } from "./project-film.js";

const validName = /^[a-z][A-Za-z0-9-]{0,47}$/;
const supportedHooks = new Set(["beforeBuild", "afterParse", "beforeRender", "afterRenderHtml", "afterBuild"]);

export async function loadSiteComponents(config, cwd, theme) {
  const state = { generators: new Map(), blocks: Object.assign(Object.create(null), createProjectFilmBlocks()), filters: new Map(), injections: [], assets: [], stamp: createHash("sha256") };
  const api = Object.freeze({
    addGenerator(name, fn) {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(name) || typeof fn !== "function") throw new Error(`Invalid site generator: ${name}`);
      if (state.generators.has(name)) throw new Error(`Duplicate site generator: ${name}`);
      state.generators.set(name, fn);
    },
    addComponent(name, definition) {
      if (!/^[a-z][a-z0-9-]{0,40}$/.test(name) || !definition || typeof definition.render !== "function") throw new Error(`Invalid site component: ${name}`);
      if (Object.hasOwn(state.blocks, name)) throw new Error(`Duplicate site component: ${name}`);
      if (definition.attributes !== undefined && (!definition.attributes || typeof definition.attributes !== "object" || Array.isArray(definition.attributes))) throw new Error(`Component "${name}" attributes must be an object`);
      if (definition.selfClosing !== undefined && typeof definition.selfClosing !== "boolean") throw new Error(`Component "${name}" selfClosing must be true or false`);
      state.blocks[name] = definition;
    },
    addFilter(hook, fn) {
      if (!supportedHooks.has(hook) || typeof fn !== "function") throw new Error(`Invalid component filter: ${hook}`);
      const list = state.filters.get(hook) || [];
      list.push(fn);
      state.filters.set(hook, list);
    },
    async readData(path) {
      const source = await readFile(path instanceof URL ? path : resolve(cwd, path), "utf8");
      state.stamp.update(source);
      return JSON.parse(source.replace(/^\uFEFF/, ""));
    },
    addHelper(name, fn) {
      if (!validName.test(name) || typeof fn !== "function") throw new Error(`Invalid site template helper: ${name}`);
      if (Object.hasOwn(theme.helpers, name)) throw new Error(`Duplicate site template helper: ${name}`);
      theme.helpers[name] = fn;
    },
    inject(slot, fn, options = {}) { if (!["head_end", "body_end"].includes(slot) || typeof fn !== "function") throw new Error(`Invalid site injection slot: ${slot}`); state.injections.push({ slot, fn, options }); },
    addAsset(asset) {
      if (!asset || (typeof asset.path !== "string" && !(asset.path instanceof URL)) || !["css", "js"].includes(asset.type)) {
        throw new Error("Component assets need { path, type: css|js }");
      }
      if (asset.component !== undefined && !/^[a-z][a-z0-9-]{0,40}$/.test(asset.component)) throw new Error("Invalid asset component name");
      if (asset.routes !== undefined && (!Array.isArray(asset.routes) || asset.routes.some((route) => typeof route !== "string" || !(route === "/" || (route.startsWith("/") && route.endsWith("/") && !route.includes("..") && !route.includes("?") && !route.includes("#") && !route.includes("\\") && !/\s/.test(route)))))) {
        throw new Error("Component asset routes must be absolute, canonical site paths");
      }
      state.assets.push(asset);
    }
  });

  state.renderView = await loadViews(cwd, state);
  await theme.registerComponents?.(api);

  const configured = config.components.load ?? [];
  const localDir = join(cwd, "components");
  let localFiles = [];
  try { localFiles = (await readdir(localDir, { withFileTypes: true })).filter((entry) => entry.isFile() && /\.(?:m?js)$/.test(entry.name)).map((entry) => join(localDir, entry.name)); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (!Array.isArray(configured)) throw new Error("components.load must be an array");
  localFiles.sort();
  const requireFromSite = createRequire(join(cwd, "package.json"));
  const seen = new Set();
  const load = async (spec, options = {}) => {
    let moduleUrl;
    if (spec.startsWith(".") || spec.startsWith("/") || /^[A-Za-z]:[\\/]/.test(spec)) moduleUrl = pathToFileURL(resolve(cwd, spec)).href;
    else moduleUrl = pathToFileURL(requireFromSite.resolve(spec)).href;
    if (seen.has(moduleUrl)) return;
    seen.add(moduleUrl);
    const source = await readFile(new URL(moduleUrl));
    state.stamp.update(moduleUrl);
    state.stamp.update(source);
    state.stamp.update(JSON.stringify(options));
    const versionedUrl = new URL(moduleUrl);
    versionedUrl.searchParams.set("v", createHash("sha256").update(source).digest("hex"));
    const mod = await import(versionedUrl.href);
    const register = mod.register || mod.default?.register;
    if (typeof register !== "function") throw new Error(`Component ${spec} must export register(api, options)`);
    await register(api, options);
  };
  for (const entry of configured) {
    const spec = typeof entry === "string" ? entry : entry?.name;
    if (typeof spec !== "string") throw new Error("components.load entries must be module names or { name, options }");
    await load(spec, typeof entry === "object" ? entry.options || {} : {});
  }
  for (const file of localFiles) {
    const settings = config.components[basename(file, extname(file))];
    if (settings !== false && settings?.enabled !== false) await load(file, settings || {});
  }

  return {
    ...state,
    stamp: state.stamp.digest("hex"),
    async run(hook, value, context) {
      let current = value;
      for (const fn of state.filters.get(hook) || []) {
        const next = await fn(current, context);
        if (next !== undefined) current = next;
      }
      return current;
    },
    async runGenerators(context) {
      const output = [];
      for (const [name, fn] of state.generators) {
        const generated = await fn({ ...context, api });
        if (generated == null) continue;
        if (!Array.isArray(generated)) throw new Error(`Generator "${name}" must return an array`);
        for (const page of generated) {
          if (!page || typeof page !== "object" || typeof page.url !== "string" || typeof page.layout !== "string") throw new Error(`Generator "${name}" returned an invalid page`);
          output.push(page);
        }
      }
      return output;
    }
  };
}
