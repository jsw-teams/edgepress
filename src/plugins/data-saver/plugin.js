import { dataSaverMessages, pluginMessages } from "../i18n.js";

export function createDataSaverPlugin(config = {}) {
  const source = config.plugins?.dataSaver ?? config.privacy?.dataSaver ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const mode = ["auto", "low", "normal"].includes(settings.mode) ? settings.mode : "auto";
  return {
    name: "dataSaver",
    enabled: source?.enabled === true,
    mode,
    runtimeScript: new URL("./manager.js", import.meta.url),
    bootstrapScript: new URL("./bootstrap.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, siteId) {
      return { siteId, mode, ...pluginMessages(dataSaverMessages, language) };
    }
  };
}
