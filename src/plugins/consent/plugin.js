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

// Preserve the declared mechanism, but translate standard browser terms before rendering.
const STORAGE_METHODS = new Map(Object.entries({
  localstorage: "browser",
  "local storage": "browser",
  "browser storage": "browser",
  indexeddb: "browser",
  "indexed db": "browser",
  sessionstorage: "session",
  "session storage": "session",
  cookie: "cookie",
  cookies: "cookie",
  "http cookie": "cookie",
  "http cookies": "cookie",
  "first-party cookie": "firstCookie",
  "first-party cookies": "firstCookie",
  "third-party cookie": "partnerCookie",
  "third-party cookies": "partnerCookie",
  memory: "memory",
  "in-memory": "memory",
  server: "server",
  "server-side": "server",
  none: "none"
}));

function describeStorage(value, messages) {
  const parts = value.split(/\s*[,;/+、，；|]\s*/u);
  const descriptions = parts.map((part) => {
    const named = /^([^（(]+?)\s*([（(].*[）)])?$/u.exec(part.trim());
    const alias = named && STORAGE_METHODS.get(named[1].replaceAll("_", " ").trim().toLowerCase());
    const description = alias && messages.storageMethods[alias];
    return description && named[2] ? description + " " + named[2] : description;
  });
  if (descriptions.length && descriptions.every(Boolean)) return [...new Set(descriptions)].join(" ");
  // Respect site-authored descriptions, while still expanding standalone known terms
  // in mixed disclosures. Do not guess a method for unrecognised values.
  if (descriptions.some(Boolean)) return parts.map((part, i) => descriptions[i] || part.trim()).filter(Boolean).join(" ");
  return value;
}

function localizeEntry(entry, language, fallbackLanguage, messages) {
  return {
    ...entry,
    title: localized(entry.title, language, fallbackLanguage),
    provider: localized(entry.provider, language, fallbackLanguage),
    purpose: localized(entry.purpose, language, fallbackLanguage),
    ...(entry.storage ? { storage: describeStorage(localized(entry.storage, language, fallbackLanguage), messages) } : {})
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
  const rememberAppearance = requested && settings.rememberAppearance === true;
  if (rememberAppearance) disclosures.push({
    id: "canvas-appearance", category: "preferences", provider: siteId, storage: "localStorage",
    title: { default: "Appearance", "zh-CN": "外观偏好", "zh-TW": "外觀偏好" },
    purpose: { default: "Remember light or dark mode on your next visit.", "zh-CN": "下次访问时沿用你选择的亮色或深色外观。", "zh-TW": "下次造訪時沿用你選擇的亮色或深色外觀。" }
  });
  const requiredSettings = requested && settings.requiredSettings === true;
  const purpose = { default: "This browser remembers your language and appearance settings.", "zh-CN": "此浏览器会记住你选择的语言和页面外观。", "zh-TW": "此瀏覽器會記住你選擇的語言和頁面外觀。" };
  if (requiredSettings && !disclosures.some(item => item.id === "site-settings")) disclosures.push({
    id: "site-settings", category: "essential", provider: siteId, storage: "localStorage",
    title: { default: "Site settings", "zh-CN": "网站设置", "zh-TW": "網站設定" }, purpose
  });
  const configuredOptional = [...services, ...disclosures].some((entry) => OPTIONAL_CATEGORIES.has(entry.category));
  const enabled = requested;
  const policyHash = enabled
    ? createHash("sha256").update(JSON.stringify({ services, disclosures, expiryDays, message: settings.message, banner: settings.banner, settingsNotice: settings.settingsNotice })).digest("hex").slice(0, 16)
    : "";

  return {
    name: "consent",
    enabled,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language) {
      const messages = pluginMessages(consentMessages, language);
      return {
        ...messages,
        siteId, rememberAppearance,
        showOptOut: settings.california?.showOptOut === true || [...services, ...disclosures].some(item => ["saleShare","targetedAds"].includes(item.category)),
        optOutLabel: localized({default:"Do Not Sell or Share My Personal Information", "zh-CN":"退出出售或共享我的个人信息", "zh-TW":"退出出售或分享我的個人資料"}, language, fallbackLanguage),
        optOutSaved: localized({default:"Sale and sharing disabled for this browser", "zh-CN":"已为此浏览器关闭出售与共享", "zh-TW":"已為此瀏覽器關閉出售與分享"}, language, fallbackLanguage),
        noticeOnly: requiredSettings && !configuredOptional,
        ...(requiredSettings && !configuredOptional ? {
          title: localized({default:"Cookies & site settings", "zh-CN":"Cookie 与网站设置", "zh-TW":"Cookie 與網站設定"}, language, fallbackLanguage),
          done: localized({default:"Got it", "zh-CN":"知道了", "zh-TW":"知道了"}, language, fallbackLanguage),
          details: localized({default:"Details", "zh-CN":"查看详情", "zh-TW":"查看詳情"}, language, fallbackLanguage),
          essentialInfo: localized({default:"Used to keep your settings across visits.", "zh-CN":"用于在下次访问时恢复网站设置。", "zh-TW":"用於在下次造訪時恢復網站設定。"}, language, fallbackLanguage)
        } : {}),
        manage: requiredSettings || rememberAppearance ? localized({
          default: "Cookies & privacy", "zh-CN": "Cookie 与隐私", "zh-TW": "Cookie 與隱私"
        }, language, fallbackLanguage) : messages.manage,
        version,
        policyHash,
        expiryDays,
        showBanner: settings.showBanner !== false && (configuredOptional || requiredSettings),
        intro: localized(settings.message, language, fallbackLanguage) || messages.intro,
        banner: localized(settings.banner, language, fallbackLanguage) || (requiredSettings && !configuredOptional ? localized(settings.settingsNotice || purpose, language, fallbackLanguage) : rememberAppearance && !services.length && disclosures.length === 1
          ? localized({ default: "Allow this site to remember your appearance preference in this browser?", "zh-CN": "允许本站在这个浏览器中记住你的外观偏好吗？", "zh-TW": "允許本站在這個瀏覽器中記住你的外觀偏好嗎？" }, language, fallbackLanguage)
          : messages.banner),
        services: services.map((item) => localizeEntry(item, language, fallbackLanguage, messages)),
        disclosures: disclosures.map(item => {
          const entry = localizeEntry(item, language, fallbackLanguage, messages);
          return { ...entry, purpose: entry.purpose.replaceAll("{days}", String(expiryDays)) };
        })
      };
    },
    noScriptMessage(language) {
      return pluginMessages(consentMessages, language).noScript;
    }
  };
}
