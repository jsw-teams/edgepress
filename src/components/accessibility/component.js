import { componentMessages, accessibilityMessages } from "../i18n.js";

export function createAccessibilityComponent(config = {}) {
  const source = config.components?.accessibility;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source !== false && settings.enabled !== false;
  for (const key of ["skipLink", "screenReader", "speech", "fontScale", "reduceMotionToggle", "focusIndicators"]) {
    if (settings[key] !== undefined && typeof settings[key] !== "boolean") {
      throw new Error(`components.accessibility.${key} must be boolean`);
    }
  }
  const fontMin = Number.isInteger(settings.fontMin) ? Math.max(70, Math.min(100, settings.fontMin)) : 85;
  const fontMax = Number.isInteger(settings.fontMax) ? Math.max(110, Math.min(200, settings.fontMax)) : 150;
  const fontStep = Number.isInteger(settings.fontStep) ? Math.max(5, Math.min(25, settings.fontStep)) : 10;
  return {
    name: "accessibility",
    enabled,
    skipLink: enabled && settings.skipLink !== false,
    screenReader: enabled && settings.screenReader !== false,
    speech: enabled && settings.speech !== false,
    fontScale: enabled && settings.fontScale !== false,
    reduceMotionToggle: enabled && settings.reduceMotionToggle !== false,
    focusIndicators: enabled && settings.focusIndicators !== false,
    fontMin,
    fontMax,
    fontStep,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("../../runtime/accessibility.css", import.meta.url),
    pageConfig(language) {
      return {
        skipLink: this.skipLink,
        screenReader: this.screenReader,
        speech: this.speech,
        fontScale: this.fontScale,
        reduceMotionToggle: this.reduceMotionToggle,
        fontMin,
        fontMax,
        fontStep,
        ...componentMessages(accessibilityMessages, language)
      };
    }
  };
}
