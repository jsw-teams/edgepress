import { componentMessages, imageViewerMessages } from "../i18n.js";
import { assertSafeUrl, escapeHtml } from "../../html.js";

export function renderImageViewer(attrs = {}, options = {}) {
  const src = String(attrs.src || "").trim();
  if (!src) throw new Error("The imageviewer block requires a src URL.");
  assertSafeUrl("img", "src", src);
  const alt = String(attrs.alt || attrs.caption || "").trim();
  const caption = String(attrs.caption || "").trim();
  const gallery = typeof attrs.gallery === "string" && attrs.gallery.trim() ? attrs.gallery.trim() : "";
  const interactive = attrs.interactive !== false && options.interactive !== false;
  const zoom = attrs.zoom !== false;
  const idAttr = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
  const extraClass = attrs.class ? ` ${escapeHtml(attrs.class)}` : "";
  return [
    `<figure${idAttr} class="ep-block ep-block--imageviewer ep-image-viewer${extraClass}"`,
    ` data-ep-image-viewer="true"`,
    ` data-ep-image-interactive="${interactive ? "true" : "false"}"`,
    ` data-ep-image-zoom="${zoom ? "true" : "false"}"`,
    gallery ? ` data-ep-gallery="${escapeHtml(gallery)}"` : "",
    `>`,
    `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">`,
    caption || options.caption ? `<figcaption>${options.caption || escapeHtml(caption)}</figcaption>` : "",
    `</figure>`
  ].join("");
}

export function createImageViewerComponent(config = {}) {
  const source = config.components?.imageViewer;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source !== false && settings.enabled !== false;
  for (const key of ["autoEnhance", "interactive", "zoom", "download"]) {
    if (settings[key] !== undefined && typeof settings[key] !== "boolean") {
      throw new Error(`components.imageViewer.${key} must be boolean`);
    }
  }
  return {
    name: "imageViewer",
    enabled,
    autoEnhance: settings.autoEnhance !== false,
    interactive: settings.interactive !== false,
    zoom: settings.zoom !== false,
    download: settings.download === true,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language) {
      return {
        autoEnhance: settings.autoEnhance !== false,
        interactive: settings.interactive !== false,
        zoom: settings.zoom !== false,
        download: settings.download === true,
        ...componentMessages(imageViewerMessages, language)
      };
    }
  };
}
