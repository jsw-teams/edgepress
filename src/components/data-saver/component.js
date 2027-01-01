import { dataSaverMessages, componentMessages } from "../i18n.js";

const DEFAULT_TARGETS = ["image", "video", "audio", "music", "spatial", "document", "sponsor"];

export function createDataSaverComponent(config = {}) {
  const themeSource = config.theme?.dataSaver;
  const legacySource = config.components?.dataSaver;
  const source = themeSource !== undefined ? themeSource : (legacySource ?? null);
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source === true || settings.enabled === true;
  const slowAfterMs = Number.isFinite(settings.slowAfterMs) ? Math.max(500, Math.min(15000, settings.slowAfterMs)) : 3000;
  const mode = settings.mode === "manual" ? "manual" : "auto";
  const toggle = settings.toggle !== false;
  const targets = Array.isArray(settings.targets) && settings.targets.length
    ? [...new Set(settings.targets.map((item) => String(item)))]
    : DEFAULT_TARGETS;
  return {
    name: "dataSaver",
    scope: "theme",
    enabled,
    mode,
    toggle,
    targets,
    runtimeScript: new URL("./manager.js", import.meta.url),
    bootstrapScript: new URL("./bootstrap.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language, siteId) {
      return {
        siteId,
        slowAfterMs,
        mode,
        toggle,
        targets,
        ...componentMessages(dataSaverMessages, language)
      };
    }
  };
}
