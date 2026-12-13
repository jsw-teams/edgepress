import { escapeHtml, parseFrontmatter } from "./content.js";

const builtInLayouts = new Set([
  "hero", "cards", "steps", "split", "callout", "feature", "tiles", "timeline", "metrics", "faq", "action", "links",
  "bento", "card", "band", "tabs", "accordion", "details", "gallery", "mount"
]);

export const markdownLayoutNames = builtInLayouts;
export const isMarkdownLayoutVariant = (name) => builtInLayouts.has(name);

function parseValue(value) {
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value); } catch { throw new Error("Invalid quoted Markdown directive value"); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

export function parseMarkdownDirectiveClose(line) {
  const match = /^(:{3,})\s+\/([a-z][a-z0-9-]*)\s*$/.exec(String(line || "").trim());
  return match ? { fence: match[1], name: match[2] } : null;
}

/** Parse an open directive. Attributes are data and never become executable HTML. */
export function parseMarkdownDirective(line) {
  const match = /^(:{3,})\s+([a-z][a-z0-9-]*)(.*)$/.exec(String(line || "").trim());
  if (!match) return null;
  const [, fence, name, tail] = match;
  const attrs = {};
  const tokenPattern = /#[A-Za-z][A-Za-z0-9_-]{0,63}|[A-Za-z][A-Za-z0-9_-]*=(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s]+)/g;
  const tokens = tail.match(tokenPattern) || [];
  const residue = tail.replace(tokenPattern, "").trim();
  if (residue) {
    const quoted = /^(?:"([^"\r\n]{1,240})"|'([^'\r\n]{1,240})')$/.exec(residue);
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
    const split = token.indexOf("=");
    const key = token.slice(0, split);
    const value = parseValue(token.slice(split + 1));
    if (Object.hasOwn(attrs, key)) throw new Error(`Duplicate Markdown directive attribute: ${key}`);
    if (/^on/i.test(key)) throw new Error(`Executable Markdown directive property is not allowed: ${key}`);
    if (["__proto__", "prototype", "constructor"].includes(key.toLowerCase())) throw new Error(`Unsafe Markdown directive property: ${key}`);
    if ((key === "id" || key === "class") && (typeof value !== "string" || !/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(value))) {
      throw new Error(`Invalid Markdown directive ${key}`);
    }
    if (typeof value === "string" && (value.length > 2048 || /[<>\u0000-\u001f]/.test(value))) throw new Error(`Unsafe Markdown directive value for ${key}`);
    if (/^(?:href|src|url|endpoint|apibase)$/i.test(key) && value && (typeof value !== "string" || !/^(?:https?:\/\/|\/|\.\/|\.\.\/|#|mailto:|tel:)/i.test(value))) {
      throw new Error(`Unsafe URL in Markdown directive property: ${key}`);
    }
    if (typeof value === "string" && /^\s*javascript\s*:/i.test(value)) throw new Error(`Executable URL is not allowed in Markdown directive property: ${key}`);
    attrs[key] = value;
  }
  return { fence, name: name.toLowerCase(), attrs, unknown: !builtInLayouts.has(name.toLowerCase()) };
}

function cssToken(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

function serializeAttr(value) {
  return typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
}

function attrsHtml(attrs = {}, blockName = "") {
  const classes = ["ep-block", ...(blockName ? [`ep-block--${cssToken(blockName)}`, `ep-layout--${cssToken(blockName)}`] : [])];
  const dataAttrs = [];
  for (const [key, raw] of Object.entries(attrs)) {
    if (key === "id") {
      if (typeof raw === "string" && /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(raw)) dataAttrs.push(`id="${escapeHtml(raw)}"`);
      continue;
    }
    if (key === "class") {
      if (typeof raw === "string" && /^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/.test(raw)) classes.push(...raw.split(/\s+/));
      continue;
    }
    const value = serializeAttr(raw);
    const token = cssToken(value);
    if (key === "variant") classes.push(`ep-variant--${token}`, `ep-layout--variant-${token}`);
    if (["surface", "align", "gap", "tone"].includes(key)) classes.push(`ep-${key}--${token}`);
    if (key === "cols" && /^\d{1,2}$/.test(value)) classes.push(`ep-cols-${Number(value)}`);
    if (key === "ratio" && /^\d{1,2}:\d{1,2}$/.test(value)) classes.push(`ep-ratio-${value.replace(":", "-")}`);
    if (/^[a-z][a-z0-9_-]{0,47}$/.test(key) && !/^on/i.test(key)) dataAttrs.push(`data-ep-${cssToken(key)}="${escapeHtml(value)}"`);
  }
  return `class="${classes.join(" ")}"${dataAttrs.length ? ` ${dataAttrs.join(" ")}` : ""}`;
}

function splitSlots(source, renderPart) {
  const lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
  const slots = {};
  let active = "body";
  let buffer = [];
  const stack = [];
  let codeFence = "";
  let codeFenceLength = 0;
  const flush = () => {
    if (!buffer.length) return;
    slots[active] = (slots[active] || "") + renderPart(buffer.join("\n"));
    buffer = [];
  };
  for (const line of lines) {
    const code = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (code) {
      if (!codeFence) { codeFence = code[1][0]; codeFenceLength = code[1].length; }
      else if (code[1][0] === codeFence && code[1].length >= codeFenceLength) { codeFence = ""; codeFenceLength = 0; }
      buffer.push(line);
      continue;
    }
    if (codeFence) { buffer.push(line); continue; }
    const explicitClose = parseMarkdownDirectiveClose(line.trim());
    const bareClose = /^(:{3,})\s*$/.exec(line.trim());
    if (explicitClose || bareClose) {
      if (stack.length) stack.pop();
      buffer.push(line);
      continue;
    }
    const directive = parseMarkdownDirective(line.trim());
    if (directive) { stack.push(directive.name); buffer.push(line); continue; }
    const slot = !stack.length && /^\s*@([a-z][a-z0-9_-]{0,31})\s*$/.exec(line);
    if (slot) { flush(); active = slot[1]; continue; }
    buffer.push(line);
  }
  flush();
  return slots;
}

export function findMarkdownDirectiveEnd(lines, start, opener) {
  const stack = [opener.name];
  let codeFence = "";
  let codeFenceLength = 0;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index].trim();
    const code = /^(`{3,}|~{3,})/.exec(line);
    if (code) {
      if (!codeFence) { codeFence = code[1][0]; codeFenceLength = code[1].length; }
      else if (code[1][0] === codeFence && code[1].length >= codeFenceLength) { codeFence = ""; codeFenceLength = 0; }
      continue;
    }
    if (codeFence) continue;
    const explicit = parseMarkdownDirectiveClose(line);
    if (explicit) {
      if (explicit.name !== stack.at(-1)) throw new Error(`Markdown block "${explicit.name}" closes while "${stack.at(-1)}" is open on line ${index + 1}`);
      stack.pop();
      if (!stack.length) return index;
      continue;
    }
    if (/^:{3,}\s*$/.test(line)) {
      stack.pop();
      if (!stack.length) return index;
      continue;
    }
    const nested = parseMarkdownDirective(line);
    if (nested) {
      stack.push(nested.name);
      if (stack.length > 8) throw new Error(`Markdown block nesting exceeds 8 levels on line ${index + 1}`);
    }
  }
  return -1;
}

function extractChildren(source, childName, renderPart) {
  const lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
  const rest = [];
  const children = [];
  let codeFence = "";
  let codeFenceLength = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const code = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (code) {
      if (!codeFence) { codeFence = code[1][0]; codeFenceLength = code[1].length; }
      else if (code[1][0] === codeFence && code[1].length >= codeFenceLength) { codeFence = ""; codeFenceLength = 0; }
      rest.push(line); continue;
    }
    if (codeFence) { rest.push(line); continue; }
    const child = parseMarkdownDirective(line.trim());
    if (!child || child.name !== childName) { rest.push(line); continue; }
    const end = findMarkdownDirectiveEnd(lines, index, child);
    if (end < 0) throw new Error(`Markdown block "${child.name}" opened on line ${index + 1} has no matching close`);
    const raw = lines.slice(index + 1, end).join("\n");
    const frontmatter = raw.startsWith("---\n") ? parseChildFrontmatter(raw) : { attrs: {}, body: raw };
    const attrs = { ...frontmatter.attrs, ...child.attrs };
    children.push({ ...attrs, attrs, html: renderPart(frontmatter.body), content: frontmatter.body });
    index = end;
  }
  return { source: rest.join("\n"), children };
}

function parseChildFrontmatter(source) {
  const parsed = parseFrontmatter(source);
  if (parsed.body === source) return { attrs: {}, body: source };
  return { attrs: parsed.data, body: parsed.body };
}

function defaultFrame(name, attrs, slots) {
  const tag = ({ card: "article", callout: "aside", band: "section", hero: "section", bento: "section", gallery: "figure", action: "section", steps: "section", timeline: "section", links: "nav", details: "details", accordion: "section", tabs: "section" }[name] || "section");
  const role = name === "callout" ? ' role="note"' : name === "links" ? ` aria-label="${escapeHtml(attrs.label || attrs.title || "Links")}"` : "";
  const slotHtml = Object.entries(slots).map(([slot, html]) => {
    const classes = ["ep-block__slot", `ep-block__slot--${cssToken(slot)}`];
    if (["hero", "feature", "split"].includes(name) && slot === "body") classes.push("ep-layout__primary");
    if (["hero", "feature", "split"].includes(name) && ["aside", "media"].includes(slot)) classes.push("ep-layout__secondary");
    return `<div class="${classes.join(" ")}">${html}</div>`;
  }).join("");
  const iconName = typeof attrs.icon === "string" && /^[a-z0-9-]{1,48}$/.test(attrs.icon) ? attrs.icon : "";
  const icon = iconName ? `<span class="ep-icon ti ti-${iconName}" data-ep-icon="${iconName}" aria-hidden="true"></span>` : "";
  const title = typeof attrs.title === "string" ? attrs.title : "";
  const href = typeof attrs.href === "string" && /^(?:https?:\/\/|\/|\.\/|\.\.\/|#|mailto:|tel:)/i.test(attrs.href) ? attrs.href : "";
  const titleHtml = title ? `<h${name === "hero" ? "1" : "3"}>${href ? `<a href="${escapeHtml(href)}">${escapeHtml(title)}</a>` : escapeHtml(title)}</h${name === "hero" ? "1" : "3"}>` : "";
  const eyebrow = typeof attrs.eyebrow === "string" ? `<p class="ep-block__eyebrow">${escapeHtml(attrs.eyebrow)}</p>` : "";
  const statusTone = /^(?:brand|neutral|success|warning|danger)$/.test(attrs.statusTone) ? attrs.statusTone : "neutral";
  const status = typeof attrs.status === "string" ? `<span class="ep-badge ep-badge--${statusTone}">${escapeHtml(attrs.status)}</span>` : "";
  const tags = Array.isArray(attrs.tags) ? attrs.tags.map((entry) => {
    const value = typeof entry === "string" ? { label: entry } : entry;
    if (!value || typeof value.label !== "string") return "";
    const tone = /^(?:brand|neutral|success|warning|danger)$/.test(value.tone) ? value.tone : "neutral";
    return `<span class="ep-badge ep-badge--${tone}">${escapeHtml(value.label)}</span>`;
  }).join("") : "";
  const metadata = status || tags ? `<div class="ep-block__meta">${status}${tags}</div>` : "";
  const header = icon || eyebrow || titleHtml || metadata ? `<header class="ep-block__header">${icon}${eyebrow}${titleHtml}${metadata}</header>` : "";
  return `<${tag} ${attrsHtml(attrs, name)}${role}>${header}${slotHtml}</${tag}>`;
}

function fallbackBlock(name, context, definition = {}) {
  const { attrs, slots, panels = [] } = context;
  if (!builtInLayouts.has(name)) {
    const tag = /^[a-z][a-z0-9-]{0,20}$/.test(definition.tag || "section") ? definition.tag || "section" : "section";
    const className = typeof definition.className === "string" && /^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/.test(definition.className) ? ` ${definition.className}` : "";
    const attributes = attrsHtml(attrs, name).replace(/^class="([^"]*)"/, (_, current) => `class="${current}${className}"`);
    return `<${tag} ${attributes}>${Object.entries(slots).map(([slot, html]) => slot === "body" ? html : `<div class="ep-block__slot ep-block__slot--${cssToken(slot)}">${html}</div>`).join("")}</${tag}>`;
  }
  if (name === "mount") {
    const id = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
    return `<div class="ep-block ep-block--mount"${id} data-ep-mount="${escapeHtml(context.widget)}" data-ep-props="${escapeHtml(context.propsJson)}" role="region" aria-label="${escapeHtml(context.label)}"></div>`;
  }
  if (name === "tabs") {
    const key = cssToken(attrs.id || "ep-tabs");
    const tabLabel = (panel) => escapeHtml(String(panel.label || panel.title || "Section"));
    const buttons = panels.map((panel, index) => `<button type="button" role="tab" id="${key}-tab-${index + 1}" aria-controls="${key}-panel-${index + 1}" aria-selected="${index === 0}" tabindex="${index === 0 ? "0" : "-1"}">${tabLabel(panel)}</button>`).join("");
    const bodies = panels.map((panel, index) => `<section role="tabpanel" id="${key}-panel-${index + 1}" aria-labelledby="${key}-tab-${index + 1}"${index ? " hidden" : ""}>${panel.content}</section>`).join("");
    return `<div ${attrsHtml(attrs, name)} data-ep-tabs="${key}"><div role="tablist" aria-label="${escapeHtml(attrs.label || attrs.title || "Sections")}">${buttons}</div>${bodies}</div>`;
  }
  if (name === "accordion" || name === "faq") {
    const items = panels.map((panel) => `<details class="ep-block-item"${panel.open ? " open" : ""}><summary>${escapeHtml(panel.title || "Details")}</summary><div class="ep-block__content">${panel.content}</div></details>`).join("");
    return `<section ${attrsHtml(attrs, name)}>${items || Object.values(slots).join("")}</section>`;
  }
  if (name === "details") {
    return `<details ${attrsHtml(attrs, name)}${context.open ? " open" : ""}><summary>${escapeHtml(context.summary)}</summary><div class="ep-block__content">${Object.values(slots).join("")}</div></details>`;
  }
  return defaultFrame(name, attrs, slots);
}

export function renderMarkdownLayout({ name, attrs = {}, source, renderPart, themeBlocks = {}, renderBlock, blockRenderers = {}, items = [] }) {
  let innerSource = source;
  let children = [];
  if (name === "tabs") ({ source: innerSource, children } = extractChildren(source, "tab", renderPart));
  if (name === "accordion" || name === "faq") ({ source: innerSource, children } = extractChildren(source, "item", renderPart));

  const slots = splitSlots(innerSource, (part) => renderPart(part));
  const blockContext = { ...attrs, attrs, slots, items, body: slots.body || "", children };
  if (name === "tabs") {
    const panels = children.length
      ? children.map((item, index) => ({ label: item.label || item.title || `Section ${index + 1}`, content: item.html, active: index === 0, hidden: index !== 0, index: index + 1 }))
      : Object.entries(slots).filter(([slot]) => slot !== "body").map(([label, content], index) => ({ label, content, active: index === 0, hidden: index !== 0, index: index + 1 }));
    if (!panels.length) throw new Error('Markdown "tabs" needs one or more ::: tab label="..." children or named @slots');
    blockContext.panels = panels;
    blockContext.slots = { ...slots, panels: panels.map((panel) => panel.content).join("") };
  }
  if (name === "accordion" || name === "faq") {
    const panels = children.length
      ? children.map((item, index) => ({ title: item.title || item.label || `Item ${index + 1}`, content: item.html, open: item.open === true || item.open === "true", index: index + 1 }))
      : [];
    blockContext.panels = panels;
  }
  if (name === "details") {
    blockContext.summary = attrs.label || attrs.title || "Details";
    blockContext.open = attrs.open === true || attrs.open === "true";
  }
  if (name === "mount") {
    const widget = String(attrs.widget || "");
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(widget)) throw new Error('Markdown "mount" requires widget=<safe-name>');
    if (Object.values(slots).some((value) => value.trim())) throw new Error('Markdown "mount" accepts properties only; place markup in a theme template');
    const props = Object.fromEntries(Object.entries(attrs).filter(([key]) => !["id", "widget", "from"].includes(key)));
    if (attrs.from) props.items = items;
    blockContext.widget = widget;
    blockContext.props = props;
    blockContext.propsJson = JSON.stringify(props);
    blockContext.label = attrs.label || "Interactive content";
  }

  const pluginBlock = blockRenderers[name];
  if (pluginBlock) {
    const render = typeof pluginBlock === "function" ? pluginBlock : pluginBlock.render;
    if (typeof render !== "function") throw new Error(`Custom Markdown block "${name}" needs a render function`);
    const output = render({ ...blockContext, name, escapeHtml });
    if (output && typeof output.then === "function") throw new Error(`Custom Markdown block renderer must be synchronous: ${name}`);
    if (typeof output !== "string") throw new Error(`Custom Markdown block renderer must return a string: ${name}`);
    return output;
  }
  if (typeof renderBlock === "function") {
    const output = renderBlock(name, blockContext);
    if (typeof output === "string") return output;
  }
  if (themeBlocks[name] || builtInLayouts.has(name)) return fallbackBlock(name, blockContext, themeBlocks[name]);
  throw new Error(`Unknown Markdown block: ${name}`);
}
