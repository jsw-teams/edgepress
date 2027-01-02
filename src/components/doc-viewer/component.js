import { componentMessages, docViewerMessages } from "../i18n.js";
import { assertSafeUrl, escapeHtml } from "../../html.js";

const FORMATS = new Set([
  "pdf", "docx", "xlsx", "pptx",
  "odt", "ods", "odp", "epub", "rtf",
  "csv", "tsv", "xml", "yaml", "yml",
  "txt", "log", "md", "json", "html", "file"
]);

const PREVIEWABLE = new Set([
  "pdf", "docx", "xlsx", "pptx",
  "odt", "ods", "odp", "epub", "rtf",
  "csv", "tsv", "xml", "yaml", "yml",
  "txt", "log", "md", "json"
]);

export function inferDocumentFormat(src, explicit) {
  if (typeof explicit === "string") {
    const clean = explicit.toLowerCase().trim();
    if (clean === "markdown") return "md";
    if (clean === "htm") return "html";
    if (FORMATS.has(clean)) return clean;
  }
  const ext = String(src || "").split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase() || "";
  if (ext === "markdown") return "md";
  if (ext === "htm") return "html";
  return FORMATS.has(ext) ? ext : "file";
}

export function renderDocViewer(attrs = {}, options = {}) {
  const src = String(attrs.src || "").trim();
  const manifest = String(attrs.manifest || "").trim();
  if (!src && !manifest) throw new Error("The docviewer block requires a src or manifest URL.");
  if (src) assertSafeUrl("a", "href", src);
  if (manifest) assertSafeUrl("a", "href", manifest);
  const format = inferDocumentFormat(src || manifest, attrs.format);
  const messages = componentMessages(docViewerMessages, options.language);
  const title = String(attrs.title || (src || manifest).split("/").pop() || messages.title).trim();
  const height = Number.isInteger(Number(attrs.height)) ? Math.max(240, Math.min(960, Number(attrs.height))) : (options.height || 540);
  const interactive = attrs.interactive !== false && options.interactive !== false;
  const allowDownload = attrs.download !== false && options.download !== false && Boolean(src);
  const defer = attrs.defer === true || options.defer === true;
  const summary = typeof attrs.summary === "string" ? attrs.summary.trim() : "";
  const chapters = Array.isArray(attrs.chapters) ? attrs.chapters.filter((c) => c && c.title) : [];
  const idAttr = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
  const extraClass = attrs.class ? ` ${escapeHtml(attrs.class)}` : "";
  const external = /^https?:\/\//i.test(src);
  const rel = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  const previewable = PREVIEWABLE.has(format) || Boolean(manifest);
  const chaptersAttr = chapters.length ? ` data-ep-doc-chapters="${escapeHtml(JSON.stringify(chapters))}"` : "";

  return [
    `<figure${idAttr} class="ep-block ep-block--docviewer ep-doc-viewer ep-doc-folio${extraClass}"`,
    ` data-ep-doc-viewer="true"`,
    src ? ` data-ep-doc-src="${escapeHtml(src)}"` : "",
    manifest ? ` data-ep-doc-manifest="${escapeHtml(manifest)}"` : "",
    chaptersAttr,
    ` data-ep-doc-format="${escapeHtml(format)}"`,
    ` data-ep-doc-title="${escapeHtml(title)}"`,
    ` data-ep-doc-previewable="${previewable ? "true" : "false"}"`,
    ` data-ep-doc-interactive="${interactive ? "true" : "false"}"`,
    defer ? ` data-ep-doc-defer="true"` : "",
    ` data-ep-media-kind="document"`,
    ` style="--ep-doc-height:${height}px">`,
    `<header class="ep-doc-bar">`,
    `<div class="ep-doc-meta">`,
    `<span class="ep-doc-format" data-format="${escapeHtml(format)}">${escapeHtml(format.toUpperCase())}</span>`,
    manifest ? `<span class="ep-doc-chunk-badge">CDN CHUNKS</span>` : "",
    `<strong class="ep-doc-title">${escapeHtml(title)}</strong>`,
    summary ? `<span class="ep-doc-summary">${escapeHtml(summary)}</span>` : "",
    `</div>`,
    `<div class="ep-doc-actions">`,
    src ? `<a class="ep-doc-icon-link" href="${escapeHtml(src)}"${rel} title="${escapeHtml(messages.openSource)}" aria-label="${escapeHtml(messages.openSource)}">↗</a>` : "",
    allowDownload ? `<a class="ep-doc-icon-link ep-doc-download" href="${escapeHtml(src)}" download title="${escapeHtml(messages.download)}" aria-label="${escapeHtml(messages.download)}">↓</a>` : "",
    `</div>`,
    `</header>`,
    `<div class="ep-doc-stage" role="region" aria-label="${escapeHtml(title)}">`,
    `<div class="ep-doc-placeholder">`,
    `<p class="ep-doc-status">${escapeHtml(previewable ? messages.ready : messages.externalFormat)}</p>`,
    `</div>`,
    `</div>`,
    options.caption ? `<figcaption class="ep-doc-caption">${options.caption}</figcaption>` : "",
    `</figure>`
  ].join("");
}

export function createDocViewerComponent(config = {}) {
  const source = config.components?.docViewer;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source !== false && settings.enabled !== false;
  if (settings.interactive !== undefined && typeof settings.interactive !== "boolean") {
    throw new Error("components.docViewer.interactive must be boolean");
  }
  if (settings.defer !== undefined && typeof settings.defer !== "boolean") {
    throw new Error("components.docViewer.defer must be boolean");
  }
  const height = Number.isInteger(Number(settings.height)) ? Math.max(240, Math.min(960, Number(settings.height))) : 540;
  return {
    name: "docViewer",
    enabled,
    interactive: settings.interactive !== false,
    defer: settings.defer === true,
    height,
    download: settings.download !== false,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language) {
      return {
        interactive: settings.interactive !== false,
        defer: settings.defer === true,
        ...componentMessages(docViewerMessages, language)
      };
    }
  };
}
