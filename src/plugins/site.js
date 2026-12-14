import { readdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const validName = /^[a-z][A-Za-z0-9-]{0,47}$/;
const supportedHooks = new Set(["beforeBuild", "afterParse", "beforeRender", "afterRenderHtml", "afterBuild"]);
const hookAliases = { before_post_render: "beforeRender", after_post_render: "afterParse", "after_render:html": "afterRenderHtml" };

export async function loadSiteExtensions(config, cwd, theme) {
  const state = { generators: new Map(), blocks: {}, filters: new Map(), injections: [], assets: [], stamp: createHash("sha256") };
  const api = Object.freeze({
    addGenerator(name, fn) { if (!/^[a-z][a-z0-9-]{0,47}$/.test(name) || typeof fn !== "function") throw new Error(`Invalid site generator: ${name}`); state.generators.set(name, fn); },
    addBlock(name, definition) {
      if (!/^[a-z][a-z0-9-]{0,40}$/.test(name) || !definition || typeof definition.render !== "function") throw new Error(`Invalid site Markdoc component: ${name}`);
      if (definition.attributes !== undefined && (!definition.attributes || typeof definition.attributes !== "object" || Array.isArray(definition.attributes))) throw new Error(`Markdoc component "${name}" attributes must be an object`);
      if (definition.selfClosing !== undefined && typeof definition.selfClosing !== "boolean") throw new Error(`Markdoc component "${name}" selfClosing must be true or false`);
      state.blocks[name] = definition;
    },
    addFilter(hook, fn) { const name = hookAliases[hook] || hook; if (!supportedHooks.has(name) || typeof fn !== "function") throw new Error(`Invalid site plugin filter: ${hook}`); const list = state.filters.get(name) || []; list.push(fn); state.filters.set(name, list); },
    addHelper(name, fn) { if (!validName.test(name) || typeof fn !== "function") throw new Error(`Invalid site template helper: ${name}`); theme.helpers[name] = fn; },
    inject(slot, fn, options = {}) { if (!["head_end", "body_end"].includes(slot) || typeof fn !== "function") throw new Error(`Invalid site injection slot: ${slot}`); state.injections.push({ slot, fn, options }); },
    addAsset(asset) { if (!asset || typeof asset !== "object" || typeof asset.path !== "string" || !["css", "js"].includes(asset.type)) throw new Error("Site assets need { path, type: css|js }"); state.assets.push(asset); }
  });

  await theme.registerPlugins?.(api);

  const configured = Array.isArray(config.plugins) ? config.plugins : [];
  const localDir = join(cwd, "plugins");
  let localFiles = [];
  try { localFiles = (await readdir(localDir, { withFileTypes: true })).filter((entry) => entry.isFile() && entry.name.endsWith(".js")).map((entry) => join(localDir, entry.name)); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const requireFromSite = createRequire(join(cwd, "package.json"));
  const seen = new Set();
  const load = async (spec, options = {}) => {
    let moduleUrl;
    if (spec.startsWith(".") || spec.startsWith("/") || /^[A-Za-z]:[\\/]/.test(spec)) moduleUrl = pathToFileURL(resolve(cwd, spec)).href;
    else moduleUrl = pathToFileURL(requireFromSite.resolve(spec)).href;
    if (seen.has(moduleUrl)) return;
    seen.add(moduleUrl);
    state.stamp.update(await readFile(new URL(moduleUrl)));
    state.stamp.update(JSON.stringify(options));
    const mod = await import(moduleUrl);
    const register = mod.register || mod.default?.register;
    if (typeof register !== "function") throw new Error(`Site plugin ${spec} must export register(api, options)`);
    await register(api, options);
  };
  for (const entry of configured) {
    const spec = typeof entry === "string" ? entry : entry?.name;
    if (typeof spec !== "string") throw new Error("site.config.js plugins entries must be module names or { name, options }");
    await load(spec, typeof entry === "object" ? entry.options || {} : {});
  }
  for (const file of localFiles) await load(file);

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
