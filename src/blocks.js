import { escapeHtml } from "./content.js";
import { createHash } from "node:crypto";

const ELEMENTS = new Map([
  ["container", "div"], ["section", "section"], ["heading", "h2"], ["text", "p"],
  ["link", "a"], ["button", "button"], ["image", "img"], ["icon", "span"], ["video", "video"],
  ["audio", "audio"], ["list", "ul"], ["item", "li"], ["divider", "hr"],
  ["spacer", "div"], ["input", "input"], ["textarea", "textarea"],
  ["select", "select"], ["option", "option"], ["custom", "div"], ["component", "div"]
]);
const FORBIDDEN_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "base", "meta", "link", "template", "noscript"
]);
const STYLE_NAME = /^(?:--[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9-]*)$/;
const SAFE_CSS_VALUE = /^(?!.*(?:url\s*\(|expression\s*\(|javascript:|@import|[<>;{}]))[\s\S]{0,300}$/i;
const SAFE_URL = /^(?:https?:\/\/|mailto:|tel:|\/|\.\/|\.\.\/|#)/i;
const STATE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;
const autoStates = { hover: ":hover", focus: ":focus-visible", pressed: ":active", disabled: ":disabled" };
const customRenderers = new Map();

/** Register trusted site-authored element renderers. Content files never execute JavaScript. */
export function registerElementType(name, renderer, options = {}) {
  const type = String(name || "");
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(type) || ELEMENTS.has(type) || typeof renderer !== "function") {
    throw new Error("A custom element requires a new lowercase name and a renderer function");
  }
  const entry = { type, renderer, assets: Array.isArray(options.assets) ? options.assets : [], editor: options.editor && typeof options.editor === "object" ? options.editor : null };
  const previous = customRenderers.get(type);
  customRenderers.set(type, entry);
  return () => {
    if (customRenderers.get(type) !== entry) return;
    if (previous) customRenderers.set(type, previous);
    else customRenderers.delete(type);
  };
}

export function getRegisteredElementTypes() {
  return [...customRenderers.values()].filter((entry) => entry.editor).map(({ type, editor }) => ({ type, ...structuredClone(editor) }));
}

export function sanitizeElementStyle(style = {}) {
  if (!style || typeof style !== "object" || Array.isArray(style)) return "";
  return Object.entries(style)
    .filter(([name, value]) => STYLE_NAME.test(name) && (typeof value === "string" || typeof value === "number"))
    .map(([name, value]) => [name.startsWith("--") ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), String(value).trim()])
    .filter(([, value]) => SAFE_CSS_VALUE.test(value))
    .map(([name, value]) => `${name}:${escapeHtml(value)}`)
    .join(";");
}

function safeUrl(value) {
  const url = String(value || "").trim();
  return SAFE_URL.test(url) ? url : "";
}

function safeTag(value, fallback) {
  const tag = String(value || fallback).toLowerCase();
  return /^[a-z][a-z0-9-]{0,30}$/.test(tag) && !FORBIDDEN_TAGS.has(tag) ? tag : fallback;
}

function safeAttributes(props = {}) {
  const attrs = [];
  for (const name of ["id", "name", "placeholder", "aria-label", "role", "title", "value", "type", "autocomplete", "for", "min", "max", "step", "tabindex", "dir", "lang"]) {
    const value = props[name];
    if (value === undefined || value === null || typeof value === "object") continue;
    attrs.push(`${name}="${escapeHtml(value)}"`);
  }
  for (const [name, value] of Object.entries(props.attributes || {})) {
    if (!/^(?:aria-[a-z-]+|data-[a-z0-9_-]+)$/.test(name) || typeof value === "object") continue;
    attrs.push(`${name}="${escapeHtml(value)}"`);
  }
  if (props.hidden === true) attrs.push("hidden");
  if (props.disabled === true) attrs.push("disabled");
  return attrs;
}

function addStateRules(node, context) {
  if (!node.states || typeof node.states !== "object" || Array.isArray(node.states)) return;
  for (const [name, state] of Object.entries(node.states)) {
    if (!STATE_NAME.test(name) || !state || typeof state !== "object") continue;
    const style = sanitizeElementStyle(state.style || state.props?.style);
    if (!style) continue;
    const selector = autoStates[name]
      ? `[data-ep-id="${node.id}"]${autoStates[name]}`
      : `[data-ep-id="${node.id}"][data-ep-state="${name}"]`;
    context.css.push(`${selector}{${style}}`);
  }
}

function addResponsiveRules(node, context) {
  const responsive = node.responsive || node.props?.responsive;
  if (!responsive || typeof responsive !== "object" || Array.isArray(responsive)) return;
  const breakpoints = context.breakpoints;
  for (const [viewport, config] of Object.entries(responsive)) {
    const max = Number(config?.maxWidth ?? breakpoints[viewport]);
    const min = Number(config?.minWidth ?? (viewport === "tablet" ? breakpoints.mobile + 1 : NaN));
    const style = sanitizeElementStyle(config?.style || config);
    if (!style || !Number.isFinite(max) && !Number.isFinite(min)) continue;
    const media = Number.isFinite(max) && Number.isFinite(min)
      ? `(min-width:${min}px) and (max-width:${max}px)`
      : Number.isFinite(max) ? `(max-width:${max}px)` : `(min-width:${min}px)`;
    context.css.push(`@media ${media}{[data-ep-id="${node.id}"]{${style}}}`);
  }
}

function attrsFor(node, props, type) {
  const id = String(node.id);
  const extraClasses = String(props.className || "").trim().split(/\s+/).filter(Boolean);
  for (const name of extraClasses) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(name)) throw new Error(`Invalid CSS class name: ${name}`);
  }
  const attrs = [
    `class="${escapeHtml(["ep-element", `ep-element--${type}`, ...(type === "icon" ? ["ep-icon"] : []), ...extraClasses].join(" "))}"`,
    `data-ep-id="${escapeHtml(id)}"`,
    `data-ep-type="${escapeHtml(type)}"`
  ];
  attrs.push(...safeAttributes(props));
  if (["input", "textarea", "select"].includes(type)) {
    const accessibleName = String(props.accessibleName || props["aria-label"] || "").trim();
    if (!accessibleName) throw new Error(`${type} element "${node.id || "(unknown)"}" needs an accessible name`);
    if (!String(props["aria-label"] || "").trim()) attrs.push(`aria-label="${escapeHtml(accessibleName)}"`);
  }
  for (const [key, value] of [["interactions", node.interactions], ["animation", node.animation], ["bindings", node.bindings || props.bindings]]) {
    if (key === "interactions" && Array.isArray(value) && value.length) attrs.push(`data-ep-interactions="${escapeHtml(JSON.stringify(value))}"`);
    if (key === "animation" && value) attrs.push(`data-ep-animation="${escapeHtml(JSON.stringify(value))}"`);
    if (key === "bindings" && value && Object.keys(value).length) attrs.push(`data-ep-bindings="${escapeHtml(JSON.stringify(value))}"`);
  }
  if (node.state) attrs.push(`data-ep-state="${escapeHtml(node.state)}"`);
  if (node.component) attrs.push(`data-ep-component="${escapeHtml(node.component)}"`);
  return attrs;
}

