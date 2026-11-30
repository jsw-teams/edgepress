import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export const SITE_LAYOUT_FILE = "site.layout.json";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function canonicalLanguage(value) {
  try { return Intl.getCanonicalLocales(String(value || ""))[0] || ""; }
  catch { return ""; }
}

function localized(value, language, fallback) {
  if (Array.isArray(value) || typeof value === "string") return value;
  if (!isRecord(value)) return fallback;
  const tag = canonicalLanguage(language);
  const short = tag.split("-")[0];
  return value[tag] ?? value[tag.toLowerCase()] ?? value[short] ?? value.default ?? fallback;
}

function languageList(config, additional = []) {
  const labels = config.i18n?.languageNames || {};
  const navigation = isRecord(config.navigation) ? Object.keys(config.navigation).filter((key) => key.toLowerCase() !== "default") : [];
  const footer = isRecord(config.site?.footer) ? Object.keys(config.site.footer).filter((key) => key.toLowerCase() !== "default") : [];
  const brand = isRecord(config.site?.headerLabel) ? Object.keys(config.site.headerLabel).filter((key) => key.toLowerCase() !== "default") : [];
  const footerLinks = isRecord(config.site?.footerLinks) ? Object.keys(config.site.footerLinks).filter((key) => key.toLowerCase() !== "default") : [];
  const footerMarkup = isRecord(config.site?.footerHtml) ? Object.keys(config.site.footerHtml).filter((key) => key.toLowerCase() !== "default") : [];
  const candidates = [
    ...Object.keys(isRecord(labels) ? labels : {}),
    ...navigation,
    ...footer,
    ...brand,
    ...footerLinks,
    ...footerMarkup,
    ...additional.filter((key) => String(key).toLowerCase() !== "default"),
    config.i18n?.defaultLanguage,
    config.site?.defaultLanguage,
    config.site?.language,
    "en"
  ];
  const unique = new Map();
  for (const item of candidates) {
    const tag = canonicalLanguage(item);
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
  }
  return [...unique.values()];
}

function valueForLocale(map, language, fallback) {
  const found = localized(map, language, fallback);
  return found === undefined || found === null ? fallback : found;
}

function decodeHtmlText(value) {
  return String(value || "").replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    if (lower === "nbsp") return " ";
    const code = lower.startsWith("#x") ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    try { return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match; }
    catch { return match; }
  });
}

function legacyFooterParts(html) {
  const links = [];
  const withoutAnchors = String(html || "").replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_match, attributes, content) => {
    const href = String(attributes).match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const label = decodeHtmlText(String(content).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
    const url = decodeHtmlText(href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim();
    if (!label || !url) return label || " ";
    try {
      links.push({ label, url: normalizeLinkUrl(url) });
      return " ";
    } catch {
      return label;
    }
  });
  const text = decodeHtmlText(withoutAnchors
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/(?:p|div|li|section|nav|br)\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")).trim();
  return { text, links };
}

function removeLinkedLabels(text, links) {
  let result = String(text || "");
  for (const link of links) {
    const label = String(link?.label || "").trim();
    if (!label) continue;
    const pattern = label.split(/\s+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\u00a0]*");
    result = result.replace(new RegExp(pattern, "gu"), " ");
  }
  return result.replace(/[ \t\u00a0]{2,}/g, " ").replace(/ *\n */g, "\n").trim();
}

function existingLocale(locales, language) {
  if (!isRecord(locales)) return null;
  const target = canonicalLanguage(language).toLowerCase();
  const key = Object.keys(locales).find((item) => canonicalLanguage(item).toLowerCase() === target);
  return key ? locales[key] : null;
}

function normalizeLinkUrl(input) {
  const value = String(input || "").trim();
  if (!value || value.length > 2048 || /[\u0000-\u0020\\]/.test(value)) throw new Error("Site links need a valid URL.");
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (value.startsWith("#")) return value;
  if (/^mailto:/i.test(value) || /^tel:/i.test(value)) return value;
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && url.hostname && !url.username && !url.password) return url.href;
  } catch {}
  throw new Error("Site links must use a site path, HTTP(S), mailto, or tel URL.");
}

