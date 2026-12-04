import en from "./locales/en.js";
import zhCN from "./locales/zh-CN.js";
import zhTW from "./locales/zh-TW.js";
import ja from "./locales/ja.js";

const locales = Object.freeze({ en, "zh-CN": zhCN, "zh-TW": zhTW, ja });

export function localeFamily(language = "en") {
  const tag = String(language).toLowerCase();
  if (tag.startsWith("zh-tw") || tag.startsWith("zh-hk") || tag.includes("hant") || tag.startsWith("hak")) return "zh-TW";
  if (tag.startsWith("zh")) return "zh-CN";
  if (tag.startsWith("ja")) return "ja";
  return "en";
}

export const searchMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.search])));
export const consentMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.consent])));
export const tocMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.toc])));
export const dataSaverMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.dataSaver])));
export const notionMessages = Object.freeze(Object.fromEntries(Object.entries(locales).map(([tag, pack]) => [tag, pack.notion])));

export function pluginMessages(source, language) {
  return source[localeFamily(language)] || source.en;
}
