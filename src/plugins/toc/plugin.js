import { pluginMessages, tocMessages } from "../i18n.js";

export function createTocPlugin(config = {}) {
  const source = config.plugins?.toc || {};
  return {
    name: "toc",
    enabled: source.enabled === true,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    isEnabledForPage(page = {}) {
      return this.enabled && page.isPost === true && page.tocEnabled === true && Array.isArray(page.toc) && page.toc.length > 0;
    },
    pageConfig(language) {
      return pluginMessages(tocMessages, language);
    }
  };
}
