import en from "./locales/en.js";
import zhCN from "./locales/zh-CN.js";
import zhTW from "./locales/zh-TW.js";
import ja from "./locales/ja.js";

const locales = Object.freeze({ en, "zh-CN": zhCN, "zh-TW": zhTW, ja });

export function localeFamily(language = "en") {
  const tag = String(language).toLowerCase();
  if (tag.startsWith("hak") || /^zh-(?:hant|(?:tw|mo|hk)\b)/.test(tag)) return "zh-TW";
  if (tag.startsWith("zh")) return "zh-CN";
  if (tag.startsWith("ja")) return "ja";
  return "en";
}

export const searchMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.search])));
export const consentMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.consent])));
export const tocMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.toc])));
export const dataSaverMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.dataSaver])));
export const docViewerMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.docViewer])));
export const imageViewerMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.imageViewer])));
export const sponsorMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.sponsor])));
export const accessibilityMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.accessibility])));
export function componentMessages(source, language) {
  return source[localeFamily(language)] || source.en;
}
export function languageName(language, configured) {
  if (typeof configured === "string" && configured.trim() && configured.trim().toLowerCase() !== language.toLowerCase() && !/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})+$/i.test(configured.trim())) {
    return configured.trim();
  }
  if (language.toLowerCase().startsWith("zh")) {
    return localeFamily(language) === "zh-TW" ? "繁體中文" : "简体中文";
  }
  try {
    return new Intl.DisplayNames([language], { type: "language", fallback: "none" }).of(language) || "Other language";
  } catch {
    return "Other language";
  }
}
