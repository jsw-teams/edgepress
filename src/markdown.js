import { makeTag, parseMarkdown } from "./markdown-parser.js";
import { escapeHtml, htmlTag, rawHtml, renderHtmlTree } from "./html.js";

import { localeFamily } from "./components/i18n.js";
import { CANVAS_LAYOUTS, normalizeMotionExperience } from "./design-system.js";
import { renderMedia } from "./components/media.js";
import { renderDocViewer } from "./components/doc-viewer/component.js";
import { renderImageViewer } from "./components/image-viewer/component.js";
import { renderSponsor } from "./components/sponsor/component.js";

const copyLabels = {
  en: "Copy code", "zh-CN": "复制代码", "zh-TW": "複製程式碼", ja: "コードをコピー"
};
const spatialUiLabels = {
  en: { pause: "Pause", reset: "Reset", wire: "Wire", explode: "Explode", views: "Camera views", flip: "Flip", flipBack: "Back", prev: "Previous", next: "Next", face: "Face", fallback: "Interactive 3D view" },
  "zh-CN": { pause: "暂停", reset: "重置", wire: "线框", explode: "拆解", views: "视角预设", flip: "翻转查看", flipBack: "返回正面", prev: "上一项", next: "下一项", face: "面", fallback: "交互式 3D 视图" },
  "zh-TW": { pause: "暫停", reset: "重設", wire: "線框", explode: "拆解", views: "視角預設", flip: "翻轉查看", flipBack: "返回正面", prev: "上一項", next: "下一項", face: "面", fallback: "互動式 3D 檢視" },
  ja: { pause: "一時停止", reset: "リセット", wire: "線画", explode: "分解", views: "視点", flip: "裏返す", flipBack: "表に戻る", prev: "前へ", next: "次へ", face: "面", fallback: "インタラクティブ 3D ビュー" }
};
const calloutLabels = {
  en: { note: "Note", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution" },
  "zh-CN": { note: "说明", tip: "提示", important: "要点", warning: "注意", caution: "警示" },
  "zh-TW": { note: "說明", tip: "提示", important: "要點", warning: "注意", caution: "警示" },
  ja: { note: "注記", tip: "ヒント", important: "重要", warning: "警告", caution: "注意" }
};

const blockNames = ["section", "collection", "entry", "tabs", "accordion", "details", "mount", "media", "video", "docviewer", "imageviewer", "sponsor", "taxonomy", "scene", "layer3d", "object3d", "flipcard", "carousel3d", "cube3d"];
const blockTags = new Set(blockNames);
// Plain Markdown destinations may be relative to the rendered page.
function markdownUrl(value, image = false) {
  return isSafeUrl(value, image) || (!/[\\\u0000-\u0020\u007f]/.test(value) && !value.startsWith("/") && !/^[^/?#]*:/.test(value));
}

const safeUrlPattern = /^(?:https?:\/\/|\/(?!\/)|\.\/|\.\.\/|#|mailto:|tel:)/i;
const safeIdPattern = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
const safeClassPattern = /^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/;
const enumAttributes = {
  align: ["start", "center", "end", "stretch"],
  as: ["article", "aside", "div", "figure", "nav", "section"],
  gap: ["small", "medium", "large"],
  layout: [...new Set(["stack", "row", "split", "grid", "masonry", "list", "masthead", "workbench", "lead-rail", "directory", ...Object.keys(CANVAS_LAYOUTS)])],
  role: ["article", "group", "note", "region"],
  tier: ["lead", "primary", "secondary", "supporting", "aside"],
  surface: ["plain", "soft", "muted", "raised"],
  statusTone: ["brand", "neutral", "success", "warning", "danger"],
  kind: ["categories", "tags"],
  tone: ["brand", "neutral", "success", "note", "tip", "important", "warning", "caution", "danger"],
  order: ["asc", "desc"],
  variant: ["featured", "line", "spotlight"],
  depth: ["flat", "subtle", "medium", "deep", "floating"],
  tilt: ["none", "subtle", "medium", "strong"],
  motion: ["none", "fade", "rise", "zoom", "flip", "slide-left", "slide-right", "clip-curtain", "blur-focus", "unfold-3d", "float", "pulse", "orbit"],
  renderer: ["auto", "canvas", "layers", "webgl2", "three"],
  shading: ["material", "solid", "wireframe", "normals", "xray"],
  animate: ["none", "hover", "sway", "breathe", "bounce"],
  motionTrigger: ["view", "scroll", "hover", "always"],
  parallax: ["none", "slow", "medium", "fast"],
  backdrop: ["none", "grid", "aurora", "stars", "mesh"],
  lighting: ["studio", "neon", "sunset", "arctic", "dramatic", "rim", "ambient"],
  material: ["metallic", "glass", "hologram", "clay", "toon", "neon-wire", "liquid-chrome", "ceramic", "jade-sss", "iridescent", "frosted-glass", "wire-glow"],
  mediaType: ["audio", "video"],
  player: ["custom", "native", "minimal"],
  preload: ["none", "metadata", "auto"],
  format: ["pdf", "docx", "xlsx", "pptx", "txt", "md", "json", "html", "file"],
  shape: ["torus-knot", "mobius", "icosahedron", "torus", "cube", "sphere", "crystal", "helix", "grid-wave", "orbit-rings", "extrude", "lathe", "tube", "ribbon", "point-cloud"],
  trigger: ["click", "hover"]
};
const voidElements = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const rawTextTags = new Set(["script", "style"]);

function isSafeUrl(value, image = false) {
  if (typeof value !== "string" || /[\\\u0000-\u001f\u007f]/.test(value)) return false;
  const candidate = value.trim();
  if (!safeUrlPattern.test(candidate)) return false;
  if (image && /^(?:mailto:|tel:)/i.test(candidate)) return false;
  return !/^\s*javascript\s*:/i.test(candidate);
}

function safeCssToken(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

function safeAttributeValue(value, key) {
  if (typeof value === "string") {
    if (value.length > 2048 || /[\u0000-\u001f]/.test(value)) throw new Error(`Unsafe Markdown attribute: ${key}`);
    if (/^(?:href|src|url|endpoint|apibase|poster|foreground)$/i.test(key) && !isSafeUrl(value, key === "src")) {
      throw new Error(`Unsafe URL in Markdown attribute: ${key}`);
    }
    if (key === "id" && !safeIdPattern.test(value)) throw new Error("Invalid Markdown id");
    if (key === "class" && !safeClassPattern.test(value)) throw new Error("Invalid Markdown class");
    return;
  }
  if (value == null || ["number", "boolean"].includes(typeof value)) return;
  if (Array.isArray(value)) { for (const item of value) safeAttributeValue(item, key); return; }
  if (typeof value === "object") {
    for (const [childKey, item] of Object.entries(value)) {
      if (["__proto__", "prototype", "constructor"].includes(childKey.toLowerCase()) || /^on/i.test(childKey)) throw new Error(`Unsafe Markdown attribute: ${childKey}`);
      safeAttributeValue(item, childKey);
    }
    return;
  }
  throw new Error(`Unsupported Markdown attribute value: ${key}`);
}

function typedAttribute(definition, name) {
  const value = typeof definition === "string" ? { type: definition } : { ...(definition || {}) };
  const typeName = typeof value.type === "string" ? value.type.toLowerCase() : value.type;
  const types = { string: String, number: Number, boolean: Boolean, array: Array, object: Object, enum: String, url: String };
  if (typeName && !types[typeName] && ![String, Number, Boolean, Array, Object].includes(typeName)) {
    throw new Error(`Unsupported type for Markdown attribute "${name}": ${String(typeName)}`);
  }
  const output = { ...value, type: types[typeName] || typeName || String };
  if (Array.isArray(value.values)) {
    if (!value.values.length || value.values.some((item) => typeof item !== "string")) throw new Error(`Markdown attribute "${name}" values must be a non-empty list of strings`);
    output.type = String;
    output.matches = value.values;
  }
  delete output.values;
  if (name === "class") output.validate = (v) => safeClassPattern.test(String(v)) ? [] : [{ id: "class-invalid", level: "error", message: "Use letters, numbers, spaces, underscores, or hyphens in class." }];
  if (name === "id") output.validate = (v) => safeIdPattern.test(String(v)) ? [] : [{ id: "id-invalid", level: "error", message: "Use a simple HTML id." }];
  if (name === "ratio") output.validate = (v) => /^\d{1,2}:\d{1,2}$/.test(String(v)) ? [] : [{ id: "ratio-invalid", level: "error", message: "Use a ratio such as 16:9." }];
  if (name === "behavior") output.validate = (v) => /^[a-z][a-z0-9-]{0,39}$/.test(String(v)) ? [] : [{ id: "behavior-invalid", level: "error", message: "Use a lowercase slug for behavior." }];
  if (integerRanges[name]) {
    const [minimum, maximum] = integerRanges[name];
    output.validate = (number) => Number.isInteger(number) && number >= minimum && number <= maximum
      ? []
      : [{ id: `${name}-range`, level: "error", message: `${name} must be a whole number from ${minimum} to ${maximum}.` }];
  }
  if (name === "rotateSpeed") {
    output.validate = (number) => Number.isFinite(number) && number >= 0 && number <= 5
      ? []
      : [{ id: "rotateSpeed-range", level: "error", message: "rotateSpeed must be a number from 0 to 5." }];
  }
  if (/^(?:href|src|url|endpoint|apibase|poster|foreground)$/i.test(name)) {
    output.validate = (v) => isSafeUrl(String(v), name === "src")
      ? []
      : [{ id: "url-invalid", level: "error", message: `Unsafe URL in Markdown attribute: ${name}` }];
  }
  return output;
}

const numberAttributes = new Set(["offset", "fov","zoom","distance","step", "cols", "limit", "maxFileSize", "maxBatchSize", "maxFiles", "maxUnits", "rows", "motionDelay", "motionDuration", "perspective", "height", "z", "scale", "speed", "rotateSpeed", "radius", "size", "durationSeconds", "x", "y", "span", "col", "row", "metric", "metricMax", "time", "page", "rx", "ry", "duration"]);
const integerRanges = {
  cols: [1, 12],
  limit: [0, 500], offset: [0, 100000],
  rows: [1, 1000],
  maxFileSize: [1, 1073741824],
  maxBatchSize: [1, 1073741824],
  maxFiles: [1, 1000],
  maxUnits: [1, 100000],
  x: [-4000, 4000], y: [-4000, 4000], span: [1, 12], col: [1, 12], row: [1, 100],
  metric: [0, 1000000], metricMax: [1, 1000000],
  motionDelay: [0, 5000],
  motionDuration: [100, 5000],
  perspective: [400, 3000],
  height: [140, 900],
  z: [-400, 400],
  scale: [40, 220],
  speed: [0, 300],
  radius: [160, 960],
  size: [160, 520],
  page: [1, 50000]
};
const booleanAttributes = new Set(["open", "ordered", "spotlight", "mediaPriority", "interactive", "wireframe", "spin", "autoRotate", "autoPlay", "hud", "scroll3d", "loop", "waveform", "explode", "scrollExplode", "download", "defer", "zoom", "collapsed", "default", "gizmo", "grid"]);
const arrayAttributes = new Set(["chapters", "tracks", "sources", "controls", "rates", "peaks", "views", "hotspots", "channels", "pos", "pan"]);
const urlAttributes = new Set(["apiBase", "captionSrc", "subtitle", "subtitles", "vtt", "endpoint", "href", "poster", "foreground", "src", "url", "manifest", "threeModule"]);

const extensibleEnums = new Set(["shape", "material", "lighting"]);
function attributesFor(names) {
  return Object.fromEntries(names.map((name) => {
    if (extensibleEnums.has(name) && enumAttributes[name]) {
      const allowed = new Set(enumAttributes[name]);
      return [name, {
        type: String,
        validate: (v) => (allowed.has(String(v)) || /^custom:[a-z][a-z0-9-]{0,39}$/.test(String(v)))
          ? []
          : [{ id: `${name}-invalid`, level: "error", message: `${name} must be a built-in value or custom:<slug>.` }]
      }];
    }
    return [
      name,
      enumAttributes[name]
        ? typedAttribute({ type: "enum", values: enumAttributes[name] }, name)
        : typedAttribute({ type: numberAttributes.has(name) ? "number" : booleanAttributes.has(name) ? "boolean" : arrayAttributes.has(name) ? "array" : urlAttributes.has(name) ? "url" : "string" }, name)
    ];
  }));
}

const spatialCommon = ["depth", "tilt", "motion", "motionTrigger", "motionDelay", "motionDuration", "parallax", "scroll3d", "behavior"];
const sectionAttributes = attributesFor([
  "view", "tier",
  "id", "class", "title", "label", "description", "eyebrow", "href", "icon", "status", "statusTone", "layout", "variant", "tone", "align", "gap", "surface", "role", "as", "mediaPriority", ...spatialCommon
]);
const collectionAttributes = attributesFor([
  "view", "groupBy", "track", "offset",
  "id", "class", "title", "label", "description", "layout", "variant", "align", "gap", "surface", "role", "cols", "ordered", "as",
  "from", "order", "tag", "lang", "category", "limit", ...spatialCommon
]);
const entryAttributes = attributesFor([
  "tier",
  "id", "class", "title", "label", "description", "eyebrow", "href", "icon", "status", "statusTone", "variant", "surface", "ratio", "spotlight", "related", "tags", "metric", "metricMax", "metricLabel", "x", "y", "z", "span", "col", "row", ...spatialCommon
]);
const sceneAttributes = attributesFor([
  "id", "class", "title", "label", "description", "eyebrow", "layout", "align", "gap", "surface", "perspective", "height", "backdrop", "lighting", "interactive", ...spatialCommon
]);
const layer3dAttributes = attributesFor([
  "id", "class", "z", "align", "parallax", "scroll3d", "motion", "motionDelay", "motionDuration"
]);
const object3dAttributes = attributesFor([
  "poster", "foreground", "renderer", "shading", "gizmo", "grid", "manifest", "threeModule", "clip", "animate", "autoRotate", "autoPlay", "rotateSpeed",
  "habitat", "greeting", "head", "paw", "belly", "ask", "reply", "more", "answer",
  "id", "class", "title", "shape", "src", "material", "lighting", "hud", "label", "caption", "wireframe", "spin", "interactive", "height", "scale", "speed",
  "explode", "scrollExplode", "views", "hotspots", "link", "fov", "zoom", "distance", "hint", ...spatialCommon
]);
const mediaAttributes = attributesFor([
  "id", "class", "link", "mediaType", "src", "manifest", "sourceType", "title", "description", "poster", "player", "skin", "preload",
  "subtitle", "subtitles", "vtt",
  "captionSrc", "captionLang", "captionLabel", "durationSeconds", "loop", "waveform", "chapters", "tracks", "sources", "controls", "rates", "peaks", "step"
]);
const docViewerAttributes = attributesFor([
  "id", "class", "src", "manifest", "title", "format", "height", "summary", "download", "interactive", "defer", "chapters"
]);
const imageViewerAttributes = attributesFor([
  "id", "class", "src", "alt", "caption", "gallery", "interactive", "zoom"
]);
const sponsorAttributes = attributesFor([
  "id", "class", "title", "description", "triggerLabel", "interactive", "collapsed", "channels"
]);
const taxonomyAttributes = attributesFor([
  "id", "class", "kind", "label", "limit"
]);
const flipcardAttributes = attributesFor([
  "id", "class", "title", "backTitle", "label", "eyebrow", "icon", "surface", "trigger", ...spatialCommon
]);
const carousel3dAttributes = attributesFor([
  "id", "class", "title", "label", "eyebrow", "autoRotate", "radius", "height", ...spatialCommon
]);
const cube3dAttributes = attributesFor([
  "id", "class", "title", "label", "eyebrow", "size", "autoRotate", ...spatialCommon
]);
const panelAttributes = attributesFor(["id", "class", "title", "label"]);
const interactionAttributes = attributesFor(["id", "class", "title", "label", "variant"]);
const detailsAttributes = attributesFor(["id", "class", "title", "label", "summary", "open", "variant"]);
const mountAttributes = attributesFor([
  "id", "class", "widget", "label", "from", "endpoint", "apiBase", "accept", "monitorIds", "groupHosts", "groupWeb", "track",
  "cols", "rows", "limit", "maxFileSize", "maxBatchSize", "maxFiles", "maxUnits", "lang", "category", "tag"
]);
mountAttributes.url = typedAttribute({ type: "url" }, "url");
mountAttributes.poster = typedAttribute({ type: "url" }, "poster");
mountAttributes.src = typedAttribute({ type: "url" }, "src");
const sourceAttribute = typedAttribute({
  type: "string",
  matches: /^(?:data:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*|(?:pages|posts|all)(?::[A-Za-z0-9_./-]+)?)$/
}, "from");
collectionAttributes.from = sourceAttribute;
mountAttributes.from = sourceAttribute;

function flattenText(node) {
  if (Array.isArray(node)) return node.map(flattenText).join("");
  if (!node || typeof node !== "object") return "";
  if (typeof node.attributes?.content === "string") return node.attributes.content;
  if (node.type === "image") return node.attributes.alt;
  if (node.type === "tag" && node.attributes.label) return node.attributes.label;
  return (node.children || []).map(flattenText).join("");
}

function removeTrailingHeadingId(node, suffix) {
  const children = node?.children || [];
  for (let index = children.length - 1; index >= 0; index--) {
    const child = children[index];
    if (child?.type === "text" && typeof child.attributes?.content === "string") {
      const content = child.attributes.content;
      const trimmed = content.trimEnd();
      if (trimmed.endsWith(suffix)) {
        child.attributes.content = trimmed.slice(0, -suffix.length).trimEnd();
        return true;
      }
    }
    if (removeTrailingHeadingId(child, suffix)) return true;
  }
  return false;
}

function anchorTargets(html) {
  return new Set([...String(html || "").matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>/gi)].map((match) => match[1]));
}

function removeDuplicateEntryActions(context, primaryHref = "") {
  const actions = context.slots.actions || "";
  if (!actions) return context;
  const seen = anchorTargets(context.slots.body || "");
  if (isSafeUrl(String(primaryHref || ""))) seen.add(String(primaryHref));
  const filtered = actions
    .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>[\s\S]*?<\/a>/gi, (anchor, href) => {
      if (seen.has(href)) return "";
      seen.add(href);
      return anchor;
    })
    .replace(/<p\b[^>]*>\s*<\/p>/gi, "")
    .trim();
  if (filtered) context.slots.actions = filtered;
  else delete context.slots.actions;
  return context;
}

function slugifyHeading(text) {
  return String(text).toLowerCase().trim().replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-").slice(0, 64) || "section";
}

function attributesHtml(attrs = {}, blockName = "") {
  const classes = ["ep-block", ...(blockName ? [`ep-block--${safeCssToken(blockName)}`] : [])];
  const layout = attrs.layout || (["section", "collection", "tabs", "accordion", "details"].includes(blockName) ? "stack" : "");
  if (layout) classes.push(`ep-layout--${safeCssToken(layout)}`);
  const data = [];
  const layoutVars = [];
  for (const [key, value] of Object.entries(attrs)) {
    safeAttributeValue(value, key);
    if (key === "id") { data.push(`id="${escapeHtml(value)}"`); continue; }
    if (key === "role") { data.push(`role="${escapeHtml(value)}"`); continue; }
    if (key === "as") continue;
    if (key === "class") { if (value) classes.push(...String(value).split(/\s+/)); continue; }
    const serialized = value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
    const token = safeCssToken(serialized);
    if (key === "variant") classes.push(`ep-variant--${token}`);
    if (key === "tier") classes.push(`ep-tier--${token}`);
    if (["surface", "align", "gap", "tone", "depth"].includes(key)) classes.push(`ep-${key}--${token}`);
    if (key === "cols" && Number.isInteger(value) && value >= 1 && value <= 12) classes.push(`ep-cols-${value}`);
    if (key === "ratio" && /^\d{1,2}:\d{1,2}$/.test(serialized)) classes.push(`ep-ratio-${serialized.replace(":", "-")}`);
    if (["x", "y", "span", "col", "row", "z"].includes(key) && Number.isFinite(Number(value))) {
      const bounds = { x: [-4000, 4000], y: [-4000, 4000], span: [1, 12], col: [1, 12], row: [1, 100], z: [-400, 400] }[key];
      const amount = Number(value);
      if (amount >= bounds[0] && amount <= bounds[1]) layoutVars.push(`--ep-item-${key}:${amount}${["x", "y", "z"].includes(key) ? "px" : ""}`);
    }
    if (/^[a-z][a-z0-9_-]{0,47}$/i.test(key) && !/^on/i.test(key)) {
      const kebab = key.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
      data.push(`data-ep-${safeCssToken(kebab)}="${escapeHtml(serialized)}"`);
    }
  }
  return `class="${classes.join(" ")}"${data.length ? ` ${data.join(" ")}` : ""}${layoutVars.length ? ` style="${layoutVars.join(";")}"` : ""}`;
}

const nativeSectionLayouts = new Set(["masthead", "workbench"]);
const nativeCollectionLayouts = new Set(["lead-rail", "directory"]);

function defaultFrame(name, attrs, slots) {
  const requestedTag = attrs.as;
  const tag = name === "entry" ? "article" : name === "collection" && attrs.ordered === true ? "ol" : requestedTag || (name === "collection" ? "div" : "section");
  const role = (tag === "nav" || attrs.role === "region") && (attrs.label || attrs.title)
    ? ` aria-label="${escapeHtml(attrs.label || attrs.title)}"`
    : "";
  const nativeLayout = nativeSectionLayouts.has(attrs.layout) || nativeCollectionLayouts.has(attrs.layout);
  const slotHtml = Object.entries(slots).filter(([, html]) => !nativeLayout || html.trim()).map(([slot, html]) => {
    const classes = ["ep-block__slot", `ep-block__slot--${safeCssToken(slot)}`];
    if (attrs.layout === "split" && slot === "body") classes.push("ep-layout__primary");
    if (attrs.layout === "split" && ["aside", "media"].includes(slot)) classes.push("ep-layout__secondary");
    const slotTag = attrs.layout === "workbench" && slot === "aside" ? "aside" : "div";
    return `<${slotTag} class="${classes.join(" ")}">${html}</${slotTag}>`;
  }).join("");
  const iconName = typeof attrs.icon === "string" && /^[a-z0-9-]{1,48}$/.test(attrs.icon) ? attrs.icon : "";
  const icon = iconName ? `<span class="ep-icon ti ti-${iconName}" data-ep-icon="${iconName}" aria-hidden="true"></span>` : "";
  const title = typeof attrs.title === "string" ? attrs.title : "";
  const href = typeof attrs.href === "string" && isSafeUrl(attrs.href) ? attrs.href : "";
  const headingLevel = name === "section" || nativeCollectionLayouts.has(attrs.layout) ? "2" : "3";
  const titleHtml = title ? `<h${headingLevel}>${href ? `<a href="${escapeHtml(href)}">${escapeHtml(title)}</a>` : escapeHtml(title)}</h${headingLevel}>` : "";
  const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
  const tone = /^(?:brand|neutral|success|warning|danger)$/.test(attrs.statusTone) ? attrs.statusTone : "neutral";
  const status = typeof attrs.status === "string" ? `<span class="ep-badge ep-badge--${tone}">${escapeHtml(attrs.status)}</span>` : "";
  const header = icon || eyebrow || titleHtml || status ? `<header class="ep-block__header">${icon}${eyebrow}${titleHtml}${status}</header>` : "";
  const entryTags = name === "entry" && typeof attrs.tags === "string"
    ? attrs.tags.split(/[;,]+/).map((value) => value.trim()).filter(Boolean)
    : [];
  const tagsHtml = entryTags.length ? `<p class="ep-block__tags">${entryTags.map((value) => `<span class="ep-badge ep-badge--neutral">${escapeHtml(value)}</span>`).join(" ")}</p>` : "";
  const metric = Number(attrs.metric), metricMax = Number(attrs.metricMax ?? 100);
  const metricHtml = name === "entry" && Number.isFinite(metric) && Number.isFinite(metricMax) && metric >= 0 && metricMax > 0 && metric <= metricMax
    ? `<p class="ep-block__metric"><label>${escapeHtml(attrs.metricLabel || attrs.title || "Example value")} <meter min="0" max="${metricMax}" value="${metric}">${metric} / ${metricMax}</meter><span>${metric} / ${metricMax}</span></label></p>`
    : "";
  return `<${tag} ${attributesHtml(attrs, name)}${role}>${header}${tagsHtml}${metricHtml}${slotHtml}</${tag}>`;
}

function renderDataEntry(item, index, ordered = false, editorial = false, language = "en") {
  const record = item && typeof item === "object" && !Array.isArray(item) ? item : { value: item };
  const value = (key, fallback = "") => {
    const candidate = record[key];
    return candidate == null ? fallback : String(candidate);
  };
  const title = value("title", value("name", value("label", value("value", `Item ${index + 1}`))));
  const hrefValue = value("href", value("url"));
  const href = hrefValue && isSafeUrl(hrefValue) ? hrefValue : "";
  const description = value("description") || value("summary");
  const eyebrow = value("eyebrow");
  const iconName = value("icon");
  const icon = /^[a-z0-9-]{1,48}$/i.test(iconName)
    ? `<span class="ep-icon ti ti-${escapeHtml(iconName)}" data-ep-icon="${escapeHtml(iconName)}" aria-hidden="true"></span>`
    : "";
  const status = value("status");
  const statusTone = /^(?:brand|neutral|success|warning|danger)$/.test(value("statusTone")) ? value("statusTone") : "neutral";
  const requestedVariant = value("variant", record.featured === true ? "featured" : "");
  const variant = enumAttributes.variant.includes(requestedVariant) ? safeCssToken(requestedVariant) : "";
  const identifier = value("id", value("slug", value("key")));
  const related = (Array.isArray(record.related) ? record.related : typeof record.related === "string" ? record.related.split(/[\s,]+/) : [])
    .filter((item) => typeof item === "string" && /^[\p{L}\p{N}_-]{1,80}$/u.test(item));
  const tag = ordered ? "li" : "article";
  const classes = ["ep-block", "ep-block--entry"];
  if (variant) classes.push(`ep-variant--${variant}`);
  const dataId = identifier ? ` data-ep-id="${escapeHtml(identifier)}"` : "";
  const dataRelated = related.length ? ` data-ep-related="${escapeHtml(related.join(" "))}"` : "";
  const layoutVars = ["x", "y", "z", "span", "col", "row"].flatMap((key) => {
    const amount = Number(record[key]);
    const bounds = { x: [-4000, 4000], y: [-4000, 4000], z: [-400, 400], span: [1, 12], col: [1, 12], row: [1, 100] }[key];
    return Number.isFinite(amount) && amount >= bounds[0] && amount <= bounds[1] ? [`--ep-item-${key}:${amount}${["x", "y", "z"].includes(key) ? "px" : ""}`] : [];
  });
  const style = layoutVars.length ? ` style="${layoutVars.join(";")}"` : "";
  const eyebrowHtml = eyebrow ? `<p class="ep-block__eyebrow">${escapeHtml(eyebrow)}</p>` : "";
  const external = /^https?:\/\//i.test(href);
  const titleHtml = title ? `<h3>${href ? `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(title)}</a>` : escapeHtml(title)}</h3>` : "";
  const statusHtml = status ? `<span class="ep-badge ep-badge--${statusTone}">${escapeHtml(status)}</span>` : "";
  const recordTags = Array.isArray(record.tags) ? record.tags : typeof record.tags === "string" ? record.tags.split(/[;,]+/) : [];
  const tags = recordTags.length
    ? recordTags.filter((tag) => ["string", "number"].includes(typeof tag)).map((tag) => `<span class="ep-badge ep-badge--neutral">${escapeHtml(tag)}</span>`).join(" ")
    : "";
  const date = value("date");
  const authoredDay = editorial ? date.match(/^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/)?.[1] : "";
  const dateValue = authoredDay ? new Date(authoredDay + "T00:00:00Z") : null;
  const validDate = dateValue && !Number.isNaN(dateValue.valueOf()) && dateValue.toISOString().startsWith(authoredDay);
  let localizedDate = "";
  if (validDate) {
    try { localizedDate = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(dateValue); }
    catch { localizedDate = authoredDay; }
  }
  const timeHtml = localizedDate ? `<p class="ep-block__meta"><time datetime="${date}">${escapeHtml(localizedDate)}</time></p>` : "";
  const tagsHtml = tags && !editorial ? `<p class="ep-block__tags">${tags}</p>` : "";
  const metric = Number(record.metric), metricMax = Number(record.metricMax ?? 100);
  const metricHtml = Number.isFinite(metric) && Number.isFinite(metricMax) && metric >= 0 && metricMax > 0 && metric <= metricMax
    ? `<p class="ep-block__metric"><label>${escapeHtml(value("metricLabel", title))} <meter min="0" max="${metricMax}" value="${metric}">${metric} / ${metricMax}</meter><span>${metric} / ${metricMax}</span></label></p>`
    : "";
  const actions = Array.isArray(record.actions) ? record.actions : [];
  const seenActionTargets = new Set(href ? [href] : []);
  const actionsHtml = actions.map((action) => {
    if (!action || typeof action !== "object" || Array.isArray(action)) return "";
    const label = String(action.label ?? "");
    const actionHref = String(action.href ?? action.url ?? "");
    if (!label || !isSafeUrl(actionHref)) return "";
    if (seenActionTargets.has(actionHref)) return "";
    seenActionTargets.add(actionHref);
    const actionVariant = action.variant === "primary" ? "primary" : "secondary";
    const external = /^https?:\/\//i.test(actionHref);
    return `<a class="ep-button ep-button--${actionVariant}" href="${escapeHtml(actionHref)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(label)}</a>`;
  }).join("");
  const actionHtml = actionsHtml ? `<div class="ep-block__slot ep-block__slot--actions">${actionsHtml}</div>` : "";
  const header = icon || eyebrowHtml || titleHtml || statusHtml ? `<header class="ep-block__header">${icon}${eyebrowHtml}${titleHtml}${statusHtml}</header>` : "";
  return `<${tag} class="${classes.join(" ")}"${dataId}${dataRelated}${style}>${timeHtml}${header}${description ? `<p>${escapeHtml(description)}</p>` : ""}${tagsHtml}${metricHtml}${actionHtml}</${tag}>`;
}

function prioritizeLocalMastheadImage(node) {
  if (Array.isArray(node)) return node.some(prioritizeLocalMastheadImage);
  if (!node || typeof node !== "object") return false;
  const src = node.attributes?.src;
  if (node.name === "img" && typeof src === "string" && /^\/(?!\/)/.test(src)) {
    node.attributes = { ...node.attributes, loading: "eager", fetchpriority: "high", "data-ep-essential": "true" };
    return true;
  }
  return prioritizeLocalMastheadImage(node.children);
}

const structuredChildTags = Object.freeze({
  video: new Set(["source", "track", "chapter"]),
  media: new Set(["source", "track", "chapter"]),
  object3d: new Set(["model", "camera", "viewport", "view", "hotspot"]),
  docviewer: new Set(["source", "chapter"])
});
const allStructuredChildren = new Set(["source", "track", "chapter", "model", "camera", "viewport", "view", "hotspot"]);

function blockContext(node, config, attrs, options, name) {
  const slots = Object.create(null);
  const panels = [];
  const directives = { sources: [], tracks: [], chapters: [], views: [], hotspots: [], model: null, camera: null, viewport: null };
  let pendingBody = [];
  let prioritizedMedia = false;
  const flushBody = () => {
    if (!pendingBody.length) return;
    slots.body = (slots.body || "") + renderHtmlTree(pendingBody);
    pendingBody = [];
  };
  for (const child of node.children || []) {
    if (child.type === "tag" && allStructuredChildren.has(child.tag)) {
      const allowed = structuredChildTags[name];
      if (!allowed || !allowed.has(child.tag)) {
        throw new Error(`EdgePress "${child.tag}" directive cannot be nested inside "${name}".`);
      }
      const childAttrs = child.transformAttributes(config);
      for (const [k, v] of Object.entries(childAttrs)) safeAttributeValue(v, k);
      if (child.tag === "source") directives.sources.push(childAttrs);
      else if (child.tag === "track") directives.tracks.push(childAttrs);
      else if (child.tag === "chapter") directives.chapters.push(childAttrs);
      else if (child.tag === "view") directives.views.push(childAttrs);
      else if (child.tag === "hotspot") directives.hotspots.push(childAttrs);
      else if (child.tag === "model") directives.model = { ...(directives.model || {}), ...childAttrs };
      else if (child.tag === "camera") directives.camera = { ...(directives.camera || {}), ...childAttrs };
      else if (child.tag === "viewport") directives.viewport = { ...(directives.viewport || {}), ...childAttrs };
      continue;
    }
    if (child.type === "tag" && child.tag === "slot") {
      flushBody();
      const slotName = child.transformAttributes(config).name;
      if (!/^[a-z][a-z0-9_-]{0,39}$/.test(slotName)) throw new Error("Invalid component slot name: " + slotName);
      const transformed = child.transformChildren(config);
      if (!prioritizedMedia && attrs.layout === "masthead" && attrs.mediaPriority === true && slotName === "media") {
        prioritizedMedia = prioritizeLocalMastheadImage(transformed);
      }
      slots[slotName] = (slots[slotName] || "") + renderHtmlTree(transformed);
      continue;
    }
    if (child.type === "tag" && (((name === "tabs" || name === "cube3d") && child.tag === "panel") || ((name === "accordion" || name === "carousel3d" || name === "cube3d") && child.tag === "entry"))) {
      const childAttrs = child.transformAttributes(config);
      const content = renderHtmlTree(child.transformChildren(config));
      panels.push({ ...childAttrs, attrs: childAttrs, label: childAttrs.label, title: childAttrs.title, open: childAttrs.open === true, html: content, content });
      continue;
    }
    if (child.type === "tag" && child.tag === "panel") throw new Error('EdgePress "panel" blocks must be nested in "tabs" or "cube3d".');
    if (child.type === "tag" && child.tag === "entry" && !["collection", "carousel3d", "cube3d"].includes(name)) throw new Error('EdgePress "entry" blocks must be nested in "collection", "accordion", "carousel3d", or "cube3d".');
    if (child.type === "tag" && child.tag === "entry" && name === "collection") options.entryTagStack.push(attrs.ordered === true ? "li" : "article");
    let transformed;
    try { transformed = child.transform(config); }
    finally { if (child.type === "tag" && child.tag === "entry" && name === "collection") options.entryTagStack.pop(); }
    if (name === "collection" && child.type === "tag" && child.tag === "entry") {
      flushBody();
      slots.items = (slots.items || "") + renderHtmlTree(Array.isArray(transformed) ? transformed : [transformed]);
    } else {
      pendingBody.push(...(Array.isArray(transformed) ? transformed : [transformed]));
    }
  }
  flushBody();
  if (!Object.hasOwn(slots, "body")) slots.body = "";
  if (name === "collection" && !Object.hasOwn(slots, "items")) slots.items = "";
  const items = typeof options.resolveBlockItems === "function" ? options.resolveBlockItems(name, attrs, options.source || "") : [];
  if (name === "collection" && attrs.from && (node.children || []).some((child) => child.type === "tag" && child.tag === "entry")) {
    throw new Error('A EdgePress "collection" with "from" cannot also contain manual "entry" blocks.');
  }
  return { name, attrs, slots, directives, language: options.language, body: slots.body || "", children: panels, panels, items, escapeHtml, html: htmlTag };
}

function renderBuiltinBlock(name, context, options) {
  const { attrs, slots, panels = [], items = [] } = context;
  if (name === "collection" && attrs.from) {
    slots.items = (slots.items || "") + items.map((item, index) => renderDataEntry(item, index, attrs.ordered === true, attrs.layout === "lead-rail", options.language)).join("");
  }
  if (name === "mount") {
    const widget = String(attrs.widget || "");
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(widget)) throw new Error('EdgePress "mount" requires a valid widget name.');
    if (context.body.trim()) throw new Error('EdgePress "mount" accepts properties only; put content in a theme block.');
    const props = Object.fromEntries(Object.entries(attrs).filter(([key]) => !["id", "widget", "from", "label"].includes(key)));
    if (attrs.from) props.items = items;
    const id = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
    return `<div class="ep-block ep-block--mount"${id} data-ep-mount="${escapeHtml(widget)}" data-ep-props="${escapeHtml(JSON.stringify(props))}" role="region" aria-label="${escapeHtml(attrs.label || "Interactive content")}"></div>`;
  }
  if (name === "tabs") {
    if (!panels.length) throw new Error('EdgePress "tabs" needs one or more nested {% panel label="..." %} blocks.');
    const key = safeCssToken(attrs.id || `ep-tabs-${++options.componentIndex}`);
    const buttons = panels.map((panel, index) => `<button type="button" role="tab" id="${key}-tab-${index + 1}" aria-controls="${key}-panel-${index + 1}" aria-selected="${index === 0}" tabindex="${index === 0 ? "0" : "-1"}">${escapeHtml(panel.label || panel.title || `Section ${index + 1}`)}</button>`).join("");
    const bodies = panels.map((panel, index) => `<section role="tabpanel" id="${key}-panel-${index + 1}" aria-labelledby="${key}-tab-${index + 1}">${panel.content}</section>`).join("");
    return `<div ${attributesHtml(attrs, name)} data-ep-tabs="${key}"><div role="tablist" aria-label="${escapeHtml(attrs.label || attrs.title || "Sections")}">${buttons}</div>${bodies}</div>`;
  }
  if (name === "accordion") {
    const children = panels.map((panel) => `<details class="ep-block__entry"${panel.open ? " open" : ""}><summary>${escapeHtml(panel.title || panel.label || "Details")}</summary><div class="ep-block__content">${panel.content}</div></details>`).join("");
    return `<section ${attributesHtml(attrs, name)}>${children || Object.values(slots).join("")}</section>`;
  }
  if (name === "details") {
    const open = attrs.open === true ? " open" : "";
    return `<details ${attributesHtml(attrs, name)}${open}><summary>${escapeHtml(attrs.summary || attrs.label || attrs.title || "Details")}</summary><div class="ep-block__content">${Object.values(slots).join("")}</div></details>`;
  }

  const ui = spatialUiLabels[localeFamily(options.language)] || spatialUiLabels.en;
  if (name === "scene") {
    const stageClasses = ["ep-scene__stage"];
    if (attrs.layout) stageClasses.push(`ep-layout--${safeCssToken(attrs.layout)}`);
    if (attrs.gap) stageClasses.push(`ep-gap--${safeCssToken(attrs.gap)}`);
    const styleParts = [];
    if (attrs.perspective) styleParts.push(`--ep-scene-perspective:${Number(attrs.perspective)}px`);
    if (attrs.height) styleParts.push(`min-block-size:${Number(attrs.height)}px`);
    const styleAttr = styleParts.length ? ` style="${styleParts.join(";")}"` : "";
    const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
    const titleHtml = typeof attrs.title === "string" ? `<h2>${escapeHtml(attrs.title)}</h2>` : "";
    const descHtml = typeof attrs.description === "string" ? `<p class="ep-block__description">${escapeHtml(attrs.description)}</p>` : "";
    const header = eyebrow || titleHtml || descHtml ? `<header class="ep-block__header">${eyebrow}${titleHtml}${descHtml}</header>` : "";
    const slotHtml = Object.entries(slots).filter(([, html]) => html.trim()).map(([slot, html]) => {
      const cls = ["ep-block__slot", `ep-block__slot--${safeCssToken(slot)}`];
      if (attrs.layout === "split" && slot === "body") cls.push("ep-layout__primary");
      if (attrs.layout === "split" && ["aside", "media"].includes(slot)) cls.push("ep-layout__secondary");
      return `<div class="${cls.join(" ")}">${html}</div>`;
    }).join("");
    const regionLabel = attrs.label || attrs.title ? ` aria-label="${escapeHtml(attrs.label || attrs.title)}"` : "";
    return `<section ${attributesHtml(attrs, name)} data-ep-scene="true"${styleAttr}${regionLabel}>${header}<div class="${stageClasses.join(" ")}">${slotHtml}</div></section>`;
  }
  if (name === "layer3d") {
    const zVal = Number.isFinite(Number(attrs.z)) ? Number(attrs.z) : 24;
    return `<div ${attributesHtml(attrs, name)} data-ep-layer3d="true" style="--ep-layer-z:${zVal}px">${Object.values(slots).join("")}</div>`;
  }
  if (name === "media" || name === "video") {
    const d = context.directives || {};
    const mediaAttrs = name === "video"
      ? { mediaType: "video", language: options.language, ...attrs }
      : { language: options.language, ...attrs };
    if (d.sources?.length) {
      const primary = d.sources[0];
      if (!mediaAttrs.src && primary.src) mediaAttrs.src = primary.src;
      if (!mediaAttrs.sourceType && primary.type) mediaAttrs.sourceType = primary.type;
      if (!mediaAttrs.manifest && primary.manifest) mediaAttrs.manifest = primary.manifest;
      if (d.sources.length > 1) {
        mediaAttrs.sources = [
          ...(mediaAttrs.sources || []),
          ...d.sources.slice(1).filter((s) => s.src).map((s) => ({ src: s.src, type: s.type }))
        ];
      }
    }
    if (d.tracks?.length) {
      mediaAttrs.tracks = [
        ...(mediaAttrs.tracks || []),
        ...d.tracks.map((tr) => ({
          src: tr.src,
          lang: tr.lang || "en",
          label: tr.label || tr.lang || "Subtitles",
          kind: tr.kind || "subtitles",
          default: tr.default === true
        }))
      ];
    }
    if (d.chapters?.length) {
      mediaAttrs.chapters = [
        ...(mediaAttrs.chapters || []),
        ...d.chapters.map((ch) => ({ time: Number(ch.time), title: String(ch.title || "") }))
      ];
    }
    if ((typeof mediaAttrs.src !== "string" || !mediaAttrs.src) && (typeof mediaAttrs.manifest !== "string" || !mediaAttrs.manifest)) {
      throw new Error(`The ${name} block requires a src or manifest URL.`);
    }
    if (options.mediaConfig?.enabled === false) mediaAttrs.player = "native";
    else if (options.mediaConfig?.interactive === false && !mediaAttrs.player) mediaAttrs.player = "native";
    const element = renderMedia(mediaAttrs);
    const bodyCaption = slots.body?.trim();
    const description = bodyCaption
      ? `<figcaption>${bodyCaption}</figcaption>`
      : mediaAttrs.description ? `<figcaption>${escapeHtml(mediaAttrs.description)}</figcaption>` : "";
    const defaultSkin = mediaAttrs.mediaType === "video" ? "cinema" : "editorial";
    const figureAttrs = { id: mediaAttrs.id, class: [mediaAttrs.class, "ep-media-figure", "ep-media-skin--" + (mediaAttrs.skin || options.mediaConfig?.defaultSkin || defaultSkin)].filter(Boolean).join(" ") };
    if (!mediaAttrs.id) delete figureAttrs.id;
    if (mediaAttrs.link) figureAttrs.link = mediaAttrs.link;
    return `<figure ${attributesHtml(figureAttrs, "media")}>${element}${description}</figure>`;
  }
  if (name === "docviewer") {
    const d = context.directives || {};
    const docAttrs = { ...attrs };
    if (d.sources?.length) {
      const primary = d.sources[0];
      if (!docAttrs.src && primary.src) docAttrs.src = primary.src;
      if (!docAttrs.manifest && primary.manifest) docAttrs.manifest = primary.manifest;
      if (!docAttrs.format && primary.format) docAttrs.format = primary.format;
    }
    if (d.chapters?.length) {
      docAttrs.chapters = [
        ...(docAttrs.chapters || []),
        ...d.chapters.map((ch) => ({ page: Number(ch.page) || 1, title: String(ch.title || "") }))
      ];
    }
    return renderDocViewer(docAttrs, {
      language: options.language,
      height: options.docViewerConfig?.height,
      download: options.docViewerConfig?.download,
      interactive: options.docViewerConfig?.interactive,
      defer: options.docViewerConfig?.defer,
      caption: slots.body?.trim() || ""
    });
  }
  if (name === "imageviewer") {
    return renderImageViewer(attrs, {
      language: options.language,
      interactive: options.imageViewerConfig?.interactive,
      caption: slots.body?.trim() || ""
    });
  }
  if (name === "sponsor") {
    return renderSponsor(attrs, {
      language: options.language,
      channels: options.sponsorConfig?.channels,
      title: options.sponsorConfig?.title,
      description: options.sponsorConfig?.description,
      triggerLabel: options.sponsorConfig?.triggerLabel,
      interactive: options.sponsorConfig?.interactive,
      collapsed: options.sponsorConfig?.collapsed
    });
  }
  if (name === "taxonomy") {
    const kind = attrs.kind === "tags" ? "tags" : "categories";
    const resolved = typeof options.resolveTaxonomy === "function"
      ? options.resolveTaxonomy(kind, options.language)
      : [];
    const items = attrs.limit ? resolved.slice(0, attrs.limit) : resolved;
    if (!items.length) return "";
    const aria = attrs.label || (kind === "tags" ? "Tags" : "Categories");
    const cls = ["ep-taxonomy-links", attrs.class].filter(Boolean).join(" ");
    const idAttr = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
    const links = items.map((item) => `<a class="ep-taxonomy-link" href="${escapeHtml(item.url)}">${escapeHtml(item.label)}</a>`).join("");
    return `<nav${idAttr} class="${escapeHtml(cls)}" aria-label="${escapeHtml(aria)}">${links}</nav>`;
  }
  if (name === "object3d") {
    const d = context.directives || {};
    const object = {
      ...(d.model || {}),
      ...(d.camera || {}),
      ...(d.viewport || {}),
      ...attrs
    };
    if (d.views?.length) object.views = [...(object.views || []), ...d.views];
    if (d.hotspots?.length) object.hotspots = [...(object.hotspots || []), ...d.hotspots];
    const shape = object.shape || "icosahedron";
    const label = object.label || object.title || object.caption || `${ui.fallback} (${shape})`;
    const height = Number(object.height) || 300;
    const bodyCaption = slots.body?.trim();
    const captionHtml = bodyCaption
      ? `<figcaption class="ep-object3d__caption">${bodyCaption}</figcaption>`
      : object.caption ? `<figcaption class="ep-object3d__caption">${escapeHtml(object.caption)}</figcaption>` : "";
    const shapeAttr = object.shape ? "" : ` data-ep-shape="${escapeHtml(shape)}"`;
    for (const [key, min, max] of [["fov",10,140],["distance",1,50],["zoom",.3,6]]) {
      if (object[key]!=null && (!Number.isFinite(object[key]) || object[key]<min || object[key]>max))
        throw new Error("Invalid object3d camera "+key);
    }
    for(const key of ["views","hotspots"]) {
      const items=object[key]??[];
      if(!Array.isArray(items) || items.length>128) throw new Error("Invalid object3d "+key);
      for(const item of items) {
        const validPoint=(v,n)=>Array.isArray(v) && v.length===n && v.every(Number.isFinite);
        if(!item || typeof item!=="object" || Array.isArray(item) ||
          (key==="hotspots" && !validPoint(item.pos,3) && !item.part) ||
          (item.pan!=null && !validPoint(item.pan,2)) ||
          ["label","detail","part"].some(k=>item[k]!=null && typeof item[k]!=="string") ||
          ["rx","ry","duration","explode","zoom"].some(k=>item[k]!=null && !Number.isFinite(item[k])) ||
          (item.explode!=null && (item.explode<0 || item.explode>1)) || (item.zoom!=null && item.zoom<=0))
          throw new Error("Invalid object3d "+key+" entry");
      }
    }
    if(object.src && !/\.(?:glb|obj)(?:[?#]|$)/i.test(object.src)) throw new Error("Expected a GLB or OBJ model");
    const illustration = object.renderer === "layers" && object.poster;
    const surface = illustration
      ? `<div class="ep-planes" aria-hidden="true"><img src="${escapeHtml(object.poster)}" alt="" draggable="false">${object.foreground ? `<img src="${escapeHtml(object.foreground)}" alt="" draggable="false">` : ""}</div>`
      : `<canvas class="ep-object3d__canvas" aria-hidden="true"></canvas><div class="ep-object3d__fallback" aria-hidden="true">${object.poster?`<img src="${escapeHtml(object.poster)}" alt="" draggable="false" loading="lazy">`:`<span>${escapeHtml(label)}</span>`}</div>`;
    return `<figure ${attributesHtml(object, name)} data-ep-object3d="true"${shapeAttr}><div class="ep-object3d__viewport" role="img" aria-label="${escapeHtml(label)}" style="--ep-object3d-height:${height}px">${surface}</div>${captionHtml}</figure>`;
  }
  if (name === "flipcard") {
    const frontHtml = slots.front || slots.body || "";
    const backHtml = slots.back || "";
    const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
    const frontTitle = typeof attrs.title === "string" ? `<h3>${escapeHtml(attrs.title)}</h3>` : "";
    const backTitle = typeof attrs.backTitle === "string" ? `<h3>${escapeHtml(attrs.backTitle)}</h3>` : frontTitle;
    return `<article ${attributesHtml(attrs, name)} data-ep-flipcard="true" data-ep-flipped="false"><div class="ep-flipcard__inner" role="group" aria-label="${escapeHtml(attrs.label || attrs.title || ui.flip)}"><div class="ep-flipcard__face ep-flipcard__face--front">${eyebrow}${frontTitle}<div class="ep-flipcard__content">${frontHtml}</div></div><div class="ep-flipcard__face ep-flipcard__face--back">${backTitle}<div class="ep-flipcard__content">${backHtml}</div></div></div></article>`;
  }
  if (name === "carousel3d") {
    if (!panels.length) throw new Error('EdgePress "carousel3d" needs one or more nested "entry" blocks.');
    const height = Number(attrs.height) || 340;
    const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
    const titleHtml = typeof attrs.title === "string" ? `<h2>${escapeHtml(attrs.title)}</h2>` : "";
    const header = eyebrow || titleHtml ? `<header class="ep-block__header">${eyebrow}${titleHtml}</header>` : "";
    const slides = panels.map((panel, idx) => {
      const pTitle = panel.title || panel.label ? `<h3>${escapeHtml(panel.title || panel.label)}</h3>` : "";
      return `<article class="ep-carousel3d__slide" data-ep-active="${idx === 0}">${pTitle}${panel.content}</article>`;
    }).join("");

    const label = attrs.label || attrs.title || ui.fallback;
    return `<section ${attributesHtml(attrs, name)} data-ep-carousel3d="true" aria-roledescription="carousel" aria-label="${escapeHtml(label)}">${header}<div class="ep-carousel3d__viewport" role="group" aria-label="${escapeHtml(label)}" style="--ep-carousel3d-height:${height}px"><div class="ep-carousel3d__ring">${slides}</div></div></section>`;
  }
  if (name === "cube3d") {
    if (!panels.length) throw new Error('EdgePress "cube3d" needs one or more nested "panel" or "entry" blocks.');
    const limited = panels;
    const size = Number(attrs.size) || 260;
    const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
    const titleHtml = typeof attrs.title === "string" ? `<h2>${escapeHtml(attrs.title)}</h2>` : "";
    const header = eyebrow || titleHtml ? `<header class="ep-block__header">${eyebrow}${titleHtml}</header>` : "";
    const faces = limited.map((panel, idx) => {
      const pTitle = panel.title || panel.label ? `<h3>${escapeHtml(panel.title || panel.label)}</h3>` : "";
      return `<div class="ep-cube3d__face" data-face="${idx}">${pTitle}${panel.content}</div>`;
    }).join("");

    const label = attrs.label || attrs.title || ui.fallback;
    return `<section ${attributesHtml(attrs, name)} data-ep-cube3d="true" aria-label="${escapeHtml(label)}">${header}<div class="ep-cube3d__stage" role="group" aria-label="${escapeHtml(label)}" style="--ep-cube-size:${size}px"><div class="ep-cube3d__box">${faces}</div></div></section>`;
  }

  return defaultFrame(name, attrs, slots);
}

function renderComponent(node, config, options, name, definition = {}) {
  const attrs = node.transformAttributes(config);
  for (const [key, value] of Object.entries(attrs)) safeAttributeValue(value, key);
  if ((nativeSectionLayouts.has(attrs.layout) && name !== "section") || (nativeCollectionLayouts.has(attrs.layout) && name !== "collection")) {
    throw new Error(`Markdown layout "${attrs.layout}" is only available for ${nativeSectionLayouts.has(attrs.layout) ? "section" : "collection"}.`);
  }
  const context = blockContext(node, config, attrs, options, name);
  if (name === "entry") removeDuplicateEntryActions(context, attrs.href);
  if (attrs.view && (name === "section" || name === "collection")) {
    if (typeof options.renderView !== "function") throw new Error("Missing component view: " + attrs.view);
    if (name === "collection" && attrs.from === "posts" && !attrs.lang && !attrs.tag && !attrs.category && !attrs.offset && attrs.limit == null) {
      options.noteCompletePostIndex?.(node);
    }
    return rawHtml(options.renderView(context));
  }
  if (options.blockRenderers && Object.hasOwn(options.blockRenderers, name)) {
    const registered = options.blockRenderers[name];
    const render = typeof registered === "function" ? registered : registered?.render;
    if (typeof render !== "function") throw new Error(`EdgePress component "${name}" needs a render function.`);
    const html = render(context);
    if (html && typeof html.then === "function") throw new Error(`EdgePress component renderers must be synchronous: ${name}`);
    if (typeof html !== "string") throw new Error(`EdgePress component renderer must return HTML text: ${name}`);
    return rawHtml(html);
  }
  if (typeof options.renderBlock === "function") {
    const html = options.renderBlock(name, context);
    if (typeof html === "string") return rawHtml(html);
  }
  if (blockTags.has(name)) {
    if (name === "entry" && options.entryTagStack.length) {
      const html = defaultFrame(name, attrs, context.slots).replace(/^<article\b/, `<${options.entryTagStack.at(-1)}`).replace(/<\/article>$/, `</${options.entryTagStack.at(-1)}>`);
      return rawHtml(html);
    }
    if (name === "collection" && attrs.from === "posts" && !attrs.lang && !attrs.tag && !attrs.category && attrs.limit == null) {
      options.noteCompletePostIndex?.(node);
    }
    return rawHtml(renderBuiltinBlock(name, context, options));
  }
  const tag = /^[a-z][a-z0-9-]{0,20}$/.test(definition.tag || "section") ? definition.tag || "section" : "section";
  const className = typeof definition.className === "string" && safeClassPattern.test(definition.className) ? ` ${definition.className}` : "";
  let attributes = attributesHtml(attrs, name);
  attributes = attributes.replace(/^class="([^"]*)"/, (_, current) => `class="${current}${className}"`);
  return rawHtml(`<${tag} ${attributes}>${Object.values(context.slots).map((html) => html).join("")}</${tag}>`);
}

function customTagSchema(name, definition, options) {
  const attributes = {};
  for (const [key, value] of Object.entries(definition.attributes || {})) attributes[key] = typedAttribute(value, key);
  return {
    attributes,
    selfClosing: definition.selfClosing === true,
    transform(node, config) { return renderComponent(node, config, options, name, definition); }
  };
}

function editDistance(left, right) {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  return row[right.length];
}

function singularTagForm(name) {
  if (name.endsWith("ies")) return `${name.slice(0, -3)}y`;
  return name.replace(/(?:es|s)$/, "");
}

function assertDistinctTagNames(names) {
  const unique = [...new Set(names)].sort();
  for (let leftIndex = 0; leftIndex < unique.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < unique.length; rightIndex++) {
      const left = unique[leftIndex];
      const right = unique[rightIndex];
      const pluralPair = singularTagForm(left) === right || singularTagForm(right) === left;
      if (pluralPair || editDistance(left, right) <= 1) {
        throw new Error(`Markdown component names "${left}" and "${right}" are too similar. Choose names that are easy to distinguish.`);
      }
    }
  }
}

function anchor(ids, base) {
  let count = ids.get(base) || 0;
  if (!count) { ids.set(base, 1); return base; }
  let name;
  do { name = base + "-" + ++count; } while (ids.has(name));
  ids.set(base, count);
  ids.set(name, 1);
  return name;
}

const readingLabels = {
  en: ["Completed", "Incomplete", "Footnotes", "Back to reference"],
  "zh-CN": ["已完成", "待完成", "脚注", "返回引用"],
  "zh-TW": ["已完成", "待完成", "註腳", "回到引用"],
  ja: ["完了", "未完了", "脚注", "参照に戻る"]
};

function collectNotes(ast, ids, language) {
  const defs = new Map(), refs = new Map(), order = [];
  function walk(nodes) {
    for (const node of nodes) {
      if (node.type === "footnoteDef") {
        const key = node.attributes.id.toLowerCase();
        if (defs.has(key)) throw new Error("Duplicate footnote definition: " + key);
        defs.set(key, { id:anchor(ids, "fn-" + key), body:[] });
      } else if (node.type === "tag" && node.attributes.id) {
        ids.set(node.attributes.id, 1);
      }
      walk(node.children);
    }
  }
  walk(ast);
  return {order, defs, refs, labels:readingLabels[localeFamily(language)] || readingLabels.en};
}

function buildConfig(options, toc, headingIds, footnotes, internalLinks) {
  options.componentIndex ||= 0;
  options.entryTagStack ||= [];
  const family = localeFamily(options.language);
  const calloutTitles = calloutLabels[family] || calloutLabels.en;
  const nodes = {
    document: { transform(node, config) { return node.transformChildren(config); } },
    text: { transform(node) { return node.attributes.content || ""; } },
    hardBreak: { transform() { return makeTag("br"); } },
    paragraph: { transform(node, config) { return makeTag("p", {}, node.transformChildren(config)); } },
    blockquote: { transform(node, config) { return makeTag("blockquote", {}, node.transformChildren(config)); } },
    callout: {
      transform(node, config) {
        const tone = ["note", "tip", "important", "warning", "caution"].includes(node.attributes.tone) ? node.attributes.tone : "note";
        const heading = calloutTitles[tone] || tone;
        return makeTag("aside", { class: `ep-callout ep-callout--${tone}`, role: "note" }, [
          makeTag("p", { class: "ep-callout__title" }, [heading]),
          ...node.transformChildren(config)
        ]);
      }
    },
    list: {
      transform(node, config) {
        const attrs = node.attributes.ordered && node.attributes.start !== undefined ? { start: String(node.attributes.start) } : {};
        return makeTag(node.attributes.ordered ? "ol" : "ul", attrs, node.transformChildren(config));
      }
    },
    item: {
      transform(node, config) {
        if (typeof node.attributes.checked === "boolean") {
          const box = makeTag("input", {
            type: "checkbox",
            disabled: "",
            "aria-label": footnotes.labels[node.attributes.checked ? 0 : 1],
            ...(node.attributes.checked ? { checked: "" } : {})
          });
          return makeTag("li", { class: "ep-task-item" }, [box, " ", ...node.transformChildren(config)]);
        }
        return makeTag("li", {}, node.transformChildren(config));
      }
    },
    footnoteRef: {
      transform(node) {
        const key = node.attributes.id.toLowerCase();
        const note = footnotes.defs.get(key);
        if (!note) return "[^" + node.attributes.id + "]";
        if (!footnotes.refs.has(key)) {
          footnotes.order.push(key);
          footnotes.refs.set(key, {number:footnotes.order.length, ids:[]});
        }
        const ref = footnotes.refs.get(key);
        const id = anchor(headingIds, "fnref-" + key);
        ref.ids.push(id);
        return makeTag("sup", { class:"ep-footnote-ref", id }, [
          makeTag("a", { href:"#"+note.id, role:"doc-noteref", "aria-describedby":note.id }, ["[" + ref.number + "]"])
        ]);
      }
    },
    footnoteDef: {
      transform(node, config) {
        footnotes.defs.get(node.attributes.id.toLowerCase()).body = node.transformChildren(config);
        return "";
      }
    },
    em: { transform(node, config) { return makeTag("em", {}, node.transformChildren(config)); } },
    strong: { transform(node, config) { return makeTag("strong", {}, node.transformChildren(config)); } },
    del: { transform(node, config) { return makeTag("del", {}, node.transformChildren(config)); } },
    inlineCode: { transform(node) { return makeTag("code", {}, [node.attributes.content || ""]); } },
    hr: { transform() { return makeTag("hr"); } },
    table: {
      transform(node, config) {
        const rows = node.children || [];
        if (!rows.length) return makeTag("table");
        return makeTag("table", {}, [
          makeTag("thead", {}, [rows[0].transform(config)]),
          ...(rows.length > 1 ? [makeTag("tbody", {}, rows.slice(1).map((row) => row.transform(config)))] : [])
        ]);
      }
    },
    tr: { transform(node, config) { return makeTag("tr", {}, node.transformChildren(config)); } },
    td: {
      transform(node, config) {
        const align = ["left", "center", "right"].includes(node.attributes.align) ? { style: `text-align:${node.attributes.align}` } : {};
        return makeTag("td", align, node.transformChildren(config));
      }
    },
    heading: {
      transform(node, config) {
        const level = Number(node.attributes.level) || 1;
        const rawTitle = flattenText(node.children).trim();
        const explicitId = node.children.at(-1)?.type === "text" && rawTitle.match(/\s+\{#([A-Za-z][A-Za-z0-9_.:-]*)\}$/);
        const title = explicitId ? rawTitle.slice(0, explicitId.index).trim() : rawTitle;
        if (explicitId) removeTrailingHeadingId(node, explicitId[0]);
        const id = anchor(headingIds, explicitId?.[1] || slugifyHeading(title));
        if (level >= 2 && level <= 6) toc.push({ level, id, text: title });
        return makeTag(`h${level}`, { id }, node.transformChildren(config));
      }
    },
    fence: {
      transform(node) {
        const content = String(node.attributes.content || "");
        const rawLanguage = String(node.attributes.language || "text").trim();
        const language = /^[A-Za-z0-9_+.-]{1,32}$/.test(rawLanguage) ? rawLanguage : "text";
        if (language.toLowerCase() === "experience") {
          let experience;
          try { experience = normalizeMotionExperience(JSON.parse(content)); }
          catch (error) { throw new Error(`Invalid Markdown experience block: ${error.message}`); }
          return makeTag("div", { class: "ep-experience", "data-ep-experience": JSON.stringify(experience) });
        }
        const highlighted = typeof options.highlight === "function"
          ? options.highlight(content, language, options.highlightContext || {})
          : null;
        if (highlighted && typeof highlighted.then === "function") throw new Error("Markdown highlighters must be synchronous.");
        const code = highlighted == null ? content : rawHtml(highlighted);
        const codeEnabled = options.codeConfig?.enabled !== false;
        if (!codeEnabled) {
          return makeTag("pre", {}, [makeTag("code", { class: `language-${language}`, "data-lang": language }, [code])]);
        }
        const icon = (name) => makeTag("span", {
          class: `ep-icon ti ti-${name}`, "data-ep-icon": name, "aria-hidden": "true"
        });
        const label = copyLabels[localeFamily(options.language)];
        const copy = (options.copyCode === false || options.codeConfig?.copy === false) ? [] : [
          makeTag("button", { type: "button", class: "ep-code-copy", "data-copy-code": "", hidden: "" }, [
            icon("copy"), makeTag("span", { class: "ep-code-copy-label" }, [label])
          ])
        ];
        return makeTag("div", { class: "ep-code-block" }, [
          makeTag("div", { class: "ep-code-bar" }, [
            makeTag("span", { class: "ep-code-lang" }, [icon("code"), language]), ...copy
          ]),
          makeTag("pre", {}, [makeTag("code", { class: `language-${language}`, "data-lang": language }, [code])])
        ]);
      }
    },
    link: {
      transform(node, config) {
        const attrs = node.transformAttributes(config);
        const candidate = String(attrs.href || "").trim();
        if (!candidate || candidate === "#" || !markdownUrl(candidate)) return node.transformChildren(config);
        const href = candidate;
        const external = /^https?:\/\//i.test(href);
        if (!external && href.startsWith("/") && !href.startsWith("//")) internalLinks.add(href.split(/[?#]/, 1)[0]);
        return makeTag("a", { ...attrs, href, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}) }, node.transformChildren(config));
      }
    },
    image: {
      transform(node, config) {
        const attrs = node.transformAttributes(config);
        const candidate = String(attrs.src || "").trim();
        if (!candidate || candidate === "#" || !markdownUrl(candidate, true)) return [attrs.alt || ""];
        const src = candidate;
        return makeTag("img", { ...attrs, src, loading: "lazy", decoding: "async" });
      }
    },
    th: {
      transform(node, config) {
        const { align, ...rest } = node.transformAttributes(config);
        const style = ["left", "center", "right"].includes(align) ? { style: `text-align:${align}` } : {};
        return makeTag("th", { ...rest, ...style, scope: "col" }, node.transformChildren(config));
      }
    }
  };
  const tags = {};
  const blockDefinitions = { ...(options.themeBlocks || {}), ...(options.blockRenderers || {}) };
  tags.section = customTagSchema("section", { attributes: sectionAttributes }, options);
  tags.collection = customTagSchema("collection", { attributes: collectionAttributes }, options);
  tags.entry = customTagSchema("entry", { attributes: entryAttributes }, options);
  tags.tabs = customTagSchema("tabs", { attributes: interactionAttributes }, options);
  tags.accordion = customTagSchema("accordion", { attributes: interactionAttributes }, options);
  tags.details = customTagSchema("details", { attributes: detailsAttributes }, options);
  tags.media = customTagSchema("media", { attributes: mediaAttributes }, options);
  tags.video = customTagSchema("video", { attributes: mediaAttributes }, options);
  tags.docviewer = customTagSchema("docviewer", { attributes: docViewerAttributes }, options);
  tags.imageviewer = customTagSchema("imageviewer", { attributes: imageViewerAttributes }, options);
  tags.sponsor = customTagSchema("sponsor", { attributes: sponsorAttributes }, options);
  tags.taxonomy = customTagSchema("taxonomy", { selfClosing: true, attributes: taxonomyAttributes }, options);
  tags.scene = customTagSchema("scene", { attributes: sceneAttributes }, options);
  tags.layer3d = customTagSchema("layer3d", { attributes: layer3dAttributes }, options);
  tags.object3d = customTagSchema("object3d", { attributes: object3dAttributes }, options);
  const childSchemas = {
    source: attributesFor(["src", "type", "manifest", "format"]),
    track: attributesFor(["src", "lang", "label", "kind", "default"]),
    chapter: attributesFor(["time", "page", "title"]),
    model: attributesFor(["src", "manifest", "shape", "scale", "clip", "material", "format"]),
    camera: attributesFor(["fov", "distance", "zoom"]),
    viewport: attributesFor(["renderer", "shading", "lighting", "gizmo", "grid", "hud", "wireframe", "threeModule"]),
    view: attributesFor(["label", "rx", "ry", "zoom", "pan", "explode", "duration"]),
    hotspot: attributesFor(["part", "pos", "label", "detail", "rx", "ry", "zoom", "explode"])
  };
  childSchemas.track.kind = typedAttribute({ type: "enum", values: ["subtitles", "captions", "descriptions", "chapters", "metadata"] }, "kind");
  childSchemas.view.explode = typedAttribute({ type: "number" }, "explode");
  childSchemas.hotspot.explode = typedAttribute({ type: "number" }, "explode");
  childSchemas.model.format = typedAttribute({ type: "enum", values: ["glb", "gltf", "obj"] }, "format");
  for (const [childName, childAttrs] of Object.entries(childSchemas)) {
    tags[childName] = {
      selfClosing: true,
      attributes: childAttrs,
      transform() { throw new Error(`Markdown "${childName}" directive must be nested inside its parent component.`); }
    };
  }
  tags.flipcard = customTagSchema("flipcard", { attributes: flipcardAttributes }, options);
  tags.carousel3d = customTagSchema("carousel3d", { attributes: carousel3dAttributes }, options);
  tags.cube3d = customTagSchema("cube3d", { attributes: cube3dAttributes }, options);
  tags.mount = customTagSchema("mount", {
    selfClosing: true,
    attributes: { ...mountAttributes, widget: typedAttribute({ type: "string", required: true, matches: /^[a-z][a-z0-9-]{0,47}$/ }, "widget") }
  }, options);
  tags.panel = { attributes: panelAttributes, transform(node, config) { return makeTag("div", {}, node.transformChildren(config)); } };
  tags.slot = {
    attributes: { name: typedAttribute({ type: "string", required: true }, "name") },
    transform(node, config) { return rawHtml(renderHtmlTree(node.transformChildren(config))); }
  };
  tags.button = {
    selfClosing: true,
    attributes: { label: typedAttribute({ type: "string", required: true }, "label"), href: typedAttribute({ type: "url", required: true }, "href"), variant: typedAttribute({ type: "enum", values: ["primary", "secondary"] }, "variant") },
    transform(node, config) {
      const attrs = node.transformAttributes(config);
      const href = String(attrs.href || "").trim();
      if (!href || href === "#" || !isSafeUrl(href)) {
        return makeTag("span", { class: `ep-button ep-button--${attrs.variant || "primary"}` }, [attrs.label || ""]);
      }
      const external = /^https?:\/\//i.test(href);
      return makeTag("a", { class: `ep-button ep-button--${attrs.variant || "primary"}`, href, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}) }, [attrs.label || ""]);
    }
  };
  tags.badge = {
    selfClosing: true,
    attributes: { label: typedAttribute({ type: "string", required: true }, "label"), tone: typedAttribute({ type: "enum", values: ["brand", "neutral", "success", "warning", "danger"], default: "neutral" }, "tone") },
    transform(node, config) { const attrs = node.transformAttributes(config); return makeTag("span", { class: `ep-badge ep-badge--${attrs.tone || "neutral"}` }, [attrs.label || ""]); }
  };
  tags.icon = {
    selfClosing: true,
    attributes: { name: typedAttribute({ type: "string", required: true, matches: /^[a-z0-9-]{1,48}$/i }, "name") },
    transform(node, config) { const { name } = node.transformAttributes(config); return makeTag("span", { class: `ep-icon ti ti-${name}`, "data-ep-icon": name, "aria-hidden": "true" }); }
  };
  tags.kbd = {
    selfClosing: true,
    attributes: { label: typedAttribute({ type: "string", required: true }, "label") },
    transform(node, config) { return makeTag("kbd", {}, [node.transformAttributes(config).label || ""]); }
  };
  tags.num = {
    selfClosing: true,
    attributes: { value: typedAttribute({ type: "string", required: true }, "value") },
    transform(node, config) { return makeTag("code", { class: "ep-number" }, [node.transformAttributes(config).value || ""]); }
  };
  for (const [name, definition] of Object.entries(blockDefinitions)) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(name)) throw new Error(`Invalid Markdown component name: ${name}`);
    tags[name] = customTagSchema(name, definition, options);
  }
  assertDistinctTagNames(Object.keys(tags));
  return { nodes, tags };
}

export function renderMarkdown(markdown, options = {}) {
  const source = String(markdown || "").replace(/\r\n?/g, "\n");
  const ast = parseMarkdown(source, options.file || "");
  const toc = [];
  const topLevel = new Set(ast);
  let hasCompletePostIndex = false;
  const headingIds = options.headingIds instanceof Map ? options.headingIds : new Map();
  const footnotes = collectNotes(ast, headingIds, options.language);
  const internalLinks = new Set();
  const config = buildConfig({ ...options, noteCompletePostIndex(node) {
    if (topLevel.has(node)) hasCompletePostIndex = true;
  } }, toc, headingIds, footnotes, internalLinks);
  const slots = {};
  const body = [];
  for (const node of ast || []) {
    if (node.type === "tag" && node.tag === "slot") {
      const { name } = node.transformAttributes(config);
      if (!/^[a-z][a-z0-9_-]{0,39}$/.test(name)) throw new Error(`Invalid template slot name: ${name}`);
      if (Object.hasOwn(slots, name)) throw new Error(`Template slot "${name}" is declared more than once.`);
      slots[name] = renderHtmlTree(node.transformChildren(config));
    } else {
      if (node.type === "tag" && (["entry", "panel"].includes(node.tag) || allStructuredChildren.has(node.tag))) throw new Error(`Markdown "${node.tag}" blocks must be nested inside their parent component.`);
      if (node.type === "tag" && !node.selfClosing && config.tags[node.tag]?.selfClosing) throw new Error(`Markdown component "${node.tag}" must be self-closing.`);
      body.push(node.transform(config));
    }
  }
  if (footnotes.defs.size) {
    const ids = new Set([...footnotes.order, ...footnotes.defs.keys()]);
    const items = Array.from(ids, key => {
      const {id, body:content} = footnotes.defs.get(key);
      const refs = footnotes.refs.get(key);
      const links = refs?.ids.map((name,i) => makeTag("a", {
        class:"ep-footnote-back", href:"#"+name, role:"doc-backlink",
        "aria-label":footnotes.labels[3] + " " + refs.number + (refs.ids.length > 1 ? "." + (i+1) : "")
      }, ["↩"+(refs.ids.length > 1 ? i+1 : "")])) || [];
      return makeTag("li", {id}, [...content, ...links.flatMap(link => [" ",link])]);
    });
    body.push(makeTag("section", {class:"ep-footnotes",role:"doc-endnotes","aria-label":footnotes.labels[2]}, [makeTag("ol",{},items)]));
  }
  return { html: renderHtmlTree(body), toc, slots, hasCompletePostIndex, links: [...internalLinks] };
}
export { blockNames };
