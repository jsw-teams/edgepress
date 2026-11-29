import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const PLUGIN_NAMES = ["search", "consent", "rss", "sitemap", "toc", "dataSaver"];
const isRecord = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));

export async function withPluginSettings(config, cwd) {
  let overrides;
  const settingsPath = resolve(cwd, "site.plugins.json");
  try {
    const info = await stat(settingsPath);
    if (info.size > 64 * 1024) throw new Error("site.plugins.json is larger than 64 KiB");
    overrides = JSON.parse(await readFile(settingsPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return config;
    throw new Error(`Cannot read site plugin settings (${error.message})`);
  }
  if (!isRecord(overrides)) throw new Error("site.plugins.json must contain an object");
  for (const name of Object.keys(overrides)) {
    if (!PLUGIN_NAMES.includes(name) || !isRecord(overrides[name])) throw new Error(`Invalid site plugin settings: ${name}`);
  }
  const plugins = { ...(config.plugins || {}) };
  for (const name of PLUGIN_NAMES) {
    if (!Object.hasOwn(overrides, name)) continue;
    const base = plugins[name] || (name === "consent" ? config.privacy?.consent : name === "dataSaver" ? config.privacy?.dataSaver : name === "search" ? config.site?.search : null) || {};
    plugins[name] = { ...base, ...overrides[name] };
  }
  const site = overrides.search
    ? { ...config.site, search: { ...(config.site?.search || {}), ...overrides.search } }
    : config.site;
  return { ...config, site, plugins };
}
