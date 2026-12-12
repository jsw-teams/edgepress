import { escapeHtml } from "./content.js";

const builtInLayouts = new Set([
  "hero", "cards", "steps", "split", "callout", "feature", "tiles", "timeline", "metrics", "faq", "action", "links",
  "bento", "card", "band", "tabs", "accordion", "details", "gallery", "mount"
]);

export const markdownLayoutNames = builtInLayouts;

export function isMarkdownLayoutVariant(name) {
  return markdownLayoutNames.has(name);
}

function parseValue(value) {
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value); } catch { throw new Error("Invalid quoted Markdown directive value"); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  return value;
}

/** Parse a safe, generic directive header without mapping every value to a whitelist. */
export function parseMarkdownDirective(line) {
  const match = /^(:{3,})\s+([a-z][a-z0-9-]*)(.*)$/.exec(String(line || "").trim());
  if (!match) return null;
  const [, fence, name, tail] = match;
  const attrs = {};
  const tokens = tail.match(/#[A-Za-z][A-Za-z0-9_-]{0,63}|[A-Za-z][A-Za-z0-9_-]*=(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s]+)/g) || [];
  const residue = tail.replace(/#[A-Za-z][A-Za-z0-9_-]{0,63}|[A-Za-z][A-Za-z0-9_-]*=(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s]+)/g, "").trim();
  if (residue) {
    const quoted = /^(?:"([^"\r\n]{1,120})"|'([^'\r\n]{1,120})')$/.exec(residue);
    const shorthand = /^([a-z][a-z0-9-]{0,40})$/i.exec(residue);
    if (quoted && !attrs.label) attrs.label = quoted[1] || quoted[2];
    else if (shorthand && !attrs.variant) attrs.variant = shorthand[1].toLowerCase();
    else throw new Error(`Invalid Markdown directive header: ${line}`);
  }
  for (const token of tokens) {
    if (token.startsWith("#")) {
      if (attrs.id) throw new Error("A Markdown directive may declare only one id");
      attrs.id = token.slice(1);
      continue;
    }
    const index = token.indexOf("=");
    const rawKey = token.slice(0, index);
    const normalizedKey = rawKey.toLowerCase();
    const key = ["id", "class", "variant", "align", "surface", "gap", "tone", "cols", "ratio", "widget", "label", "href", "src", "url", "endpoint", "icon", "status", "tags", "level", "track"].includes(normalizedKey)
      ? normalizedKey
      : rawKey;
    const value = parseValue(token.slice(index + 1));
    if (Object.keys(attrs).some((existing) => existing.toLowerCase() === normalizedKey)) throw new Error(`Duplicate Markdown directive attribute: ${key}`);
    if (/^on[a-z]/i.test(key)) throw new Error(`Executable Markdown directive property is not allowed: ${key}`);
    if (["id", "class"].includes(normalizedKey) && !/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(value)) throw new Error(`Invalid Markdown directive ${key}`);
    if (typeof value !== "string" || value.length > 240 || /[<>\u0000-\u001f]/.test(value)) throw new Error(`Unsafe Markdown directive value for ${key}`);
    if (/^(?:href|src|url|endpoint|apibase)$/i.test(normalizedKey) && value && !/^(?:https?:\/\/|\/|\.\/|\.\.\/|#|mailto:|tel:)/i.test(value)) throw new Error(`Unsafe URL in Markdown directive property: ${key}`);
    if (/^\s*javascript\s*:/i.test(value)) throw new Error(`Executable URL is not allowed in Markdown directive property: ${key}`);
    attrs[key] = value;
  }
  return { fence, name, attrs, unknown: !builtInLayouts.has(name) };
}

function cssToken(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

function slotParts(source, renderPart) {
  const lines = String(source || "").split("\n");
  const slots = [];
  let active = "body";
  let buffer = [];
  let inFence = false;
  let nestedDepth = 0;
  const flush = () => { if (buffer.length) slots.push({ name: active, html: renderPart(buffer.join("\n")) }); buffer = []; };
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (!inFence) {
      const closing = /^\s*(:{3,})\s*$/.exec(line);
      if (closing && nestedDepth > 0) nestedDepth--;
      else if (parseMarkdownDirective(line.trim())) nestedDepth++;
    }
    const slot = !inFence && nestedDepth === 0 && /^\s*@([a-z][a-z0-9_-]{0,31})\s*$/.exec(line);
    if (slot) {
      flush(); active = slot[1];
      continue;
    }
    buffer.push(line);
  }
  flush();
  return slots;
}

function renderSlot(slot) {
  const name = cssToken(slot.name);
  return `<div class="ep-block__slot ep-block__slot--${name}">${slot.html}</div>`;
}

function attrsHtml(attrs, themeBlocks = {}, blockName = "") {
  const classes = ["ep-block", ...(blockName ? [`ep-block--${cssToken(blockName)}`, `ep-layout--${cssToken(blockName)}`] : [])];
  const dataAttrs = [];
  if (attrs.id) dataAttrs.push(`id="${escapeHtml(attrs.id)}"`);
  for (const [key, raw] of Object.entries(attrs)) {
    if (key === "id") continue;
    const value = String(raw);
    const token = cssToken(value);
    if (key === "variant") classes.push(`ep-variant--${token}`, `ep-layout--variant-${token}`);
    if (["surface", "align", "gap", "tone"].includes(key)) classes.push(`ep-${key}--${token}`);
    if (key === "cols" && /^\d{1,2}$/.test(value)) classes.push(`ep-cols-${Number(value)}`);
    if (key === "ratio" && /^\d{1,2}:\d{1,2}$/.test(value)) classes.push(`ep-ratio-${value.replace(":", "-")}`);
    dataAttrs.push(`data-ep-${cssToken(key)}="${escapeHtml(value)}"`);
  }
  const definition = themeBlocks?.[blockName];
  if (definition && typeof definition.className === "string" && /^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/.test(definition.className)) classes.push(...definition.className.split(/\s+/));
  if (attrs.class && /^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/.test(attrs.class)) {
    classes.push(...attrs.class.split(/\s+/));
    dataAttrs.splice(dataAttrs.findIndex((item) => item.startsWith('data-ep-class=')), 1);
  }
  return `class="${classes.join(" ")}" ${dataAttrs.join(" ")}`.trim();
}

function frame(name, attrs, body, themeBlocks) {
  const custom = themeBlocks?.[name];
  const tag = custom && /^[a-z][a-z0-9-]{0,20}$/.test(custom.tag || "") ? custom.tag : ({ card: "article", callout: "aside", band: "section", hero: "section", bento: "section", gallery: "figure", action: "section" }[name] || "div");
  const aria = name === "callout" ? ' role="note"' : "";
  return `<${tag} ${attrsHtml(attrs, themeBlocks, name)}${aria}>${body}</${tag}>`;
}

export function renderMarkdownLayout({ name, attrs = {}, source, renderPart, themeBlocks = {} }) {
  if (["hero", "split", "feature"].includes(name) && !/^\s*@(?!body\s*$)[a-z][a-z0-9_-]*\s*$/m.test(source)) {
    const lines = String(source || "").split("\n");
    const divider = lines.indexOf("---");
    if (divider >= 0) {
      const first = renderPart(lines.slice(0, divider).join("\n"));
      const second = renderPart(lines.slice(divider + 1).join("\n"));
      return `<section ${attrsHtml(attrs, themeBlocks, name)}><div class="ep-layout__primary">${first}</div><div class="ep-layout__secondary">${second}</div></section>`;
    }
  }
  const slots = slotParts(source, (value) => renderPart(value, name));
  const body = slots.map(renderSlot).join("");
  if (name === "mount") {
    const widget = String(attrs.widget || "");
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(widget)) throw new Error('Markdown "mount" layout requires widget=<safe-name>');
    if (slots.some((slot) => slot.html.trim())) throw new Error('Markdown "mount" accepts attributes only; remove block content');
    const props = {};
    for (const [key, value] of Object.entries(attrs)) {
      if (["id", "widget"].includes(key)) continue;
      if (!/^[a-z][a-z0-9_-]{0,47}$/i.test(key) || /^on/i.test(key)) throw new Error(`Invalid mount property: ${key}`);
      props[key] = value;
    }
    const label = String(attrs.label || "Interactive content").trim();
    const encoded = escapeHtml(JSON.stringify(props));
    const id = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
    return `<div class="ep-block ep-block--mount"${id} data-ep-mount="${escapeHtml(widget)}" data-ep-props="${encoded}" role="region" aria-label="${escapeHtml(label)}"></div>`;
  }
  if (name === "tabs") {
    const panels = slots.filter((slot) => slot.name !== "body");
    if (!panels.length) throw new Error('Markdown "tabs" needs one or more named @slot sections');
    const text = `${attrs.id || ""}\0${source}`;
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    const key = cssToken(attrs.id || `tabs-${(hash >>> 0).toString(36)}`);
    const tabLabel = (slot) => {
      const heading = /<h[23](?:\s+id="[^"]*")?>([\s\S]*?)<\/h[23]>/i.exec(slot.html)?.[1];
      return escapeHtml((heading || slot.name).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim());
    };
    const buttons = panels.map((slot, index) => `<button type="button" role="tab" id="${key}-tab-${index + 1}" aria-controls="${key}-panel-${index + 1}" aria-selected="${index === 0}" tabindex="${index === 0 ? "0" : "-1"}">${tabLabel(slot)}</button>`).join("");
    const content = panels.map((slot, index) => `<section role="tabpanel" id="${key}-panel-${index + 1}" aria-labelledby="${key}-tab-${index + 1}"${index ? " hidden" : ""}>${slot.html}</section>`).join("");
    return `<div ${attrsHtml(attrs, themeBlocks, name)} data-ep-tabs="${key}"><div role="tablist" aria-label="${escapeHtml(attrs.label || "Sections")}">${buttons}</div>${content}</div>`;
  }
  if (name === "accordion") {
    const html = renderPart(source, name);
    const heading = /<h3(?:\s+id="([^"]*)")?>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3(?:\s+id="[^"]*")?>|$)/gi;
    let match;
    let cursor = 0;
    let output = "";
    while ((match = heading.exec(html))) {
      if (html.slice(cursor, match.index).trim()) output += html.slice(cursor, match.index);
      output += `<details class="ep-block-item"><summary${match[1] ? ` id="${escapeHtml(match[1])}"` : ""}>${match[2]}</summary><div class="ep-block__content">${match[3].trim()}</div></details>`;
      cursor = heading.lastIndex;
    }
    if (!output) throw new Error('Markdown "accordion" requires one or more ### headings');
    return `<div ${attrsHtml(attrs, themeBlocks, name)}>${output}${html.slice(cursor)}</div>`;
  }
  if (name === "details" || name === "accordion") {
    const summarySlot = slots.find((slot) => slot.name === "summary" || slot.name === "title");
    const summary = summarySlot?.html.replace(/^<p>([\s\S]*)<\/p>$/i, "$1") || escapeHtml(attrs.label || "Details");
    const content = slots.filter((slot) => slot !== summarySlot).map(renderSlot).join("");
    return `<details ${attrsHtml(attrs, themeBlocks, name)}><summary>${summary}</summary><div class="ep-block__content">${content}</div></details>`;
  }
  if (name === "card" || name === "bento" || name === "band" || name === "gallery" || name === "hero" || name === "callout" || name === "action" || name === "feature" || name === "split") {
    return frame(name, attrs, body, themeBlocks);
  }
  return frame(name, attrs, body, themeBlocks);
}