function cloneComponentNode(node, idMap, parameters) {
  const clone = structuredClone(node);
  const rewriteTarget = (value) => {
    if (typeof value === "string" && value.startsWith("#") && idMap.has(value.slice(1))) return `#${idMap.get(value.slice(1))}`;
    if (Array.isArray(value)) return value.map(rewriteTarget);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewriteTarget(item)]));
    return value;
  };
  const substitute = (value) => typeof value === "string"
    ? value.replace(/\{\{\s*([A-Za-z0-9_-]+)\s*\}\}/g, (match, name) => parameters[name] === undefined ? match : String(parameters[name]))
    : value;
  function visit(item) {
    if (!item || typeof item !== "object") return;
    item.id = idMap.get(String(item.id)) || item.id;
    item.props = Object.fromEntries(Object.entries(item.props || {}).map(([key, value]) => [key, typeof value === "object" && value !== null ? visitValue(value) : substitute(value)]));
    item.interactions = rewriteTarget(item.interactions);
    item.animation = rewriteTarget(item.animation);
    item.bindings = rewriteTarget(item.bindings);
    item.children = Array.isArray(item.children) ? item.children : [];
    for (const child of item.children) visit(child);
  }
  function visitValue(value) {
    if (Array.isArray(value)) return value.map(visitValue);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, substitute(item)]));
    return substitute(value);
  }
  visit(clone);
  return clone;
}

function collectComponentIds(elements, ids = []) {
  for (const element of elements || []) {
    if (element?.id) ids.push(String(element.id));
    collectComponentIds(element?.children, ids);
  }
  return ids;
}

