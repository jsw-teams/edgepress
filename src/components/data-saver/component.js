import { dataSaverMessages, componentMessages } from "../i18n.js";

export function createDataSaverComponent(config = {}) {
  const source = config.components?.dataSaver ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const slowAfterMs = Number.isFinite(settings.slowAfterMs) ? Math.max(500, Math.min(15000, settings.slowAfterMs)) : 3000;
  return {
    name: "dataSaver",
    enabled: source?.enabled === true,
    runtimeScript: new URL("./manager.js", import.meta.url),
    bootstrapScript: new URL("./bootstrap.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, siteId) {
      return { siteId, slowAfterMs, ...componentMessages(dataSaverMessages, language) };
    }
  };
}
