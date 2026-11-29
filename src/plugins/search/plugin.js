import { searchMessages, pluginMessages } from "../i18n.js";

export function createSearchPlugin(config = {}) {
  const legacySource = config.site?.search;
  const source = legacySource?.enabled === false ? legacySource : config.plugins?.search ?? legacySource ?? {};
  const settings = source && typeof source === "object" ? source : {};
  const maxResults = Number.isInteger(settings.maxResults) ? Math.max(1, Math.min(30, settings.maxResults)) : 8;

  return {
    name: "search",
    enabled: source !== false && settings.enabled !== false,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, defaultLanguage, iconsUrl = "") {
      const localized = pluginMessages(searchMessages, language);
      const indexUrl = language === defaultLanguage
        ? "/search-index.json"
        : `/search-index/${encodeURIComponent(language)}.json`;
      return { ...localized, indexUrl, maxResults, iconsUrl };
    }
  };
}
