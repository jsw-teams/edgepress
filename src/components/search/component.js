import { searchMessages, componentMessages } from "../i18n.js";

export function createSearchComponent(config = {}) {
  const source = config.components?.search ?? {};
  const settings = source && typeof source === "object" ? source : {};
  const maxResults = Number.isInteger(settings.maxResults) ? Math.max(1, Math.min(30, settings.maxResults)) : 8;

  const timeout = settings.timeout ?? 12000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) throw new Error("Invalid search timeout");
  return {
    name: "search",
    enabled: source !== false && settings.enabled !== false,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, defaultLanguage) {
      const localized = componentMessages(searchMessages, language);
      const indexUrl = language === defaultLanguage
        ? "/search-index.json"
        : `/search-index/${encodeURIComponent(language)}.json`;
      return { ...localized, indexUrl, maxResults, timeout };
    }
  };
}
