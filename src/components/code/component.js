export function createCodeComponent(config = {}) {
  const source = config.components?.code;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source !== false && settings.enabled !== false;
  for (const key of ["copy", "wrap", "collapse", "lineCount", "interactive"]) {
    if (settings[key] !== undefined && typeof settings[key] !== "boolean") {
      throw new Error(`components.code.${key} must be boolean`);
    }
  }
  if (settings.previewLines !== undefined && (!Number.isInteger(settings.previewLines) || settings.previewLines < 3 || settings.previewLines > 200)) {
    throw new Error("components.code.previewLines must be an integer between 3 and 200");
  }
  return {
    name: "code",
    enabled,
    copy: enabled && settings.copy !== false,
    wrap: settings.wrap !== false,
    collapse: settings.collapse !== false,
    lineCount: settings.lineCount !== false,
    interactive: enabled && settings.interactive !== false,
    previewLines: settings.previewLines,
    runtimeScript: new URL("../../runtime/code.js", import.meta.url),
    runtimeStylesheet: new URL("../../runtime/code.css", import.meta.url),
    pageConfig() {
      return {
        copy: this.copy,
        wrap: this.wrap,
        collapse: this.collapse,
        lineCount: this.lineCount,
        previewLines: this.previewLines
      };
    }
  };
}
