import { languageName, localeFamily } from "../i18n.js";
import { escapeHtml } from "../../html.js";

function selectLocaleValue(value, locale, fallback = "") {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "object" || Array.isArray(value)) return value;
  const tag = String(locale || "en");
  return value[tag] || value[tag.toLowerCase()] || value[tag.split("-")[0]] || value.default || fallback;
}

export function createLanguageSelectorComponent(config = {}) {
  const raw = config.components?.languageSelector;
  const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const explicitDisabled = raw === false || settings.enabled === false;
  const explicitEnabled = raw === true || settings.enabled === true;
  const enabled = explicitDisabled ? false : (explicitEnabled || config.i18n?.languageSelector === true);
  const autoDetect = explicitDisabled
    ? false
    : (settings.autoDetect !== undefined ? settings.autoDetect === true : config.i18n?.autoDetect === true);
  const interactive = !explicitDisabled && settings.interactive !== false;

  for (const [key, value] of [["autoDetect", settings.autoDetect], ["interactive", settings.interactive]]) {
    if (value !== undefined && typeof value !== "boolean") {
      throw new Error(`components.languageSelector.${key} must be boolean`);
    }
  }

  const labelConfig = settings.label ?? config.i18n?.languageSelectorLabel;
  const namesConfig = settings.names ?? config.i18n?.languageNames;

  return {
    name: "languageSelector",
    enabled,
    autoDetect,
    interactive,
    runtimeScript: new URL("../../runtime/language-detect.js", import.meta.url),
    labelFor(language) {
      const fallback = { en: "Language", "zh-CN": "语言", "zh-TW": "語言", ja: "言語" }[localeFamily(language)] || "Language";
      return String(selectLocaleValue(labelConfig, language, fallback) || fallback);
    },
    displayName(language) {
      return languageName(language, selectLocaleValue(namesConfig, language, ""));
    },
    shortLabel(language) {
      return ({ "zh-TW": "繁", "zh-CN": "简" })[localeFamily(language)] || String(language || "en").split("-")[0].toUpperCase();
    },
    render(language, archiveLanguages, docs, localizedHomeUrl) {
      if (!enabled || !Array.isArray(archiveLanguages) || archiveLanguages.length < 2) return "";
      const selectorLabel = this.labelFor(language);
      const links = archiveLanguages.map((targetLanguage) => {
        const doc = docs.find((entry) => entry.lang === targetLanguage);
        const href = doc?.url || localizedHomeUrl(targetLanguage);
        const label = this.displayName(targetLanguage);
        const current = targetLanguage === language ? ' aria-current="page"' : "";
        return `<a class="ep-language-switch-link" href="${escapeHtml(href)}" hreflang="${escapeHtml(targetLanguage)}" lang="${escapeHtml(targetLanguage)}"${current}>${escapeHtml(label)}</a>`;
      }).join("");
      return `<div class="ep-language-switch" role="group" aria-label="${escapeHtml(selectorLabel)}">${links}</div>`;
    }
  };
}