function normalizeLinks(value, fallback = []) {
  const source = Array.isArray(value) ? value : fallback;
  if (!Array.isArray(source)) return [];
  if (source.length > 40) throw new Error("A site region can contain at most 40 links.");
  const links = [];
  for (const item of source) {
    if (!isRecord(item)) continue;
    const label = String(item.label || "").trim().slice(0, 120);
    const rawUrl = String(item.url || "").trim();
    if (!label && !rawUrl) continue;
    if (!label || !rawUrl) throw new Error("Each site link needs both text and a URL.");
    links.push({ label, url: normalizeLinkUrl(rawUrl) });
  }
  return links;
}

function baseLocale(config, stored, language) {
  const saved = existingLocale(stored?.locales, language);
  const legacyFooter = legacyFooterParts(valueForLocale(config.site?.footerHtml, language, ""));
  const navigation = valueForLocale(config.navigation, language, []);
  const headerLabel = valueForLocale(config.site?.headerLabel, language, valueForLocale(config.site?.header?.brandLabel, language, config.site?.title || "Site"));
  const configuredFooter = valueForLocale(config.site?.footer, language, "");
  const footerText = removeLinkedLabels(configuredFooter || legacyFooter.text, legacyFooter.links);
  const configuredFooterLinks = valueForLocale(config.site?.footerLinks, language, []);
  const footerLinks = [...(Array.isArray(configuredFooterLinks) ? configuredFooterLinks : []), ...legacyFooter.links];
  return {
    header: {
      brandLabel: saved?.header?.brandLabel ?? headerLabel,
      navigation: saved?.header?.navigation ?? navigation
    },
    footer: {
      text: saved?.footer?.text ?? footerText,
      links: saved?.footer?.links ?? footerLinks
    }
  };
}

function validateLayout(input, config) {
  if (!isRecord(input) || !isRecord(input.locales)) throw new Error("Site layout data is invalid.");
  const configured = languageList(config, Object.keys(input.locales));
  for (const tag of Object.keys(input.locales)) {
    const canonical = canonicalLanguage(tag);
    if (!canonical || tag.toLowerCase() === "default") throw new Error(`Unsupported site language: ${tag}`);
  }
  const locales = {};
  for (const language of configured) {
    const base = baseLocale(config, null, language);
    const source = existingLocale(input.locales, language) || {};
    const header = isRecord(source.header) ? source.header : {};
    const footer = isRecord(source.footer) ? source.footer : {};
    const brandLabel = String(header.brandLabel ?? base.header.brandLabel ?? "").trim().slice(0, 120);
    const text = String(footer.text ?? base.footer.text ?? "").trim().slice(0, 4000);
    locales[language] = {
      header: {
        brandLabel: brandLabel || String(config.site?.title || "Site").slice(0, 120),
        navigation: normalizeLinks(header.navigation, normalizeLinks(base.header.navigation))
      },
      footer: {
        text,
        links: normalizeLinks(footer.links, normalizeLinks(base.footer.links))
      }
    };
  }
  return { locales };
}

async function readStoredLayout(cwd) {
  const path = resolve(cwd, SITE_LAYOUT_FILE);
  try {
    const source = await readFile(path, "utf8");
    if (Buffer.byteLength(source, "utf8") > 512 * 1024) throw new Error(`${SITE_LAYOUT_FILE} is larger than 512 KiB.`);
    const data = JSON.parse(source);
    if (!isRecord(data)) throw new Error(`${SITE_LAYOUT_FILE} must contain a JSON object.`);
    return data;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function siteLayoutForEditor(config, cwd) {
  const stored = await readStoredLayout(cwd);
  const layout = validateLayout(stored || { locales: {} }, config);
  const labels = config.i18n?.languageNames || {};
  const languages = Object.keys(layout.locales).map((tag) => ({ tag, label: valueForLocale(labels, tag, tag) }));
  return { languages, locales: layout.locales };
}

export function normalizeSiteLayoutForSave(input, config) {
  return validateLayout(input, config);
}

export async function withSiteLayout(config, cwd) {
  const stored = await readStoredLayout(cwd);
  if (!stored) return config;
  const layout = validateLayout(stored, config);
  const navigation = {};
  const brandLabel = {};
  const footer = {};
  const footerLinks = {};
  for (const [language, content] of Object.entries(layout.locales)) {
    navigation[language] = content.header.navigation;
    brandLabel[language] = content.header.brandLabel;
    footer[language] = content.footer.text;
    footerLinks[language] = content.footer.links;
  }
  return {
    ...config,
    navigation,
    site: { ...config.site, headerLabel: brandLabel, footer, footerLinks, footerHtml: "", siteLayoutManaged: true }
  };
}
