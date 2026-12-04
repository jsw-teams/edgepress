import { createHash } from "node:crypto";
import { consentMessages, pluginMessages, localeFamily } from "../i18n.js";

const OPTIONAL_CATEGORIES = new Set(["preferences", "analytics", "targetedAds", "saleShare"]);
const SERVICE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function localized(value, language, fallbackLanguage) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const candidates = [
    value[language], value[localeFamily(language)], value.default,
    value[fallbackLanguage], value[localeFamily(fallbackLanguage)]
  ];
  return String(candidates.find((candidate) => typeof candidate === "string" && candidate.trim()) || "").trim();
}

function categoryFor(value, id) {
  const category = String(value || "");
  if (category === "marketing") return "targetedAds";
  if (category === "essential" || OPTIONAL_CATEGORIES.has(category)) return category;
  throw new Error(`Consent entry "${id}" needs a valid category`);
}

function requiredText(value, field, id, language) {
  if (!localized(value, language, language)) throw new Error(`Consent entry "${id}" needs ${field} in the site language (${language})`);
}

function normalizeService(value, index, language) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Consent service ${index + 1} must be an object`);
  const id = String(value.id || "");
  if (!SERVICE_ID.test(id) || id === "edgepress-consent-storage") throw new Error(`Consent service ${index + 1} needs a unique id`);
  const category = categoryFor(value.category, id);
  if (category === "essential") throw new Error(`Consent service "${id}" cannot load as an always-on service`);
  let url;
  try { url = new URL(String(value.src || "")); } catch { throw new Error(`Consent service "${id}" needs an HTTPS script URL`); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error(`Consent service "${id}" needs an HTTPS script URL`);
  requiredText(value.title, "a title", id, language);
  requiredText(value.provider, "a provider", id, language);
  requiredText(value.purpose || value.description, "a purpose", id, language);
  return { ...value, id, category, src: url.href, purpose: value.purpose || value.description };
}

function normalizeDisclosure(value, index, language) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Consent disclosure ${index + 1} must be an object`);
  const id = String(value.id || "");
  if (!SERVICE_ID.test(id)) throw new Error(`Consent disclosure ${index + 1} needs a valid id`);
  const category = categoryFor(value.category, id);
  if (category === "essential") {
    return { ...value, id, category, title: value.title || id, provider: value.provider || "", purpose: value.purpose || "" };
  }
  requiredText(value.title, "a title", id, language);
  requiredText(value.provider, "a provider", id, language);
  requiredText(value.purpose, "a purpose", id, language);
  return { ...value, id, category };
}

function localizeEntry(entry, language, fallbackLanguage) {
  return {
    ...entry,
    title: localized(entry.title, language, fallbackLanguage),
    provider: localized(entry.provider, language, fallbackLanguage),
    purpose: localized(entry.purpose, language, fallbackLanguage),
    ...(entry.storage ? { storage: localized(entry.storage, language, fallbackLanguage) } : {})
  };
}

export function createConsentPlugin(config = {}) {
  const source = config.plugins?.consent ?? config.privacy?.consent ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const fallbackLanguage = String(config.site?.language || config.i18n?.defaultLanguage || "en");
  const version = Number.isSafeInteger(Number(settings.version)) && Number(settings.version) > 0 ? Number(settings.version) : 1;
  const expiryDays = Number.isFinite(Number(settings.expiryDays)) ? Math.max(1, Math.min(730, Number(settings.expiryDays))) : 180;
  const siteId = String(config.site?.url || config.site?.title || "site");
  const requested = source?.enabled === true;
  const services = requested ? (Array.isArray(settings.services) ? settings.services : []).map((item, index) => normalizeService(item, index, fallbackLanguage)) : [];
  const disclosures = requested ? (Array.isArray(settings.disclosures) ? settings.disclosures : []).map((item, index) => normalizeDisclosure(item, index, fallbackLanguage)) : [];
  const configuredOptional = [...services, ...disclosures].some((entry) => OPTIONAL_CATEGORIES.has(entry.category));
  const enabled = requested && configuredOptional;
  const policyHash = enabled
    ? createHash("sha256").update(JSON.stringify({ services, disclosures })).digest("hex").slice(0, 16)
    : "";

  return {
    name: "consent",
    enabled,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, iconsUrl = "") {
      const messages = pluginMessages(consentMessages, language);
      return {
        ...messages,
        siteId,
        iconsUrl,
        version,
        policyHash,
        expiryDays,
        showBanner: settings.showBanner !== false,
        intro: localized(settings.message, language, fallbackLanguage) || messages.intro,
        banner: localized(settings.banner, language, fallbackLanguage) || messages.banner,
        services: services.map((item) => localizeEntry(item, language, fallbackLanguage)),
        disclosures: disclosures.map((item) => localizeEntry(item, language, fallbackLanguage))
      };
    },
    noScriptMessage(language) {
      return pluginMessages(consentMessages, language).noScript;
    }
  };
}
