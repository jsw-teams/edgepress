import { assertSafeUrl } from "./html.js";

import { validateTransport, validateRecording } from "./components/media.js";

export function validateLanguage(tag, field = "language") {
  if (typeof tag !== "string" || !/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(tag) || tag.length > 64) {
    throw new Error(field + " must be a language tag");
  }
  try { Intl.getCanonicalLocales(tag); }
  catch { throw new Error(field + " must be a language tag"); }
  return tag;
}

function validateLinks(links, field) {
  if (links === undefined) return;
  if (links && typeof links === "object" && !Array.isArray(links)) {
    for (const [key, items] of Object.entries(links)) {
      if (!Array.isArray(items)) throw new Error(field + "." + key + " must be an array");
      validateLinks(items, field + "." + key);
    }
    return;
  }
  if (!Array.isArray(links)) throw new Error(field + " must contain links");
  for (const [index, link] of links.entries()) {
    const labels = link?.label && typeof link.label === "object" && !Array.isArray(link.label)
      ? Object.values(link.label) : [link?.label];
    if (link?.localized !== undefined && typeof link.localized !== "boolean") throw new Error(field + "[" + index + "].localized must be boolean");
    if (!labels.length || labels.some(label => typeof label !== "string" || !label.trim()) || typeof link.url !== "string" || !link.url.trim()) {
      throw new Error(field + "[" + index + "] needs label and url");
    }
    assertSafeUrl("a", "href", link.url);
    if (link.localized && !/^(?:https?:\/\/[^/]+)?\/(?!\/)/i.test(link.url)) throw new Error("Localized links need a root-relative path or an HTTP(S) URL with a path");
  }
}

function checkMedia(music) {
  if (!music?.enabled) return;
  validateTransport(music, true);
  if (music.launcher !== undefined && !["dock","header","inline"].includes(music.launcher)) throw new Error("Invalid music.launcher");
  if (music.collapsed !== undefined && typeof music.collapsed !== "boolean") throw new Error("music.collapsed must be boolean");
  if (music.collapsible !== undefined && typeof music.collapsible !== "boolean") throw new Error("music.collapsible must be boolean");
  if (music.interactive !== undefined && typeof music.interactive !== "boolean") throw new Error("music.interactive must be boolean");
  if (music.cover) assertSafeUrl("img", "src", music.cover);
  if (music.volume !== undefined && (!Number.isFinite(music.volume) || music.volume < 0 || music.volume > 100)) {
    throw new Error("components.music.volume must be between 0 and 100");
  }
  if (!music.tracks || typeof music.tracks !== "object" || !Object.keys(music.tracks).length) {
    throw new Error("components.music.tracks must contain at least one track");
  }
  for (const [key, track] of Object.entries(music.tracks)) {
    if (typeof track?.src !== "string" || !track.src.trim()) throw new Error("Missing music source for " + key);
    assertSafeUrl("audio", "src", track.src);
    if (typeof track.title !== "string" || !track.title.trim()) throw new Error("Missing music title for " + key);
    validateRecording(track);
    if (track.cover) assertSafeUrl("img", "src", track.cover);
  }
}

function checkDataSaver(dataSaver, field = "theme.dataSaver") {
  if (dataSaver === undefined || dataSaver === null || typeof dataSaver === "boolean") return;
  if (typeof dataSaver !== "object" || Array.isArray(dataSaver)) throw new Error(field + " must be a boolean or object.");
  if (dataSaver.enabled !== undefined && typeof dataSaver.enabled !== "boolean") throw new Error(field + ".enabled must be boolean");
  if (dataSaver.toggle !== undefined && typeof dataSaver.toggle !== "boolean") throw new Error(field + ".toggle must be boolean");
  if (dataSaver.mode !== undefined && !["auto", "manual"].includes(dataSaver.mode)) throw new Error(field + ".mode must be auto or manual");
  if (dataSaver.slowAfterMs !== undefined && (!Number.isFinite(dataSaver.slowAfterMs) || dataSaver.slowAfterMs < 500 || dataSaver.slowAfterMs > 15000)) {
    throw new Error(field + ".slowAfterMs must be between 500 and 15000");
  }
  const allowedTargets = new Set(["image", "video", "audio", "music", "spatial", "document", "sponsor"]);
  if (dataSaver.targets !== undefined) {
    if (!Array.isArray(dataSaver.targets) || dataSaver.targets.some((item) => !allowedTargets.has(String(item)))) {
      throw new Error(field + ".targets must contain valid multimedia kinds");
    }
  }
}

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
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") throw new Error("protocol");
    } catch {
      throw new Error(`site.url must be a valid http(s) origin: ${String(config.site.url)}`);
    }
  }
  if (config.theme !== undefined && (typeof config.theme !== "object" || config.theme === null || Array.isArray(config.theme))) {
    throw new Error("theme must be an object (e.g. { name: 'canvas', design: { ... } }).");
  }
  if (config.theme?.contexts !== undefined) {
    const contexts = config.theme.contexts;
    if (!contexts || typeof contexts !== "object" || Array.isArray(contexts) || Object.keys(contexts).some(key => !["home", "page", "post", "archive"].includes(key))) {
      throw new Error("theme.contexts accepts home, page, post and archive designs");
    }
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
  for (const [field, value] of Object.entries({
    "site.language": config.site.language,
    "site.defaultLanguage": config.site.defaultLanguage,
    "i18n.defaultLanguage": config.i18n?.defaultLanguage
  })) if (value !== undefined) validateLanguage(value, field);
  for (const key of ["contentDir", "pagesDir", "themesDir", "cacheDir", "outputDir", "staticDir", "assetsDir"]) {
    const path = config.build?.[key];
    if (path == null) continue;
    if (typeof path !== "string" || !path.trim() || path.includes("\0")) throw new Error("Invalid build." + key);
  }
  for (const field of ["minifyCss", "minifyJs", "incremental", "spatialByPage", "autoCropImages"]) {
    if (config.build?.[field] !== undefined && typeof config.build[field] !== "boolean") throw new Error("build." + field + " must be boolean");
  }
  for (const [key, value] of Object.entries(config.components || {})) {
    if (value?.enabled !== undefined && typeof value.enabled !== "boolean") throw new Error("components." + key + ".enabled must be boolean");
  }
  checkDataSaver(config.theme?.dataSaver, "theme.dataSaver");
  checkDataSaver(config.components?.dataSaver, "components.dataSaver");
  validateLinks(config.navigation, "navigation");
  validateLinks(config.site.footerLinks, "site.footerLinks");
  for (const key of ["logo", "faviconImage"]) if (config.site[key]) assertSafeUrl("img", "src", config.site[key]);
  checkMedia(config.components?.music);
  return config;
}