function renderNode(node, context, depth = 0, componentStack = []) {
  if (depth > context.maxDepth) throw new Error(`Element layout nesting exceeds ${context.maxDepth} levels`);
  if (!node || typeof node !== "object" || Array.isArray(node)) throw new Error("Every element must be an object");
  context.count++;
  if (context.count > context.maxElements) throw new Error(`Element layout exceeds ${context.maxElements} elements`);

  const type = String(node.type || "container");
  const custom = customRenderers.get(type);
  const renderer = custom?.renderer;
  const defaultTag = ELEMENTS.get(type);
  if (!defaultTag && !renderer) throw new Error(`Unsupported element type: ${type}`);
  const id = String(node.id || `ep-element-${context.count}`);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(id)) throw new Error(`Invalid element id: ${id}`);
  if (context.ids.has(id)) throw new Error(`Duplicate element id: ${id}`);
  context.ids.add(id);

  const props = node.props && typeof node.props === "object" && !Array.isArray(node.props) ? node.props : {};
  const tag = type === "custom"
    ? safeTag(props.tag, "div")
    : type === "heading"
      ? `h${Math.min(6, Math.max(1, Number(props.level) || 2))}`
      : defaultTag || "div";
  const attrs = attrsFor(node, props, type);
  let children = (Array.isArray(node.children) ? node.children : []).map((child) => renderNode(child, context, depth + 1, componentStack)).join("");
  context.features.interactions ||= Array.isArray(node.interactions) && node.interactions.length > 0;
  context.features.animations ||= Boolean(node.animation);
  context.features.bindings ||= Boolean(node.bindings || props.bindings);
  context.features.elements++;
  for (const asset of custom?.assets || []) {
    if (!asset || typeof asset !== "object" || !/^[a-z][a-z0-9-]{0,40}$/.test(String(asset.id || "")) || typeof asset.directory !== "string") {
      throw new Error(`Custom element "${type}" declares an invalid asset bundle`);
    }
    context.features.extensions.set(asset.id, asset);
  }
  const baseStyle = sanitizeElementStyle(props.style);
  if (baseStyle) context.css.push(`[data-ep-id="${escapeHtml(id)}"]{${baseStyle}}`);
  addResponsiveRules(node, context);
  addStateRules(node, context);

  if (type === "component") {
    const componentName = String(props.component || node.component || "");
    const definition = context.components[componentName];
    if (!definition || !Array.isArray(definition.elements)) throw new Error(`Missing component definition: ${componentName || "(unnamed)"}`);
    if (componentStack.includes(componentName)) throw new Error(`Circular component reference: ${[...componentStack, componentName].join(" -> ")}`);
    const parameters = { ...(definition.parameters || {}), ...(props.parameters || {}) };
    const prefix = createHash("sha256").update(`${id}|${componentName}`).digest("hex").slice(0, 12);
    const sourceIds = collectComponentIds(definition.elements);
    const idMap = new Map(sourceIds.map((sourceId) => [sourceId, `cp-${prefix}-${createHash("sha1").update(sourceId).digest("hex").slice(0, 12)}`]));
    const scoped = definition.elements.map((child) => cloneComponentNode(child, idMap, parameters));
    const componentHtml = scoped.map((child) => renderNode(child, context, depth + 1, [...componentStack, componentName])).join("");
    const componentAttrs = attrs.filter((attr) => !attr.startsWith("data-ep-component="));
    return `<div ${componentAttrs.join(" ")} data-ep-component="${escapeHtml(componentName)}" data-ep-component-instance="${escapeHtml(id)}">${componentHtml}${children}</div>`;
  }

  if (renderer) {
    const output = renderer({ node, props, children, tag, attributes: attrs.join(" "), escapeHtml });
    if (typeof output !== "string") throw new Error(`Custom element renderer "${type}" must return HTML`);
    if (/<svg\b/i.test(output)) throw new Error(`Custom element renderer "${type}" cannot emit inline SVG; use a Tabler icon or a raster image asset`);
    return output;
  }
  if (type === "image") {
    if (!Object.hasOwn(props, "alt")) throw new Error(`Image element "${node.id || "(unknown)"}" must define alt text; use an empty string only when the image is decorative`);
    const src = safeUrl(props.src);
    const alt = String(props.alt ?? "");
    if (!src) throw new Error(`Image element "${node.id || "(unknown)"}" needs a valid source URL`);
    if (!alt.trim() && props.decorative !== true) throw new Error(`Image element "${node.id || "(unknown)"}" needs meaningful alt text or an explicit decorative setting`);
    const loading = props.loading === "eager" ? "eager" : "lazy";
    const dimensions = ["width", "height"].filter((key) => Number.isFinite(Number(props[key])) && Number(props[key]) > 0)
      .map((key) => `${key}="${Math.floor(Number(props[key]))}"`).join(" ");
    const decorative = props.decorative === true ? ' role="presentation"' : "";
    return `<img ${attrs.join(" ")} src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${decorative} loading="${loading}" decoding="async" ${dimensions}>`;
  }
  if (type === "icon") {
    const name = String(props.name || "").trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`Invalid Tabler icon name: ${name || "(empty)"}`);
    const label = String(props["aria-label"] || "").trim();
    const iconAttrs = attrs.map((attribute) => attribute.startsWith('class="')
      ? attribute.replace(/"$/, ` ti ti-${escapeHtml(name)}"`)
      : attribute);
    iconAttrs.push(`data-ep-icon="${escapeHtml(name)}"`);
    if (label) iconAttrs.push('role="img"');
    else iconAttrs.push('aria-hidden="true"');
    const size = Number(props.size);
    const dimensions = Number.isFinite(size) && size > 0 && size <= 512 ? ` style="font-size:${Math.round(size)}px"` : "";
    return `<span ${iconAttrs.join(" ")}${dimensions}></span>`;
  }
  if (type === "video" || type === "audio") {
    const src = safeUrl(props.src);
    const controls = props.controls === false ? "" : " controls";
    const poster = type === "video" && safeUrl(props.poster) ? ` poster="${escapeHtml(safeUrl(props.poster))}"` : "";
    const accessibleName = String(props.accessibleName || props["aria-label"] || "").trim();
    if (!src) throw new Error(`${type} element "${node.id || "(unknown)"}" needs a valid source URL`);
    if (!accessibleName && !children.trim()) throw new Error(`${type} element "${node.id || "(unknown)"}" needs an accessible name or a text alternative`);
    if (props.controls === false) throw new Error(`${type} element "${node.id || "(unknown)"}" must keep native keyboard-operable controls`);
    const label = accessibleName ? ` aria-label="${escapeHtml(accessibleName)}"` : "";
    return `<${tag} ${attrs.join(" ")} src="${escapeHtml(src)}"${label}${poster}${controls} preload="none">${children}</${tag}>`;
  }
  if (type === "link" || type === "button") {
    const href = safeUrl(props.href);
    const external = /^https?:\/\//i.test(href);
    const label = escapeHtml(props.text || "");
    if (type === "link") {
      if (!href) throw new Error(`Link element "${node.id || "(unknown)"}" needs a valid destination URL`);
      return `<a ${attrs.join(" ")} href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}${children}</a>`;
    }
    if (href) return `<a ${attrs.join(" ")} href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}${children}</a>`;
    return `<button ${attrs.join(" ")} type="button">${label}${children}</button>`;
  }
  if (type === "input") {
    const inputType = /^(text|search|email|url|number|checkbox|radio|file|tel|date|password)$/.test(props.inputType) ? props.inputType : "text";
    return `<input ${attrs.join(" ")} type="${inputType}">`;
  }
  if (type === "spacer") return `<div ${attrs.join(" ")} aria-hidden="true"></div>`;
  if (type === "divider") return `<hr ${attrs.join(" ")}>`;
  if (type === "textarea" || type === "option") return `<${tag} ${attrs.join(" ")}>${escapeHtml(props.text || "")}</${tag}>`;
  return `<${tag} ${attrs.join(" ")}>${escapeHtml(props.text || "")}${children}</${tag}>`;
}

function createContext(options = {}) {
  return {
    count: 0,
    ids: new Set(),
    css: [],
    features: { interactions: false, animations: false, bindings: false, elements: 0, extensions: new Map() },
    maxElements: options.maxElements ?? 2000,
    maxDepth: options.maxDepth ?? 40,
    breakpoints: { mobile: 640, tablet: 960, ...(options.breakpoints || {}) },
    components: options.components && typeof options.components === "object" ? options.components : {}
  };
}

function readElements(tree) {
  const elements = Array.isArray(tree) ? tree : tree?.elements;
  if (!Array.isArray(elements)) throw new Error("Element layout must include an elements array");
  return elements;
}

export function validateElementTree(tree, options = {}) {
  const context = createContext(options);
  for (const element of readElements(tree)) renderNode(element, context);
  return { count: context.count, interactions: context.features.interactions, animations: context.features.animations, bindings: context.features.bindings };
}

export function renderElementTree(tree, options = {}) {
  const context = createContext({ ...options, breakpoints: tree?.design?.breakpoints || options.breakpoints });
  const html = readElements(tree).map((element) => renderNode(element, context)).join("\n");
  const css = context.css.filter(Boolean).join("");
  const style = css ? `<style data-ep-responsive>${css}</style>` : "";
  return {
    html: `${style}<div class="ep-elements">${html}</div>`,
    elementCount: context.count,
    usesInteractions: context.features.interactions,
    usesAnimations: context.features.animations,
    usesBindings: context.features.bindings,
    extensions: [...context.features.extensions.values()]
  };
}

export function createEmptyElementLayout() {
  return { version: 1, design: { breakpoints: { mobile: 640, tablet: 960 } }, elements: [] };
}
