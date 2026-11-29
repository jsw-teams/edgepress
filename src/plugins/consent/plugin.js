import { consentMessages, pluginMessages, localeFamily } from "../i18n.js";

function localized(value, language) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  return String(value[language] ?? value[localeFamily(language)] ?? value.default ?? "");
}

export function createConsentPlugin(config = {}) {
  const source = config.plugins?.consent ?? config.privacy?.consent ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const version = Number.isSafeInteger(Number(settings.version)) && Number(settings.version) > 0 ? Number(settings.version) : 1;
  const expiryDays = Number.isFinite(Number(settings.expiryDays)) ? Math.max(1, Math.min(730, Number(settings.expiryDays))) : 180;
  const siteId = String(config.site?.url || config.site?.title || "site");
  const services = Array.isArray(settings.services) ? settings.services : [];
  const disclosures = Array.isArray(settings.disclosures) ? settings.disclosures : [];

  return {
    name: "consent",
    enabled: source?.enabled === true,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, iconsUrl = "") {
      const messages = pluginMessages(consentMessages, language);
      return {
        ...messages,
        siteId,
        iconsUrl,
        version,
        expiryDays,
        showBanner: settings.showBanner !== false,
        intro: localized(settings.message, language) || messages.intro,
        banner: localized(settings.banner, language) || messages.banner,
        services,
        disclosures: disclosures.map((item) => ({
          id: String(item?.id || ""),
          category: String(item?.category || "preferences"),
          title: localized(item?.title, language),
          provider: localized(item?.provider, language),
          purpose: localized(item?.purpose, language),
          storage: localized(item?.storage, language)
        }))
      };
    },
    noScriptMessage(language) {
      return pluginMessages(consentMessages, language).noScript;
    }
  };
}
