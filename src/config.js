/**
 * EdgePress Site Configuration Validator & Normalizer
 * Catches configuration mistakes early with clear, actionable diagnostics.
 */

export function validateSiteConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("EdgePress configuration must export a plain object.");
  }
  if (!config.site || typeof config.site !== "object" || Array.isArray(config.site)) {
    throw new Error("EdgePress configuration requires a site object (e.g. { site: { title, url, language } }).");
  }
  if (config.site.title !== undefined && typeof config.site.title !== "string") {
    throw new Error("site.title must be a string.");
  }
  if (config.site.url !== undefined && config.site.url !== "") {
    if (typeof config.site.url !== "string") throw new Error("site.url must be a string URL.");
    try {
      const parsed = new URL(config.site.url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("protocol");
    } catch {
      throw new Error(`site.url must be a valid http(s) origin: ${String(config.site.url)}`);
    }
  }
  if (config.theme !== undefined && (typeof config.theme !== "object" || config.theme === null || Array.isArray(config.theme))) {
    throw new Error("theme must be an object (e.g. { name: 'canvas', design: { ... } }).");
  }
  if (config.build !== undefined && (typeof config.build !== "object" || config.build === null || Array.isArray(config.build))) {
    throw new Error("build must be an object.");
  }
  if (config.build?.concurrency !== undefined) {
    const c = Number(config.build.concurrency);
    if (!Number.isInteger(c) || c < 1 || c > 64) {
      throw new Error("build.concurrency must be an integer between 1 and 64.");
    }
  }
  if (config.components !== undefined && (typeof config.components !== "object" || config.components === null || Array.isArray(config.components))) {
    throw new Error("components must be an object.");
  }
  return config;
}
