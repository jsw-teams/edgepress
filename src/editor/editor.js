import { duplicateMarkdownNode, getMarkdownNodes, moveMarkdownNode, replaceMarkdownNode } from "./markdown.js";
import { markdownSourceFromEditable, notionRichTextFromEditable, notionTextIsDirectlyEditable } from "./document-blocks.js";
import { notionBlocksFromImport, notionObjectRecords, synchronizeNotionSourceObject } from "./notion.js";
import { CODE_LANGUAGES, codeLanguageIcon, codeLanguageLabel, codeLanguageShortLabel, detectCodeLanguage, normalizeCodeLanguage } from "./code-language.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clone = (value) => value === undefined ? undefined : structuredClone(value);
const ICON_NAMES = new Set(["adjustments-horizontal","align-left","arrow-back-up","arrow-down","arrow-forward-up","arrow-up","article","box","braces","brand-css3","brand-docker","brand-golang","brand-html5","brand-javascript","brand-php","brand-powershell","brand-python","brand-react","brand-rust","brand-typescript","brand-vue","circle-check","code","columns","coffee","copy","database","device-desktop","device-mobile","device-tablet","file-code","file-text","forms","grip-vertical","heading","layout-grid","layout-navbar","layout-sidebar-left-expand","link","list","markdown","news","photo","player-pause","player-play","pointer","plus","quote","search","stack-2","table","terminal-2","trash","upload","video","volume","x"]);
function iconNode(name) {
  if (!ICON_NAMES.has(name)) throw new Error(`Unknown Tabler icon: ${name}`);
  const icon = document.createElement("span");
  icon.className = `icon ti ti-${name}`; icon.setAttribute("aria-hidden", "true");
  return icon;
}
function setIconLabel(button, name, label) { button.replaceChildren(iconNode(name), document.createTextNode(` ${label}`)); }

let words = { en: {} };

const state = { locale: "en", project: {}, pluginSettings: {}, extensions: [], notionTypes: [], siteLayout: null, siteLayoutLocale: "", siteLayoutTab: "header", docs: [], current: null, documentLoadId: 0, raw: "", blocks: null, markdownNodes: [], activeId: null, blockPickerAnchor: null, blockPickerMode: "replace", pendingMarkdownAnchorStart: null, pendingMarkdownAnchorNodeId: null, pendingMarkdownKind: null, pendingMarkdownNodeId: null, pendingMarkdownHasValue: false, task: "properties", viewport: "desktop", editMode: "write", markdownReturnMode: "write", pane: "pagesPane", assets: [], dirty: false, previewMode: false, motionAdvanced: false, previewSeq: 0, draftTimer: 0, undo: [], redo: [], editBefore: null, multi: new Set(), draggedId: null, pagePropertiesOpen: false, inlineRange: null };
const elementTypes = ["container","section","heading","text","link","button","image","icon","video","audio","list","item","divider","spacer","input","textarea","select","option","custom"];
const actionTypes = ["show","hide","toggleVisibility","setState","toggleState","setText","setData","filter","sort","setStyle","setAttribute","focus","scrollTo","playAnimation","pauseAnimation","reverseAnimation","dispatch","navigate","submit","module","delay","group","branch"];

async function loadEditorLocale(tag) {
  let locale = String(tag || "en").trim();
  try { locale = Intl.getCanonicalLocales(locale)[0] || "en"; } catch { locale = "en"; }
  const allowedTag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/i;
  const language = locale.split("-")[0].toLowerCase();
  const candidates = [locale];
  if (language === "zh") candidates.push(/(?:^|[-_])(?:tw|hk|mo|hant)(?:$|[-_])/i.test(locale) ? "zh-TW" : "zh-CN");
  candidates.push(language, "en");
  let selected = null;
  for (const candidate of [...new Set(candidates)]) {
    if (!allowedTag.test(candidate)) continue;
    try { selected = (await import("./locales/" + candidate + ".js")).default; if (selected) break; } catch {}
  }
  if (!selected) throw new Error("The English editor language bundle could not be loaded");
  let english = selected;
  if (locale !== "en") english = (await import("./locales/en.js")).default;
  state.locale = locale;
  words = { en: english, [locale]: selected };
}

function t(key) { return words[state.locale]?.[key] ?? words.en[key] ?? key; }
function localized(value, fallback = "") {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return fallback;
  const language = state.locale.split("-")[0];
  return value[state.locale] ?? value[language] ?? value.en ?? fallback;
}
function syncDrawerControls() {
  const controls = [
    [$("#openLeftPanel"), $(".left-panel").classList.contains("is-open"), "openPanels", "closePanels"],
    [$("#openInspector"), $(".inspector").classList.contains("is-open"), "openSettings", "closeSettings"],
  ];
  for (const [button, expanded, collapsedLabel, expandedLabel] of controls) {
    if (!button) continue;
    const label = t(expanded ? expandedLabel : collapsedLabel);
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", label);
    button.title = label;
  }
}
function frontmatterBoolean(raw, key) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(String(raw));
  if (!match) return false;
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = match[1].match(new RegExp(`^\\s*${escaped}\\s*:\\s*(true|false)\\s*$`, "m"));
  return value?.[1] === "true";
}
function setFrontmatterBoolean(raw, key, value) {
  const source = String(raw);
  const property = `${key}: ${value ? "true" : "false"}`;
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) return `---\n${property}\n---\n\n${source}`;
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const line = new RegExp(`^\\s*${escaped}\\s*:`, "m");
  const lines = match[1].split(/\r?\n/);
  const index = lines.findIndex((item) => line.test(item));
  if (index >= 0) lines[index] = property;
  else lines.push(property);
  return `---\n${lines.join("\n")}\n---${match[0].slice(match[0].lastIndexOf("---") + 3)}${source.slice(match[0].length)}`;
}
function setFrontmatterTitle(raw, value) {
  const source = String(raw || "");
  const property = `title: ${JSON.stringify(String(value || ""))}`;
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) return `---\ntitle: ${JSON.stringify(String(value || ""))}\n---\n\n${source}`;
  const lines = match[1].split(/\r?\n/);
  const index = lines.findIndex((line) => /^\s*title\s*:/i.test(line));
  if (index >= 0) lines[index] = property; else lines.unshift(property);
  const end = match[0].match(/\r?\n$/)?.[0] || "\n";
  return `---\n${lines.join("\n")}\n---${end}${source.slice(match[0].length)}`;
}
function setFrontmatterField(raw, key, value) {
  const source = String(raw || "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  const lines = match ? match[1].split(/\r?\n/) : [];
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const property = new RegExp(`^\\s*${escaped}\\s*:`);
  const index = lines.findIndex((line) => property.test(line));
  let removeCount = index < 0 ? 0 : 1;
  while (index >= 0 && /^\s+-\s+/.test(lines[index + removeCount] || "")) removeCount++;
  const rendered = Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean).length
      ? [`${key}:`, ...value.map((item) => String(item).trim()).filter(Boolean).map((item) => `  - ${JSON.stringify(item)}`)]
      : []
    : String(value ?? "").trim() ? [`${key}: ${JSON.stringify(String(value).trim())}`] : [];
  if (index >= 0) lines.splice(index, removeCount, ...rendered);
  else if (rendered.length) lines.push(...rendered);
  if (!match) return rendered.length ? `---\n${lines.join("\n")}\n---\n\n${source}` : source;
  return `---\n${lines.join("\n")}\n---\n${source.slice(match[0].length)}`;
}
function parseEditorFrontmatter(raw) {
  const match = String(raw || "").replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n/);
  const data = {};
  if (!match) return { data };
  const unquote = (value) => {
    const text = String(value || "").trim();
    if (text.startsWith('"') && text.endsWith('"')) { try { return JSON.parse(text); } catch { return text.slice(1, -1); } }
    if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
    return text;
  };
  let listKey = null;
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("- ") && listKey) { data[listKey].push(unquote(trimmed.slice(2))); continue; }
    const colon = trimmed.indexOf(":");
    if (colon < 0) continue;
    const key = trimmed.slice(0, colon).trim(), value = trimmed.slice(colon + 1).trim();
    if (!value) { data[key] = []; listKey = key; }
    else if (value.startsWith("[") && value.endsWith("]")) { listKey = null; data[key] = value.slice(1, -1).split(",").map(unquote).filter(Boolean); }
    else { listKey = null; data[key] = unquote(value); }
  }
  return { data };
}

function applyTranslations() {
  document.documentElement.lang = state.locale;
  for (const node of $$('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of $$('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
  for (const node of $$('[data-i18n-aria]')) node.setAttribute("aria-label", t(node.dataset.i18nAria));
  for (const node of $$('[data-i18n-title]')) node.title = t(node.dataset.i18nTitle);
  syncDrawerControls();
}
async function request(path, options = {}) {
  const response = await fetch(path, { cache: "no-store", ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) } });
  const value = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
  if (!response.ok) throw new Error(value?.error || `Request failed (${response.status})`);
  return value;
}
function snapshot() { return { raw: state.raw, blocks: clone(state.blocks), activeId: state.activeId }; }
function currentSnapshot() { return JSON.stringify(snapshot()); }
function commitHistory(before) {
  if (!before || JSON.stringify(before) === currentSnapshot()) return;
  state.undo.push(before);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
  renderHistory();
}
function beginFieldEdit() { if (!state.editBefore) state.editBefore = snapshot(); }
function endFieldEdit() { if (state.editBefore) commitHistory(state.editBefore); state.editBefore = null; }
function mutate(action) {
  const before = snapshot();
  action();
  commitHistory(before);
  dirty();

  renderDocumentEditor();
  renderInspector();
  renderTimeline();
  if (state.task === "animation" && findNode(state.activeId)?.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
}
function dirty() {
  state.dirty = true;
  const status = $("#saveState");
  status.dataset.state = "dirty";
  status.textContent = t("unsaved");
  clearTimeout(state.draftTimer);
  state.draftTimer = setTimeout(pushDraft, 320);
}
function clean() {
  state.dirty = false;
  const status = $("#saveState");
  status.dataset.state = "";
  status.textContent = t("saved");
}
function makeId() { return `ep-${crypto.randomUUID?.() || Math.random().toString(36).slice(2, 12)}`; }
function currentElements() { return state.blocks?.elements || []; }
function ensureBlocks() { state.blocks ||= { version: 1, design: { breakpoints: { mobile: 640, tablet: 960 } }, elements: [] }; return state.blocks; }
function notionType(node) {
  if (typeof node?.type === "string") return node.type;
  return Object.keys(node || {}).find((key) => ["paragraph","heading_1","heading_2","heading_3","heading_4","bulleted_list_item","numbered_list_item","quote","to_do","toggle","template","synced_block","child_page","child_database","equation","code","callout","divider","breadcrumb","table_of_contents","tab","column_list","column","link_to_page","table","table_row","meeting_notes","embed","bookmark","image","video","pdf","file","audio","link_preview","unsupported","transcription"].includes(key)) || "unknown";
}
function notionData(node) { const type = notionType(node); return node?.[type] && typeof node[type] === "object" ? node[type] : node || {}; }
function notionChildren(node) { const data = notionData(node); return Array.isArray(node?.children) ? node.children : Array.isArray(data.children) ? data.children : Array.isArray(data.tab?.children) ? data.tab.children : []; }
function notionText(node) {
  if (notionType(node) === "tab") {
    const item = notionChildren(node).find((child) => notionType(child) === "paragraph");
    if (item) return notionText(item);
  }
  const data = notionData(node);
  if (Array.isArray(data.cells)) return data.cells.map((cell) => cell?.map?.((part) => part?.plain_text ?? part?.text?.content ?? "").join("") ?? "").join(" | ");
  if (Array.isArray(data.rich_text)) return data.rich_text.map((part) => part?.plain_text ?? part?.text?.content ?? part?.mention?.page?.id ?? part?.mention?.user?.name ?? "").join("");
  if (Array.isArray(data.caption)) return data.caption.map((part) => part?.plain_text ?? part?.text?.content ?? "").join("");
  if (Array.isArray(data.title)) return data.title.map((part) => part?.plain_text ?? part?.text?.content ?? "").join("");
  return String(data.expression ?? data.title ?? data.url ?? "");
}
function notionLabel(type) { return words[state.locale]?.notionBlockTypes?.[type] || type.replaceAll("_", " "); }
function updateNotionNode(id, updater) {
  const found = findNode(id);
  if (!found?.notion) return;
  updater(found.node);
  dirty();

  renderDocumentEditor();
}
function notionBlockSource(node) { return JSON.stringify(node, null, 2); }
function writeRichText(current, value) {
  const source = Array.isArray(current) ? current : [];
  const output = clone(source);
  let offset = 0;
  for (const part of output) {
    if (part?.type !== "text" || !part.text || typeof part.text.content !== "string") continue;
    const priorLength = String(part.plain_text ?? part.text.content).length;
    const piece = value.slice(offset, offset + priorLength);
    part.text.content = piece;
    if (Object.hasOwn(part, "plain_text")) part.plain_text = piece;
    if (Object.hasOwn(part, "href")) part.href = part.text.link?.url || null;
    offset += priorLength;
  }
  if (!output.length) return value ? [{ type: "text", text: { content: value, link: null } }] : [];
  if (offset < value.length) {
    const lastText = [...output].reverse().find((part) => part?.type === "text" && part.text);
    if (lastText) {
      lastText.text.content += value.slice(offset);
      if (Object.hasOwn(lastText, "plain_text")) lastText.plain_text += value.slice(offset);
    }
  }
  return output;
}
function updateNotionText(node, value) {
  const type = notionType(node), data = notionData(node), text = String(value);
  if (Array.isArray(data.rich_text) || ["paragraph","heading_1","heading_2","heading_3","heading_4","bulleted_list_item","numbered_list_item","quote","to_do","toggle","callout","code"].includes(type)) data.rich_text = writeRichText(data.rich_text, text);
  else if (Array.isArray(data.caption) || ["image","video","audio","pdf","file"].includes(type)) data.caption = writeRichText(data.caption, text);
  else if (type === "equation") data.expression = text;
  else if (type === "tab") {
    const item = notionChildren(node).find((child) => notionType(child) === "paragraph");
    if (item) updateNotionText(item, text);
  }
  else if (["child_page","child_database","template"].includes(type)) data.title = text;
  else if (["embed","bookmark","link_preview"].includes(type)) data.url = text;
}
function findNotionNode(id, list = state.blocks?.notion?.blocks || [], parent = null) {
  for (let index = 0; index < list.length; index++) {
    const node = list[index];
    if (node.id === id) return { node, parent: list, index, owner: parent, notion: true };
    const result = findNotionNode(id, notionChildren(node), node);
    if (result) return result;
  }
  return null;
}
function findElementNode(id, list = currentElements(), parent = null) {
  for (let index = 0; index < list.length; index++) {
    const node = list[index];
    if (node.id === id) return { node, parent: list, index, owner: parent };
    const result = findElementNode(id, Array.isArray(node.children) ? node.children : [], node);
    if (result) return result;
  }
  return null;
}
function findNode(id) {
  const element = findElementNode(id);
  if (element) return { ...element, element: true };
  const notion = findNotionNode(id);
  if (notion) return notion;
  const index = state.markdownNodes.findIndex((node) => node.id === id);
  return index < 0 ? null : { node: state.markdownNodes[index], index, markdown: true };
}
function allNodes(list = currentElements(), out = []) { for (const node of list) { out.push(node); if (Array.isArray(node.children)) allNodes(node.children, out); } return out; }
function setText(el, value) { el.textContent = String(value ?? ""); }
function setSaveState(value, kind = "") { const el = $("#saveState"); el.textContent = value; el.dataset.state = kind; }
function routePath(route) { try { return new URL(route || "/", location.origin).pathname; } catch { return "/"; } }
function previewUrl(route, version = Date.now()) { return `${routePath(route)}?__edgepress_preview=1&v=${version}`; }
function renderHistory() {
  $("#undoButton").disabled = state.undo.length === 0;
  $("#redoButton").disabled = state.redo.length === 0;
}
function renderDocumentList(filter = "") {
  const list = $("#pageList");
  list.replaceChildren();
  const docLabel = (doc) => doc.systemPage === "home" ? t("homePage") : doc.systemPage === "archive" ? t("archivePage") : doc.title;
  const docs = state.docs.filter((doc) => `${docLabel(doc)} ${doc.title} ${doc.file}`.toLowerCase().includes(filter.toLowerCase()));
  for (const doc of docs) {
    const row = document.createElement("div"); row.className = "page-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tree-item page-select${state.current?.file === doc.file ? " is-selected" : ""}`;
    button.dataset.file = doc.file;
    const icon = document.createElement("span"); icon.className = "tree-type"; icon.append(iconNode("file-text"));
    const label = document.createElement("span"); label.className = "tree-label"; label.textContent = docLabel(doc);
    button.append(icon, label);
    row.append(button);
    if (!doc.virtual) {
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "page-delete"; remove.dataset.deletePage = doc.file; remove.append(iconNode("trash")); remove.title = t("deletePage"); remove.setAttribute("aria-label", t("deletePage") + ": " + docLabel(doc));
      row.append(remove);
    }
    list.append(row);
  }
  if (!docs.length) { const empty = document.createElement("p"); empty.className = "empty-note"; empty.textContent = t("empty"); list.append(empty); }
  const select = $("#documentSelect");
  const previous = state.current?.file;
  select.replaceChildren();
  for (const doc of state.docs) {
    const option = document.createElement("option"); option.value = doc.file; option.textContent = docLabel(doc); option.selected = doc.file === previous; select.append(option);
  }
}
function previewBlockFor(id) {
  const source = $("#previewFrame").contentDocument;
  if (!source || !id) return null;
  return $$('[data-ep-id]', source).find((node) => node.dataset.epId === String(id)) || null;
}
function clonePreviewBlock(id, includeChildren = false) {
  const source = previewBlockFor(id);
  if (!source) return null;
  const copy = source.cloneNode(true);
  copy.removeAttribute("data-ep-id"); copy.removeAttribute("data-ep-type");
  if (!includeChildren) for (const child of $$('[data-ep-id], [data-notion-id]', copy)) child.remove();
  for (const node of [copy, ...$$("[id]", copy)]) node.removeAttribute("id");
  return copy;
}
function cloneElementPreview(id) {
  const copy = clonePreviewBlock(id, true);
  if (!copy) return null;
  for (const nested of $$('[data-ep-id], [data-ep-type], [data-notion-id]', copy)) nested.remove();
  return copy;
}
function markdownFallback(node) {
  const source = String(node.source || "");
  const text = source.replace(/^#{1,6}\s+/, "").replace(/^```[^\n]*\n?/, "").replace(/\n?```\s*$/, "").replace(/^>\s?/gm, "").replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/gm, "");
  if (node.kind === "heading") {
    const level = Math.min(4, Math.max(1, (source.match(/^#{1,6}/)?.[0].length || 2)));
    const element = document.createElement(`h${level}`); element.textContent = text; return element;
  }
  if (node.kind === "quote") { const element = document.createElement("blockquote"); element.textContent = text; return element; }
  if (node.kind === "code") { const element = document.createElement("pre"); element.textContent = text; return element; }
  if (node.kind === "divider") return document.createElement("hr");
  if (node.kind === "table") return markdownTableElement(source);
  if (node.kind === "list") {
    const ordered = /^\s*\d+\.\s/.test(source), list = document.createElement(ordered ? "ol" : "ul");
    for (const line of source.split("\n")) { const item = document.createElement("li"); item.textContent = line.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)(?:\[[ xX]\]\s+)?/, ""); list.append(item); }
    return list;
  }
  const element = document.createElement("p"); element.textContent = text; return element;
}
function splitMarkdownTableRow(line) {
  const source = String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let cell = "", escaped = false;
  for (const character of source) {
    if (character === "|" && !escaped) { cells.push(cell.trim().replace(/\\\|/g, "|").replace(/\\\\/g, "\\")); cell = ""; continue; }
    cell += character;
    if (character === "\\" && !escaped) escaped = true; else escaped = false;
  }
  cells.push(cell.trim().replace(/\\\|/g, "|").replace(/\\\\/g, "\\"));
  return cells;
}
function markdownTableElement(source) {
  const lines = String(source || "").split("\n").filter((line) => line.trim());
  const headers = splitMarkdownTableRow(lines[0] || "");
  const table = document.createElement("table"); table.className = "document-markdown-table";
  const thead = document.createElement("thead"), headerRow = document.createElement("tr");
  headers.forEach((value) => { const cell = document.createElement("th"); cell.textContent = value; headerRow.append(cell); });
  thead.append(headerRow); table.append(thead);
  const tbody = document.createElement("tbody");
  for (const line of lines.slice(2)) {
    const row = document.createElement("tr");
    splitMarkdownTableRow(line).forEach((value) => { const cell = document.createElement("td"); cell.textContent = value; row.append(cell); });
    tbody.append(row);
  }
  table.append(tbody);
  return table;
}
function markdownTableSource(table, original) {
  const rows = [...table.rows].map((row) => [...row.cells].map((cell) => String(cell.innerText || cell.textContent || "").trim().replace(/\r?\n/g, "<br>").replace(/\\/g, "\\\\").replace(/\|/g, "\\|")));
  if (!rows.length) return original;
  const width = Math.max(...rows.map((row) => row.length));
  const alignments = splitMarkdownTableRow(String(original || "").split("\n")[1] || "");
  const separator = Array.from({ length: width }, (_, index) => /^:?-{3,}:?$/.test(alignments[index] || "") ? alignments[index] : "---");
  return [rows[0], separator, ...rows.slice(1)].map((row) => "| " + Array.from({ length: width }, (_, index) => row[index] || "").join(" | ") + " |").join("\n");
}
function syncMarkdownEditor() {
  const editor = $("#markdownEditor"), gutter = $("#markdownGutter");
  if (!editor) return;
  if (editor.value !== state.raw) editor.value = state.raw;
  if (!gutter) return;
  const count = Math.max(1, state.raw.split("\n").length);
  gutter.textContent = Array.from({ length: count }, (_, index) => String(index + 1)).join("\n");
  gutter.scrollTop = editor.scrollTop;
}
function notionTextElement(node, label) {
  const type = notionType(node), data = notionData(node);
  const tag = type === "heading_1" ? "h1" : type === "heading_2" ? "h2" : type === "heading_3" || type === "heading_4" ? "h3" : type === "quote" ? "blockquote" : type === "code" ? "pre" : type === "bulleted_list_item" || type === "numbered_list_item" ? "p" : "p";
  const element = document.createElement(tag); element.textContent = notionText(node) || data.accessibility_label || "";
  if (type === "bulleted_list_item") element.classList.add("document-list-item", "is-bullet");
  if (type === "numbered_list_item") element.classList.add("document-list-item", "is-numbered");
  if (type === "to_do") { const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = Boolean(data.checked); checkbox.dataset.notionChecked = "true"; checkbox.setAttribute("aria-label", label); element.prepend(checkbox); }
  if (type === "callout") element.classList.add("ep-notion-callout");
  return element;
}
function codeTextForEntry(entry) {
  if (entry.notion) return notionText(entry.node) || "";
  const source = String(entry.node.source || "");
  const match = /^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```\s*$/.exec(source);
  return match ? match[1] : source.replace(/^```[^\r\n]*\r?\n?/, "").replace(/\r?\n?```\s*$/, "");
}
function codeLanguageForEntry(entry) {
  if (entry.notion) return normalizeCodeLanguage(notionData(entry.node).language || "plain text");
  return normalizeCodeLanguage(/^```([^\r\n]*)/.exec(entry.node.source || "")?.[1] || "plain text");
}
function effectiveCodeLanguage(entry) {
  const language = codeLanguageForEntry(entry);
  return language === "plain text" ? detectCodeLanguage(codeTextForEntry(entry)) : language;
}
function codeEditorElement(entry) {
  const language = effectiveCodeLanguage(entry);
  const editor = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = codeTextForEntry(entry);
  editor.append(code);
  editor.className = "document-block-value document-code";
  editor.contentEditable = "plaintext-only";
  editor.dataset.documentEditable = "true";
  editor.spellcheck = false;
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-multiline", "true");
  editor.setAttribute("aria-label", `${t("codeBlockEditor")} ${codeLanguageLabel(language)}`);
  return editor;
}
function applyCodeLanguage(entry, value) {
  const language = normalizeCodeLanguage(value);
  const before = snapshot();
  if (entry.notion) {
    notionData(entry.node).language = language;
  } else {
    const marker = language === "plain text" ? "```" : `\`\`\`${language}`;
    const source = String(entry.node.source || "").replace(/^```[^\r\n]*/, marker);
    if (source === entry.node.source) return;
    state.raw = replaceMarkdownNode(state.raw, entry.node, source);
    state.markdownNodes = getMarkdownNodes(state.raw);
    if (!$("#markdownDock").hidden) syncMarkdownEditor();
  }
  state.activeId = String(entry.node.id || "");
  commitHistory(before); dirty(); renderDocumentEditor(); renderInspector();
  requestAnimationFrame(() => $(`#documentBlocks [data-id="${CSS.escape(state.activeId)}"] .document-code-language-trigger`)?.focus());
}
let codePickerSequence = 0;
function createCodeLanguageControl(entry) {
  const node = entry.node;
  const specified = codeLanguageForEntry(entry);
  const detected = detectCodeLanguage(codeTextForEntry(entry));
  const automatic = !String(entry.notion ? notionData(node).language || "" : (/^```([^\r\n]*)/.exec(node.source || "")?.[1] || "")).trim() || specified === "plain text";
  const displayed = automatic ? detected : specified;
  const root = document.createElement("div"); root.className = "document-code-language";
  const caption = document.createElement("span"); caption.className = "document-code-language-caption"; caption.textContent = t("codeLanguage");
  const id = `code-language-list-${++codePickerSequence}`;
  const trigger = document.createElement("button"); trigger.type = "button"; trigger.className = "document-code-language-trigger";
  trigger.setAttribute("aria-haspopup", "listbox"); trigger.setAttribute("aria-expanded", "false"); trigger.setAttribute("aria-controls", id);
  trigger.setAttribute("aria-label", `${t("codeLanguage")}: ${codeLanguageLabel(displayed)}${automatic ? `, ${t("codeLanguageDetected")}` : ""}`);
  const icon = iconNode(codeLanguageIcon(displayed)); icon.classList.add("document-code-language-icon");
  const short = document.createElement("span"); short.className = "document-code-language-short"; short.textContent = codeLanguageShortLabel(displayed); short.setAttribute("aria-hidden", "true");
  const name = document.createElement("span"); name.className = "document-code-language-name"; name.textContent = codeLanguageLabel(displayed);
  const status = document.createElement("span"); status.className = "document-code-language-status"; status.textContent = automatic ? t("codeLanguageDetected") : "";
  const chevron = iconNode("arrow-down"); chevron.classList.add("document-code-language-chevron");
  trigger.append(icon, short, name, status, chevron);
  const popover = document.createElement("div"); popover.className = "document-code-language-popover"; popover.hidden = true;
  const search = document.createElement("input"); search.type = "search"; search.className = "document-code-language-search"; search.placeholder = t("codeLanguageSearch"); search.setAttribute("aria-label", t("codeLanguageSearch"));
  const detectedButton = document.createElement("button"); detectedButton.type = "button"; detectedButton.className = "document-code-language-detect";
  const detectedIcon = iconNode(codeLanguageIcon(detected)); detectedIcon.classList.add("document-code-language-icon");
  const detectedText = document.createElement("span"); detectedText.textContent = `${t("codeLanguageAutoDetect")}: ${codeLanguageLabel(detected)}`;
  detectedButton.append(detectedIcon, detectedText);
  const options = document.createElement("div"); options.className = "document-code-language-options"; options.id = id; options.setAttribute("role", "listbox"); options.setAttribute("aria-label", t("codeLanguage"));
  const values = [...new Set([specified, ...CODE_LANGUAGES])];
  const renderOptions = (filter = "") => {
    options.replaceChildren();
    const filtered = values.filter((value) => codeLanguageLabel(value).toLowerCase().includes(filter.trim().toLowerCase()));
    for (const value of filtered) {
      const option = document.createElement("div"); option.className = "document-code-language-option"; option.setAttribute("role", "option"); option.setAttribute("aria-selected", String(normalizeCodeLanguage(value) === specified)); option.tabIndex = -1;
      const optionIcon = iconNode(codeLanguageIcon(value)); optionIcon.classList.add("document-code-language-icon");
      const code = document.createElement("span"); code.className = "document-code-language-short"; code.textContent = codeLanguageShortLabel(value); code.setAttribute("aria-hidden", "true");
      const label = document.createElement("span"); label.textContent = codeLanguageLabel(value);
      option.append(optionIcon, code, label);
      option.addEventListener("click", () => { close(); applyCodeLanguage(entry, value); });
      option.addEventListener("keydown", (event) => {
        const siblings = [...options.querySelectorAll('[role="option"]')]; const index = siblings.indexOf(option);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); siblings[(index + (event.key === "ArrowDown" ? 1 : -1) + siblings.length) % siblings.length]?.focus(); }
        else if (event.key === "Home" || event.key === "End") { event.preventDefault(); siblings[event.key === "Home" ? 0 : siblings.length - 1]?.focus(); }
        else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); option.click(); }
        else if (event.key === "Escape") { event.preventDefault(); close(true); }
      });
      options.append(option);
    }
    if (!filtered.length) { const empty = document.createElement("p"); empty.className = "document-code-language-empty"; empty.textContent = t("noLanguagesFound"); options.append(empty); }
  };
  const close = (restoreFocus = false) => { popover.hidden = true; trigger.setAttribute("aria-expanded", "false"); if (restoreFocus) trigger.focus(); };
  trigger.addEventListener("click", () => {
    const open = popover.hidden;
    popover.hidden = !open; trigger.setAttribute("aria-expanded", String(open));
    if (open) { search.value = ""; renderOptions(); requestAnimationFrame(() => search.focus()); }
  });
  search.addEventListener("input", () => renderOptions(search.value));
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); close(true); }
    else if (event.key === "ArrowDown") { event.preventDefault(); options.querySelector('[role="option"]')?.focus(); }
    else if (event.key === "Enter") { event.preventDefault(); options.querySelector('[role="option"]')?.click(); }
  });
  detectedButton.addEventListener("click", () => { close(); applyCodeLanguage(entry, detected); });
  popover.append(search, detectedButton, options); root.append(caption, trigger, popover);
  return root;
}
function documentEntries() {
  const markdown = new Map();
  for (const node of state.markdownNodes) { const list = markdown.get(node.segmentIndex) || []; list.push(node); markdown.set(node.segmentIndex, list); }
  const markers = [...state.raw.matchAll(/<!-- edgepress:(elements|notion) -->/g)].map((match) => match[1]);
  const output = [];
  let notionAdded = false, elementsAdded = false;
  const appendElements = (elements, depth = 0) => {
    for (const node of elements) {
      output.push({ node, element: true, depth });
      if (Array.isArray(node.children) && node.children.length) appendElements(node.children, depth + 1);
    }
  };
  const appendNotion = (blocks, depth = 0) => {
    for (const node of blocks) {
      output.push({ node, notion: true, depth });
      appendNotion(notionChildren(node), depth + 1);
    }
  };
  const maxSegment = Math.max(0, ...state.markdownNodes.map((node) => node.segmentIndex));
  for (let segment = 0; segment <= Math.max(maxSegment, markers.length); segment++) {
    for (const node of markdown.get(segment) || []) output.push({ node, markdown: true, depth: 0 });
    if (markers[segment] === "notion" && !notionAdded) { appendNotion(state.blocks?.notion?.blocks || []); notionAdded = true; }
    if (markers[segment] === "elements" && !elementsAdded && currentElements().length) { appendElements(currentElements()); elementsAdded = true; }
  }
  if (!notionAdded && state.blocks?.notion?.blocks?.length) appendNotion(state.blocks.notion.blocks);
  if (!elementsAdded && currentElements().length) appendElements(currentElements());
  return output;
}
function documentAction(icon, label, action) {
  const button = document.createElement("button"); button.type = "button"; button.className = "document-block-action"; button.title = label; button.setAttribute("aria-label", label); button.dataset[action] = ""; button.append(iconNode(icon)); return button;
}
function openBlockActionMenu(row) {
  const id=row?.dataset?.id;if(!id)return;
  if(state.editBefore)finishDocumentInput();
  const current=$(`#documentBlocks .document-block[data-id="${CSS.escape(id)}"]`);if(!current)return;
  state.activeId=id;
  const menu=current.querySelector(".document-block-menu");if(!menu)return;
  menu.open=true;menu.querySelector("button")?.focus();
}
function openBlockSettings(id) {
  finishDocumentInput();
  state.activeId = String(id || "") || null;
  state.task = "properties";
  for (const button of $$(".task-tabs [data-task]")) { const active = button.dataset.task === "properties"; button.classList.toggle("is-active", active); button.classList.toggle("active", active); }
  renderInspector();
  setDrawerOpen("right", true);
  requestAnimationFrame(() => $("#inspectorPanel")?.querySelector("input,textarea,select,button")?.focus());
}
function setDocumentMediaValue(entry, key, value) {
  const id = String(entry.node.id || "");
  const before = snapshot();
  if (entry.markdown) {
    const row = [...$("#documentBlocks").children].find((item) => item.dataset.id === id);
    const preview = row?.querySelector(".document-block-value");
    const media = preview?.querySelectorAll("img,video,audio")?.[entry.mediaIndex || 0];
    if (!media) return;
    if (key === "source") media.setAttribute("src", value);
    else if (key === "alt" && media.tagName?.toLowerCase() === "img") media.setAttribute("alt", value);
    const source = markdownSourceFromEditable(preview, entry.node.kind, entry.node.source);
    if (source !== entry.node.source) {
      state.raw = replaceMarkdownNode(state.raw, entry.node, source);
      state.markdownNodes = getMarkdownNodes(state.raw);
      commitHistory(before); dirty();
      if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
    }
    return;
  }
  if (entry.notion) {
    updateNotionNode(id, (target) => {
      const data = notionData(target);
      if (key === "source") {
        if (data.file) data.file = { ...data.file, url: value };
        else { data.type = "external"; data.external = { ...(data.external || {}), url: value }; delete data.file; }
      } else if (key === "caption") data.caption = writeRichText(data.caption, value);
      else if (key === "alt") { target.edgepress_alt = value; if (value.trim()) target.edgepress_decorative = false; }
      else if (key === "accessibleName") target.edgepress_accessible_name = value;
    });
    commitHistory(before);
    return;
  }
  updateNode(id, (target) => {
    target.props ||= {};
    if (key === "source") target.props.src = value;
    else if (key === "caption") target.props.caption = value;
    else if (key === "alt") target.props.alt = value;
    else if (key === "accessibleName") target.props.accessibleName = value;
  });
  commitHistory(before);
}
function renderDocumentMediaControls(entry, preview) {
  const node = entry.node, type = entry.notion ? notionType(node) : node.type;
  const notionMedia = entry.notion && ["image", "video", "audio", "pdf", "file"].includes(type);
  const elementMedia = entry.element && ["image", "video", "audio"].includes(type);
  const inlineMedia = entry.markdown && preview?.querySelector("img,video,audio");
  if (!notionMedia && !elementMedia && !inlineMedia) return null;
  const data = entry.notion ? notionData(node) : node.props || {};
  const mediaNodes = inlineMedia ? [...preview.querySelectorAll("img,video,audio")] : [preview?.matches?.("img,video,audio,a") ? preview : preview?.querySelector?.("img,video,audio,a")].filter(Boolean);
  if (!mediaNodes.length && (notionMedia || elementMedia)) mediaNodes.push({ tagName: type === "image" ? "IMG" : type === "video" ? "VIDEO" : type === "audio" ? "AUDIO" : "A", getAttribute: () => "" });
  const controls = document.createElement("div"); controls.className = "document-media-controls";
  mediaNodes.forEach((media, mediaIndex) => {
    const fields = document.createElement("div"); fields.className = "document-media-fields";
    const addField = (key, labelKey, value) => {
      const label = document.createElement("label"); label.className = "document-media-field";
      const caption = document.createElement("span"); caption.textContent = t(labelKey);
      const input = document.createElement("input"); input.type = "text"; input.value = String(value || ""); input.autocomplete = "off"; input.setAttribute("aria-label", caption.textContent);
      input.addEventListener("change", () => {
        const next = input.value.trim();
        if (key === "source" && !safeMediaSource(next)) { input.setCustomValidity(t("invalidMediaUrl")); input.reportValidity(); return; }
        input.setCustomValidity(""); setDocumentMediaValue({ ...entry, mediaIndex }, key, next);
      });
      label.append(caption, input); fields.append(label);
    };
    const mediaType = media.tagName.toLowerCase();
    const url = entry.notion ? mediaUrlForEditor(data) : entry.element ? data.src || media.getAttribute("src") : media.getAttribute("src");
    addField("source", entry.notion ? "notionMediaUrl" : "source", url);
    if (mediaType === "img") addField("alt", "alternativeText", entry.notion ? node.edgepress_alt || media.getAttribute("alt") : entry.element ? data.alt || media.getAttribute("alt") : media.getAttribute("alt"));
    if ((entry.notion || entry.element) && ["video", "audio"].includes(type)) addField("accessibleName", "accessibilityName", entry.notion ? node.edgepress_accessible_name || data.accessibility_label || "" : data.accessibleName || "");
    if (entry.notion && ["image", "video", "audio"].includes(type)) addField("caption", "notionCaption", notionText(node));
    controls.append(fields);
  });
  const mediaType = inlineMedia ? (mediaNodes[0]?.tagName === "IMG" ? "image" : mediaNodes[0]?.tagName === "VIDEO" ? "video" : "audio") : type;
  const replace = document.createElement("button"); replace.type = "button"; replace.className = "document-media-replace"; replace.append(iconNode("upload"), document.createTextNode(` ${t(mediaType === "image" ? "replaceImage" : "replaceMedia")}`));
  replace.addEventListener("click", () => { state.activeId = String(node.id); $("#assetUpload").click(); });
  controls.append(replace);
  return controls;
}
function renderPageProperties() {
  const panel = $("#pageProperties"), fields = $("#pagePropertyFields");
  if (!panel || !fields) return;
  panel.hidden = !state.current;
  if (panel.hidden) { fields.replaceChildren(); return; }
  panel.open = state.pagePropertiesOpen;
  fields.replaceChildren();
  const { data } = parseEditorFrontmatter(state.raw);
  const addField = (key, value, type = "text", multiline = false) => {
    const id = `page-property-${key}`;
    const label = document.createElement("label"); label.className = "page-property-field"; label.htmlFor = id;
    const caption = document.createElement("span"); caption.textContent = t(key === "date" ? "publishDate" : key === "url" ? "pageUrl" : key);
    const input = multiline ? document.createElement("textarea") : document.createElement("input");
    input.id = id; input.value = Array.isArray(value) ? value.join(", ") : String(value || "");
    input.setAttribute("aria-label", caption.textContent);
    if (input instanceof HTMLInputElement) input.type = type;
    if (multiline) input.rows = 2;
    input.addEventListener("change", () => {
      const next = key === "tags" ? input.value.split(",").map((item) => item.trim()).filter(Boolean) : input.value;
      const before = snapshot();
      state.raw = setFrontmatterField(state.raw, key, next);
      state.markdownNodes = getMarkdownNodes(state.raw);
      if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
      commitHistory(before); dirty(); renderDocumentList($("#pageSearch").value); renderDocumentEditor(); renderInspector();
    });
    label.append(caption, input); fields.append(label);
  };
  addField("date", data.date || "", "date");
  addField("category", data.category || "");
  addField("tags", data.tags || []);
  addField("summary", data.summary || "", "text", true);
  addField("url", data.url || data.permalink || "");
}
function safeMediaSource(value) {
  const source = String(value || "").trim();
  if (!source) return true;
  if (/^(?:https?:\/\/|\/|\.\.?\/)/i.test(source)) {
    try { return ["http:", "https:"].includes(new URL(source, location.origin).protocol); } catch { return false; }
  }
  return false;
}
function hideInlineFormatToolbar() {
  const toolbar = $("#inlineFormatToolbar");
  if (toolbar) { toolbar.hidden = true; $("#inlineLinkForm").hidden = true; }
}
function updateInlineFormatToolbar() {
  const toolbar = $("#inlineFormatToolbar");
  if (!toolbar || !currentDocumentEditor() || state.previewMode) { hideInlineFormatToolbar(); return; }
  if (!toolbar.hidden && toolbar.contains(document.activeElement)) return;
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) { hideInlineFormatToolbar(); return; }
  const range = selection.getRangeAt(0);
  const editable = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer.closest?.("[data-document-editable]")
    : range.commonAncestorContainer.parentElement?.closest("[data-document-editable]");
  if (!editable || !$("#documentEditor").contains(editable)) { hideInlineFormatToolbar(); return; }
  state.inlineRange = range.cloneRange();
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) { hideInlineFormatToolbar(); return; }
  toolbar.hidden = false;
  const bounds = toolbar.getBoundingClientRect(), width = bounds.width || 250, height = bounds.height || 40;
  let top = rect.top - height - 10;
  if (top < 8) top = rect.bottom + 10;
  toolbar.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2))}px`;
  toolbar.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, top))}px`;
}
function restoreInlineSelection() {
  const range = state.inlineRange;
  if (!range || !range.startContainer.isConnected || !range.endContainer.isConnected) return null;
  const selection = document.getSelection();
  selection.removeAllRanges(); selection.addRange(range);
  const editable = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer.closest?.("[data-document-editable]")
    : range.commonAncestorContainer.parentElement?.closest("[data-document-editable]");
  return editable && $("#documentEditor").contains(editable) ? editable : null;
}
function dispatchInlineInput(editable, inputType) {
  editable.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
  updateInlineFormatToolbar();
}
function applyInlineFormat(action) {
  const editable = restoreInlineSelection();
  if (!editable) return;
  beginFieldEdit();
  if (action === "code") {
    const selection = document.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const code = document.createElement("code"); code.append(range.extractContents());
    range.insertNode(code); range.selectNodeContents(code);
    selection.removeAllRanges(); selection.addRange(range);
    state.inlineRange = range.cloneRange();
    dispatchInlineInput(editable, "formatCode");
    return;
  }
  const command = action === "strikethrough" ? "strikeThrough" : action;
  try { document.execCommand(command, false); } catch { return; }
  dispatchInlineInput(editable, `format${command}`);
}
function safeDocumentLink(value) {
  const href = String(value || "").trim();
  if (!href || /^(?:https?:\/\/|mailto:|tel:|\/|#|\.\.?\/)/i.test(href)) {
    if (!href || /^(?:mailto:|tel:|\/|#|\.\.?\/)/i.test(href)) return href;
    try { return ["http:", "https:"].includes(new URL(href).protocol) ? href : ""; } catch { return ""; }
  }
  return "";
}
function applyInlineLink(value) {
  const editable = restoreInlineSelection(), href = safeDocumentLink(value);
  if (!editable || !href) return false;
  beginFieldEdit();
  try { document.execCommand("createLink", false, href); } catch { return false; }
  dispatchInlineInput(editable, "createLink");
  return true;
}
function openBlockConversion(id) {
  finishDocumentInput();
  state.activeId = id; state.blockPickerAnchor = id; state.blockPickerMode = "replace";
  $("#elementPicker").hidden = false; $("#elementSearch").value = ""; renderElementOptions(); $("#elementSearch").focus();
}
function renderDocumentEditor() {
  const title = $("#documentTitle"), list = $("#documentBlocks");
  if (!title || !list) return;
  title.dataset.placeholder = t("documentTitlePlaceholder");
  title.textContent = state.current?.title || "";
  $("#documentBreadcrumb").textContent = state.current?.title || "";
  renderPageProperties();
  list.replaceChildren();
  const entries = documentEntries();
  const notionPresent = Boolean(state.blocks?.notion?.blocks?.length);
  $(".document-actions .notion-export-menu").hidden = !notionPresent;
  for (const entry of entries) {
    const node = entry.node, id = String(node.id || "");
    const type = entry.element ? node.type : entry.notion ? notionType(node) : node.kind;
    const semanticType = String(type || "block").toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    const row = document.createElement("div"); row.className = "document-block document-block--" + semanticType; row.classList.toggle("is-active", state.activeId === id); row.dataset.id = id; row.dataset.blockType = semanticType; row.dataset.nodeKind = entry.element ? "element" : entry.notion ? "notion" : "markdown"; row.dataset.depth = String(Math.min(entry.depth, 8)); row.style.setProperty("--document-depth", String(Math.min(entry.depth, 8))); row.setAttribute("role", "listitem");
    const accessibleType = entry.element ? (words[state.locale]?.elements?.[type] || type) : entry.notion ? notionLabel(type) : (words[state.locale]?.blocks?.[type] || type);
    row.setAttribute("aria-label", `${accessibleType}${entry.depth ? `, ${entry.depth}` : ""}`);
    const tools = document.createElement("div"); tools.className = "document-block-tools";
    tools.append(documentAction("plus", t("addBlock"), "blockAdd"));
    const dragHandle = documentAction("grip-vertical", t("reorderBlock"), "blockHandle"); dragHandle.draggable = true; dragHandle.setAttribute("aria-describedby", "documentBreadcrumb"); tools.append(dragHandle);
    const menu = document.createElement("details"); menu.className = "document-block-menu";
    const handle = document.createElement("summary"); handle.className = "document-block-action document-block-handle"; handle.title = t("blockActions"); handle.setAttribute("aria-label", t("blockActions")); handle.append(iconNode("stack-2")); menu.append(handle);
    const menuItems = document.createElement("div"); menuItems.className = "document-block-menu-items"; menuItems.setAttribute("role", "group"); menuItems.setAttribute("aria-label", t("blockActions"));
    for (const [icon, labelKey, action] of [["adjustments-horizontal", "editBlockSettings", "blockEditSettings"], ["arrow-up", "moveUp", "blockMoveUp"], ["arrow-down", "moveDown", "blockMoveDown"], ["copy", "duplicate", "blockDuplicate"], ["trash", "delete", "blockDelete"]]) {
      const item = document.createElement("button"); item.type = "button"; item.className = `document-block-menu-item${action === "blockDelete" ? " is-danger" : ""}`; item.dataset[action] = ""; item.append(iconNode(icon), document.createTextNode(t(labelKey))); menuItems.append(item);
    }
    menu.append(menuItems); tools.append(menu);
    const content = document.createElement("div"); content.className = "document-block-content document-block-content--" + semanticType;
    if (entry.markdown && node.kind === "directive") content.classList.add("is-complex");
    const isCodeBlock = (entry.notion && type === "code") || (entry.markdown && node.kind === "code");
    let preview = isCodeBlock ? codeEditorElement(entry) : entry.element ? cloneElementPreview(id) : entry.notion ? clonePreviewBlock(id, false) : clonePreviewBlock(id);
    const editableElement = entry.element && ["heading", "text", "link", "button", "item", "option"].includes(type) && typeof node.props?.text === "string";
    const editableEquation = entry.notion && type === "equation";
    const canEdit = editableElement || editableEquation || !entry.element && (entry.notion ? notionTextIsDirectlyEditable(node) : !["divider", "table", "directive"].includes(node.kind));
    if (!preview && (entry.notion && ["image", "video", "audio", "pdf", "file"].includes(type) || entry.element && ["image", "video", "audio"].includes(type))) {
      const data = entry.notion ? notionData(node) : node.props || {};
      const url = entry.notion ? mediaUrlForEditor(data) : data.src;
      const figure = document.createElement("figure"); figure.className = "ep-notion-media document-media-fallback";
      if (url && type === "image") { const image = document.createElement("img"); image.src = url; image.alt = entry.notion ? node.edgepress_alt || "" : data.alt || ""; image.loading = "lazy"; figure.append(image); }
      else if (url && type === "video") { const video = document.createElement("video"); video.src = url; video.controls = true; video.preload = "metadata"; figure.append(video); }
      else if (url && type === "audio") { const audio = document.createElement("audio"); audio.src = url; audio.controls = true; audio.preload = "metadata"; figure.append(audio); }
      else if (url) { const link = document.createElement("a"); link.href = url; link.textContent = notionLabel(type); figure.append(link); }
      else { const empty = document.createElement("div"); empty.className = "document-media-empty"; empty.append(iconNode(type === "image" ? "photo" : type === "video" ? "video" : type === "audio" ? "volume" : "file-text")); const label = document.createElement("span"); label.textContent = t("mediaNeedsSource"); empty.append(label); figure.append(empty); }
      if (entry.notion && notionText(node)) { const caption = document.createElement("figcaption"); caption.textContent = notionText(node); figure.append(caption); }
      preview = figure;
    }
    if (!preview) preview = entry.element ? document.createElement("div") : entry.notion ? notionTextElement(node, notionLabel(type)) : markdownFallback(node);
    if (entry.element) {
      for (const child of [preview, ...$$("[data-ep-id], [data-ep-type], [data-notion-id]", preview)]) { child.removeAttribute("data-ep-id"); child.removeAttribute("data-ep-type"); child.removeAttribute("data-notion-id"); }
      preview.classList.add("document-element-preview");
      preview.setAttribute("aria-label", `${words[state.locale]?.elements?.[type] || type}: ${node.props?.text || node.props?.alt || ""}`.trim());
    }
    if (entry.notion && notionTextIsDirectlyEditable(node)) {
      for (const child of $$('[data-ep-id], [data-notion-id]', preview)) child.remove();
      if (!preview.textContent.trim() && notionText(node)) preview.textContent = notionText(node);
    }
    if ((entry.notion && type === "table") || (entry.markdown && node.kind === "table")) {
      let cellIndex=0;
      for(const cell of $$("th,td",preview)){
        cell.dataset.documentEditable="true";
        if (entry.notion) cell.dataset.notionTableCell=String(cellIndex++); else cell.dataset.markdownTableCell=String(cellIndex++);
        cell.contentEditable="true";cell.setAttribute("role","textbox");cell.setAttribute("aria-multiline","false");cell.setAttribute("aria-label",`${t("notionCell")} ${cellIndex}`);cell.spellcheck=true;
      }
    }
    preview.classList.add("document-block-value");
    if(type==="code")preview.classList.add("document-code");
    if (canEdit) {
      if (editableElement) preview.textContent = node.props.text || "";
      if (editableEquation) preview.textContent = notionData(node).expression || "";
      preview.contentEditable = type === "code" ? "plaintext-only" : "true"; preview.dataset.documentEditable = "true"; preview.spellcheck = type !== "code";
      preview.setAttribute("role", "textbox"); preview.setAttribute("aria-multiline", "true");
      preview.setAttribute("aria-label", type === "code" ? `${t("codeBlockEditor")}: ${codeLanguageLabel(effectiveCodeLanguage(entry))}` : `${entry.notion ? notionLabel(type) : words[state.locale]?.elements?.[type] || type}`.trim());
      if (!preview.textContent.trim()) preview.dataset.placeholder = t("addFirstBlock");
    } else {
      preview.contentEditable = "false"; content.classList.add("is-complex");
    }
    if (isCodeBlock) content.append(createCodeLanguageControl(entry));
    content.append(preview);
    const mediaControls = renderDocumentMediaControls(entry, preview);
    if (mediaControls) content.append(mediaControls);
    if (entry.notion) {
      const rawDetails = document.createElement("details"); rawDetails.className = "notion-raw-data";
      const summary = document.createElement("summary"); summary.textContent = t("notionRawData");
      const rawValue = document.createElement("pre"); rawValue.textContent = JSON.stringify(node, null, 2);
      rawDetails.append(summary, rawValue); content.append(rawDetails);
    }
    row.append(tools, content); list.append(row);
    if (state.pendingMarkdownKind && state.pendingMarkdownAnchorNodeId === id) list.append(createDocumentComposer());
  }
  if (!state.pendingMarkdownKind || !state.pendingMarkdownAnchorNodeId) list.append(createDocumentComposer());
  $("#documentAddLine").hidden = true;
}
function useAssetInDocument(url, file, mediaType) {
  if (!safeMediaSource(url)) return;
  const found = findNode(state.activeId);
  const nodeType = found?.notion ? notionType(found.node) : found?.node?.type;
  const matches = found?.notion ? nodeType === mediaType || mediaType === "pdf" && nodeType === "file"
    : found && !found.markdown ? nodeType === mediaType
      : found?.markdown && mediaType === "image" && $("#documentBlocks [data-id=\"" + CSS.escape(found.node.id) + "\"] .document-block-value img");
  if (matches) {
    if (found.markdown) setDocumentMediaValue({ ...found, mediaIndex: 0 }, "source", url);
    else setDocumentMediaValue({ ...found, element: !found.notion }, "source", url);
    return;
  }
  if (mediaType === "pdf") {
    insertElement("link");
    const link = findNode(state.activeId)?.node;
    if (link?.type === "link") updateNode(link.id, (target) => { target.props.href = url; target.props.text = file; });
    return;
  }
  insertElement(mediaType);
  const inserted = findNode(state.activeId)?.node;
  if (inserted?.type === mediaType) updateNode(inserted.id, (target) => {
    target.props ||= {}; target.props.src = url;
    if (mediaType === "image") target.props.alt = file;
    if (mediaType === "video" || mediaType === "audio") target.props.accessibleName = file;
  });
}
function createDocumentComposer() {
  const tailRow = document.createElement("div"); tailRow.className = "document-block document-tail"; tailRow.setAttribute("role", "listitem");
  const tailTools = document.createElement("div"); tailTools.className = "document-block-tools";
  tailTools.append(documentAction("plus", t("addBlock"), "blockAdd"));
  const tailContent = document.createElement("p"); tailContent.className = "document-block-value"; tailContent.contentEditable = "true"; tailContent.dataset.documentTail = "true"; tailContent.spellcheck = true; tailContent.setAttribute("role", "textbox"); tailContent.setAttribute("aria-multiline", "true"); tailContent.setAttribute("aria-label", t("addFirstBlock")); tailContent.dataset.placeholder = t("addFirstBlock");
  tailRow.append(tailTools, tailContent);
  return tailRow;
}
function markdownForKind(value, kind) {
  let inline;
  if (value?.nodeType === Node.ELEMENT_NODE) inline = markdownSourceFromEditable(value, "paragraph", "");
  else { const host = document.createElement("p"); host.textContent = String(value || ""); inline = markdownSourceFromEditable(host, "paragraph", ""); }
  const text = value?.nodeType === Node.ELEMENT_NODE ? (value.innerText || value.textContent || "") : String(value || "");
  if (/^heading[1-6]$/.test(kind)) return `${"#".repeat(Number(kind.at(-1)))} ${inline}`;
  if (kind === "bulletedList") return `- ${inline}`;
  if (kind === "numberedList") return `1. ${inline}`;
  if (kind === "toDo") return `- [ ] ${inline}`;
  if (kind === "quote") return `> ${inline}`;
  if (kind === "callout") return `> [!NOTE]\n> ${inline}`;
  if (kind === "code") return `\`\`\`\n${text}\n\`\`\``;
  if (kind === "divider") return "---";
  return inline;
}
function insertMarkdownAtDocumentEnd(source, anchorStart = null) {
  const before = snapshot();
  const node = insertMarkdownSource(source, anchorStart);
  if (!node) return;
  state.activeId = node.id;
  commitHistory(before); dirty();  renderDocumentEditor(); renderInspector();
  requestAnimationFrame(() => $$("#documentBlocks .document-block").find((row) => row.dataset.id === node.id)?.querySelector("[contenteditable='true']")?.focus());
}
function insertMarkdownSource(source, anchorStart = null) {
  const base = state.raw;
  const insertion = Number.isInteger(anchorStart) ? Math.max(0, Math.min(anchorStart, base.length)) : base.length;
  const head = base.slice(0, insertion), tail = base.slice(insertion);
  const separatorBefore = head && !head.endsWith("\n\n") ? (head.endsWith("\n") ? "\n" : "\n\n") : "";
  const separatorAfter = tail && !tail.startsWith("\n\n") ? (tail.startsWith("\n") ? "\n" : "\n\n") : "";
  state.raw = `${head}${separatorBefore}${source}${separatorAfter}${tail}`;
  state.markdownNodes = getMarkdownNodes(state.raw);
  const start = insertion + separatorBefore.length;
  return state.markdownNodes.find((item) => item.start === start) || state.markdownNodes.find((item) => item.start >= insertion) || null;
}
function currentDocumentEditor() { return state.editMode === "write" && !state.previewMode; }
function beginDocumentInput(event) {
  beginFieldEdit();
  const editable = event.target.closest("[data-document-editable], [data-document-tail], #documentTitle");
  const row = editable?.closest(".document-block");
  if (row?.dataset.id) state.activeId = row.dataset.id;
  if (editable?.dataset.documentTail === "true" && !state.pendingMarkdownKind) {
    state.pendingMarkdownKind = "paragraph";
    state.pendingMarkdownAnchorStart = state.raw.length;
    state.pendingMarkdownNodeId = null;
    state.pendingMarkdownHasValue = false;
  }
}
function syncMarkdownDocumentInput(editable) {
  const row = editable.closest(".document-block");
  const found = findNode(row?.dataset.id);
  if (!found?.markdown) return;
  const source = markdownSourceFromEditable(editable, found.node.kind, found.node.source);
  if (source === found.node.source) return;
  const start = found.node.start;
  state.raw = replaceMarkdownNode(state.raw, found.node, source);
  state.markdownNodes = getMarkdownNodes(state.raw);
  const current = state.markdownNodes.find((node) => node.start === start) || state.markdownNodes.find((node) => node.start <= start && node.end >= start);
  if (current) state.activeId = current.id;
  if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
  dirty();
}
function syncMarkdownTableCell(editable) {
  const row = editable.closest(".document-block"), found = findNode(row?.dataset.id);
  if (!found?.markdown || found.node.kind !== "table") return;
  const table = editable.closest("table");
  if (!table) return;
  const source = markdownTableSource(table, found.node.source);
  if (source === found.node.source) return;
  const start = found.node.start;
  state.raw = replaceMarkdownNode(state.raw, found.node, source);
  state.markdownNodes = getMarkdownNodes(state.raw);
  state.activeId = state.markdownNodes.find((node) => node.start === start)?.id || null;
  if (!$("#markdownDock").hidden) syncMarkdownEditor();
  dirty();
}
function syncNotionDocumentInput(editable) {
  const row = editable.closest(".document-block"), found = findNode(row?.dataset.id);
  if (!found?.notion) return;
  const type = notionType(found.node), data = notionData(found.node);
  if (type === "equation") { data.expression = editable.innerText || editable.textContent || ""; dirty(); return; }
  const richTextKey = Array.isArray(data.rich_text) ? "rich_text" : Array.isArray(data.caption) ? "caption" : null;
  if (richTextKey) data[richTextKey] = notionRichTextFromEditable(editable, data[richTextKey]);
  else updateNotionText(found.node, editable.innerText || editable.textContent || "");
  dirty();
}
function syncNotionTableCell(editable) {
  const row=editable.closest(".document-block"),found=findNode(row?.dataset.id);if(!found?.notion||notionType(found.node)!=="table")return;
  const cellIndex=Number(editable.dataset.notionTableCell);if(!Number.isInteger(cellIndex))return;
  let offset=0;
  for(const tableRow of notionChildren(found.node)){
    const cells=notionData(tableRow).cells||[];
    if(cellIndex<offset+cells.length){cells[cellIndex-offset]=notionRichTextFromEditable(editable,cells[cellIndex-offset]);dirty();return;}
    offset+=cells.length;
  }
}
function syncElementDocumentInput(editable) {
  const found = findNode(editable.closest(".document-block")?.dataset.id);
  if (!found?.element) return;
  const text = editable.innerText || editable.textContent || "";
  if (found.node.props?.text === text) return;
  found.node.props ||= {}; found.node.props.text = text; dirty();
}
function syncDocumentTail(editable) {
  const text = editable.innerText || editable.textContent || "";
  if (!text.trim()) {
    const found = state.pendingMarkdownNodeId ? findNode(state.pendingMarkdownNodeId) : null;
    if (found?.markdown && state.pendingMarkdownHasValue) {
      state.raw = replaceMarkdownNode(state.raw, found.node, "");
      state.markdownNodes = getMarkdownNodes(state.raw);
      state.pendingMarkdownNodeId = null; state.pendingMarkdownHasValue = false;
      dirty();
    }
    return;
  }
  const kind = state.pendingMarkdownKind || "paragraph";
  const source = markdownForKind(editable, kind);
  const found = state.pendingMarkdownNodeId ? findNode(state.pendingMarkdownNodeId) : null;
  if (found?.markdown) {
    const start = found.node.start;
    state.raw = replaceMarkdownNode(state.raw, found.node, source);
    state.markdownNodes = getMarkdownNodes(state.raw);
    const current = state.markdownNodes.find((node) => node.start === start) || state.markdownNodes.find((node) => node.start <= start && node.end >= start);
    state.pendingMarkdownNodeId = current?.id || null;
    state.activeId = current?.id || null;
  } else {
    const node = insertMarkdownSource(source, state.pendingMarkdownAnchorStart);
    state.pendingMarkdownNodeId = node?.id || null;
    state.activeId = node?.id || null;
  }
  state.pendingMarkdownHasValue = true;
  if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
  dirty();
}
function finishDocumentInput() {
  if (!state.editBefore) return;
  if (state.pendingMarkdownNodeId && !state.pendingMarkdownHasValue) {
    const found = findNode(state.pendingMarkdownNodeId);
    if (found?.markdown) state.raw = replaceMarkdownNode(state.raw, found.node, "");
    state.markdownNodes = getMarkdownNodes(state.raw);
  }
  endFieldEdit();
  state.pendingMarkdownAnchorStart = null; state.pendingMarkdownAnchorNodeId = null; state.pendingMarkdownKind = null; state.pendingMarkdownNodeId = null; state.pendingMarkdownHasValue = false;
   renderDocumentEditor(); renderInspector();
  if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
}
function setPendingMarkdownBlock(kind, anchorId = state.activeId) {
  const anchor = anchorId ? findNode(anchorId) : null;
  state.pendingMarkdownKind = kind;
  state.pendingMarkdownNodeId = null;
  state.pendingMarkdownHasValue = false;
  state.pendingMarkdownAnchorNodeId = anchor?.markdown ? anchor.node.id : null;
  state.pendingMarkdownAnchorStart = anchor?.markdown ? anchor.node.end : state.raw.length;
  $("#elementPicker").hidden = true;
  renderDocumentEditor();
  const composers = $$("[data-document-tail]");
  const composer = state.pendingMarkdownAnchorNodeId ? composers.find((item) => item.closest(".document-block")?.previousElementSibling?.dataset.id === state.pendingMarkdownAnchorNodeId) : composers.at(-1);
  if (composer) { composer.replaceChildren(); composer.focus(); }
}
function renderAssets() {
  const list = $("#assetList");
  list.replaceChildren();
  const filter = $("#assetSearch").value.toLowerCase();
  for (const asset of state.assets.filter((item) => `${item.file} ${item.url}`.toLowerCase().includes(filter))) {
    const button = document.createElement("button"); button.type = "button"; button.className = "asset-item"; button.dataset.url = asset.url; button.dataset.file = asset.file;
    if (/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(asset.file)) {
      const img = document.createElement("img"); img.src = asset.url; img.alt = ""; img.loading = "lazy"; img.width = 32; img.height = 32; img.style.objectFit = "cover"; img.style.borderRadius = "4px"; button.append(img);
    }
    const label = document.createElement("span"); label.textContent = asset.file; button.append(label); list.append(button);
  }
}
function setPane(name) {
  if (![...$$(".left-pane")].some((panel) => panel.id === name)) name = "pagesPane";
  state.pane = name;
  for (const panel of $$(".left-pane")) panel.hidden = panel.id !== name;
  for (const button of $$(".left-tabs [data-pane]")) { const active = button.dataset.pane === name; button.classList.toggle("is-active", active); button.classList.toggle("active", active); }
}
function installLeftPanelResizer() {
  const workspace = $(".workspace");
  const panel = $("#leftPanel");
  const resizer = $("#leftPanelResizer");
  if (!workspace || !panel || !resizer) return;
  const minimum = 210;
  let preferredWidth = 246;
  let width = 246;
  try {
    const saved = Number(localStorage.getItem("edgepress-studio-left-panel-width"));
    if (Number.isFinite(saved) && saved > 0) preferredWidth = saved;
  } catch {}
  const maximum = () => matchMedia("(max-width: 1000px)").matches
    ? 480
    : Math.max(minimum, Math.min(480, workspace.clientWidth - $(".inspector").getBoundingClientRect().width - 336));
  const apply = (value, remember = true) => {
    if (remember) preferredWidth = Math.round(value);
    width = Math.max(minimum, Math.min(maximum(), preferredWidth));
    document.documentElement.style.setProperty("--studio-left-panel-width", `${width}px`);
    resizer.setAttribute("aria-valuenow", String(width));
    resizer.setAttribute("aria-valuemax", String(maximum()));
    resizer.setAttribute("aria-valuetext", `${width} px`);
  };
  const persist = () => { try { localStorage.setItem("edgepress-studio-left-panel-width", String(preferredWidth)); } catch {} };
  apply(preferredWidth, false);
  resizer.addEventListener("pointerdown", (event) => {
    if (matchMedia("(max-width: 1000px)").matches || event.button !== 0) return;
    resizer.setPointerCapture(event.pointerId);
    workspace.classList.add("is-resizing");
    const startX = event.clientX;
    const startWidth = width;
    const direction = getComputedStyle(document.documentElement).direction === "rtl" ? -1 : 1;
    const move = (moveEvent) => apply(startWidth + (moveEvent.clientX - startX) * direction);
    const finish = () => {
      workspace.classList.remove("is-resizing");
      resizer.removeEventListener("pointermove", move);
      resizer.removeEventListener("pointerup", finish);
      resizer.removeEventListener("pointercancel", finish);
      persist();
    };
    resizer.addEventListener("pointermove", move);
    resizer.addEventListener("pointerup", finish, { once: true });
    resizer.addEventListener("pointercancel", finish, { once: true });
    event.preventDefault();
  });
  resizer.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 48 : 16;
    const rtl = getComputedStyle(document.documentElement).direction === "rtl";
    if (event.key === "Home") apply(minimum);
    else if (event.key === "End") apply(maximum());
    else if (event.key === "ArrowRight") apply(width + (rtl ? -step : step));
    else if (event.key === "ArrowLeft") apply(width + (rtl ? step : -step));
    else return;
    event.preventDefault();
    persist();
  });
  window.addEventListener("resize", () => apply(preferredWidth, false));
}
function setTask(name) {
  state.task = name;
  state.motionAdvanced = false;
  for (const button of $$(".task-tabs [data-task]")) { const active = button.dataset.task === name; button.classList.toggle("is-active", active); button.classList.toggle("active", active); }
  renderInspector();
  $("#timelineSettings").replaceChildren(); $("#timelineSettings").hidden = true; delete $("#timelineSettings").dataset.node;
  $("#timelineDock").hidden = true; $(".canvas-area").classList.remove("has-timeline");
  if (name === "interactions") requestAnimationFrame(() => $("#closeInteractionWorkspace").focus());
}
function selectionFromFrame(id) {
  state.activeId = id || null; state.multi.clear();
   renderInspector(); renderTimeline();
  if (state.task === "animation" && findNode(state.activeId)?.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
}
function field(labelText, value, onInput, options = {}) {
  const wrapper = document.createElement("label"); wrapper.className = "form-field";
  const label = document.createElement("span"); label.className = "form-label"; label.textContent = labelText; wrapper.append(label);
  let input;
  if (options.options) {
    input = document.createElement("select");
    input.className = "form-select form-select-sm";
    for (const item of options.options) { const option = document.createElement("option"); option.value = item.value; option.textContent = item.label; input.append(option); }
    input.value = value ?? "";
  } else if (options.multiline) {
    input = document.createElement("textarea"); input.className = "form-control"; input.value = value ?? "";
  } else {
    input = document.createElement("input"); input.className = "form-control form-control-sm"; input.type = options.type || "text"; input.value = value ?? "";
    if (options.type === "number") { input.min = options.min ?? "0"; input.max = options.max ?? ""; input.step = options.step ?? "1"; }
    if (options.placeholder) input.placeholder = options.placeholder;
  }
  input.addEventListener("focus", beginFieldEdit);
  input.addEventListener("input", () => { onInput(input.value); dirty(); });
  input.addEventListener("change", endFieldEdit);
  input.addEventListener("blur", endFieldEdit);
  wrapper.append(input); return wrapper;
}
function section(title) { const box = document.createElement("section"); box.className = "inspector-section"; const heading = document.createElement("h3"); heading.textContent = title; box.append(heading); return box; }
function fieldRow(parent, ...fields) { const row = document.createElement("div"); row.className = "form-grid"; fields.forEach((item) => row.append(item)); parent.append(row); }
function setResponsiveStyle(node, name, value) {
  const property = String(name).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  const viewport = state.viewport;
  let style;
  if (viewport === "desktop") { node.props ||= {}; node.props.style ||= {}; style = node.props.style; }
  else { node.responsive ||= {}; node.responsive[viewport] ||= { style: {} }; node.responsive[viewport].style ||= {}; style = node.responsive[viewport].style; }
  if (value === "") delete style[property]; else style[property] = value;
}
function readStyle(node, name) {
  const responsive = state.viewport === "desktop" ? {} : node.responsive?.[state.viewport]?.style || {};
  const style = responsive;
  const dashed = String(name).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return style[dashed] ?? style[name] ?? node.props?.style?.[dashed] ?? node.props?.style?.[name] ?? "";
}
function renderInspector() {
  const body = $("#inspectorBody"); body.replaceChildren();
  const interactionBody = $("#interactionWorkspaceBody"); interactionBody.replaceChildren();
  const interactionOpen = state.task === "interactions";
  $("#interactionWorkspace").hidden = !interactionOpen;
  const found = state.activeId ? findNode(state.activeId) : null;
  const node = found?.node;
  const selectedExtension=node&&found?.element?state.extensions.find((item)=>item.type===node.type):null;
  setText($("#inspectorTitle"), found?.markdown ? node.label : found?.notion ? notionLabel(notionType(node)) : node ? localized(selectedExtension?.label,words[state.locale]?.elements?.[node.type] || node.type) : (state.current?.title || t("nothingSelected")));
  if (state.current) {
    const settings = section(t("pageSettings"));
    const row = document.createElement("label"); row.className = "plugin-setting-row";
    const copy = document.createElement("span"); copy.append(document.createElement("strong"), document.createElement("small"));
    copy.children[0].textContent = t("pluginTocArticle");
    const tocEnabled = state.pluginSettings.toc?.enabled === true;
    copy.children[1].textContent = tocEnabled ? t("pluginTocArticleHint") : t("tocPluginInactiveHint");
    const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.checked = frontmatterBoolean(state.raw, "toc");
    toggle.addEventListener("change", async () => {
      if (toggle.checked && !tocEnabled) {
        toggle.disabled = true;
        setSaveState(t("tocPluginEnabling"));
        try {
          const available = new Set((state.pluginSettings.plugins || []).map((plugin) => plugin.name));
          const configuredSettings = Object.fromEntries(
            ["search", "consent", "rss", "sitemap", "dataSaver", "toc"]
              .filter((name) => available.has(name))
              .map((name) => [name, state.pluginSettings[name]])
          );
          const result = await request("/__edgepress/api/plugins", {
            method: "PUT",
            body: JSON.stringify({ ...configuredSettings, toc: { enabled: true } })
          });
          state.pluginSettings = { ...result.settings, plugins: result.plugins };
          setSaveState(t("tocPluginEnabled"));
        } catch (error) {
          toggle.checked = false;
          setSaveState(`${t("tocPluginEnableFailed")} ${error.message}`, "error");
          return;
        } finally {
          toggle.disabled = false;
        }
      }
      const before = snapshot();
      state.raw = setFrontmatterBoolean(state.raw, "toc", toggle.checked);
      state.markdownNodes = getMarkdownNodes(state.raw);
      commitHistory(before); dirty();  renderInspector();
      if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
    });
    row.append(copy, toggle); settings.append(row);
    body.append(settings);
  }
  if (!node) {
    const note = document.createElement("p"); note.className = "empty-note"; note.textContent = state.current ? t("siteSettingsHint") : t("selectPage"); (interactionOpen ? interactionBody : body).append(note);
    if (!interactionOpen) renderNotionObjectGraph(body);
    return;
  }
  if (found.markdown) {
    if (interactionOpen || state.task === "animation") {
      const note = document.createElement("p"); note.className = "empty-note"; note.textContent = t("markdownDesignHint"); (interactionOpen ? interactionBody : body).append(note); return;
    }
    const content = section(t("markdownContent"));
    const hint = document.createElement("p"); hint.className = "empty-note"; hint.textContent = t("markdownElementHint"); content.append(hint);
    content.append(field(t("markdownSource"), node.source, (value) => updateMarkdownSelection(node.id, value), { multiline: true }));
    const actions = document.createElement("div"); actions.className = "inspector-actions";
    const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.className = "btn btn-outline-secondary"; duplicate.textContent = t("duplicate"); duplicate.addEventListener("click", duplicateSelected);
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn danger"; remove.textContent = t("delete"); remove.addEventListener("click", deleteSelected);
    actions.append(duplicate, remove); body.append(content, actions); return;
  }
  if (found.notion) {
    renderNotionInspector(body, node);
    if (interactionOpen || state.task === "animation") {
      const note = document.createElement("p"); note.className = "empty-note"; note.textContent = t("notionBlockNoMotion");
      (interactionOpen ? interactionBody : body).append(note);
    }
    return;
  }
  if (interactionOpen) { renderInteractionPanel(interactionBody, node); return; }
  if (state.task === "animation") { renderAnimationPanel(body, node); return; }

  const content = section(t("content"));
  if (["heading","text","link","button","item","option","custom"].includes(node.type)) {
    content.append(field(t("text"), node.props?.text || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.text = value; }), { multiline: node.type === "text" }));
  }
  if (node.type === "icon") content.append(field(t("iconName"), node.props?.name || "photo", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.name = value.trim().toLowerCase(); }), { placeholder: "photo" }));
  if (["link","button"].includes(node.type)) content.append(field(t("url"), node.props?.href || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.href = value; }), { placeholder: "https://" }));
  if (node.type === "image" || node.type === "video" || node.type === "audio") {
    content.append(field(t("source"), node.props?.src || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.src = value; }), { placeholder: "https://" }));
    if (node.type === "image") {
      if (node.props?.src) {
        const imagePreview = document.createElement("img"); imagePreview.className = "inspector-image-preview"; imagePreview.src = node.props.src; imagePreview.alt = node.props.alt || ""; imagePreview.setAttribute("aria-label", t("imagePreview")); content.append(imagePreview);
      }
      const replace = document.createElement("button"); replace.type = "button"; replace.className = "btn btn-outline-secondary"; replace.textContent = t("replaceImage"); replace.addEventListener("click", () => $("#assetUpload").click()); content.append(replace);
      content.append(field(t("alternativeText"), node.props?.alt || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.alt = value; })));
      fieldRow(content,
        field(t("objectFit"), readStyle(node, "objectFit"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "objectFit", value)), { options: ["", "cover", "contain", "fill", "none", "scale-down"].map((value) => ({ value, label: value || t("automatic") })) }),
        field(t("objectPosition"), readStyle(node, "objectPosition"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "objectPosition", value)), { placeholder: "center" })
      );
    }
  }
  if (node.type === "heading") content.append(field(t("level"), node.props?.level || 2, (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.level = Number(value) || 2; }), { options: [1,2,3,4,5,6].map((value) => ({ value, label: `H${value}` })) }));
  if (node.type === "input") content.append(field(t("type"), node.props?.inputType || "text", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.inputType = value; }), { options: ["text","search","email","url","number","checkbox","radio","file"].map((value) => ({ value, label: value })) }));
  if (["input","textarea","select"].includes(node.type)) content.append(field(t("accessibilityName"), node.props?.accessibleName || node.props?.["aria-label"] || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.accessibleName = value; })));
  for(const fieldSpec of selectedExtension?.fields||[]){
    const fieldType=fieldSpec.type||"text";
    const options=Array.isArray(fieldSpec.options)?{options:fieldSpec.options.map((item)=>typeof item==="string"?{value:item,label:item}:{value:item.value,label:localized(item.label,item.value)} )}:{};
    content.append(field(localized(fieldSpec.label,fieldSpec.name),node.props?.[fieldSpec.name]??fieldSpec.default??"",(value)=>updateNode(node.id,(target)=>{target.props ||= {};target.props[fieldSpec.name]=value;}),{...options,type:fieldType,placeholder:localized(fieldSpec.placeholder)}));
  }
  if (!content.children.length) { const note = document.createElement("p"); note.className = "empty-note"; note.textContent = t("elementHasNoText"); content.append(note); }
  body.append(content);

  if (["container","section","list","item"].includes(node.type)) {
    const layout = section(t("layout"));
    layout.append(field(t("display"), readStyle(node, "display"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "display", value)), { options: [{value:"",label:t("automatic")},{value:"block",label:"Block"},{value:"flex",label:"Flex"},{value:"grid",label:"Grid"}] }));
    const row = document.createElement("div"); row.className = "segment btn-group btn-group-sm";
    for (const [label, value] of [[t("horizontal"),"row"],[t("vertical"),"column"]]) { const button=document.createElement("button");button.type="button";button.className="btn btn-outline-secondary";button.textContent=label;const active=readStyle(node,"flexDirection")===value;button.classList.toggle("is-active",active);button.classList.toggle("active",active);button.addEventListener("click",()=>mutate(()=>{const target=findNode(node.id)?.node;if(target){target.props ||= {};target.props.style ||= {};target.props.style.display="flex";target.props.style["flex-direction"]=value;}}));row.append(button); }
    const displayMode = readStyle(node, "display");
    if (displayMode === "grid") {
      fieldRow(layout,
        field(t("columns"), readStyle(node, "gridTemplateColumns"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridTemplateColumns", value)), { placeholder: "repeat(3, minmax(0, 1fr))" }),
        field(t("rows"), readStyle(node, "gridTemplateRows"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridTemplateRows", value)), { placeholder: "auto" })
      );
      layout.append(field(t("wrap"), readStyle(node, "gridAutoFlow"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridAutoFlow", value)), { options: ["row", "column", "row dense", "column dense"].map((value) => ({ value, label: value })) }));
    } else if (displayMode === "flex") {
      layout.append(field(t("flowDirection"), readStyle(node, "flexDirection"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "flexDirection", value)), { options: [{value:"row",label:t("horizontal")},{value:"column",label:t("vertical")},{value:"row-reverse",label:"Row reverse"},{value:"column-reverse",label:"Column reverse"}] }), row);
      fieldRow(layout,
        field(t("alignItems"), readStyle(node, "alignItems"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "alignItems", value)), { options: ["stretch", "start", "center", "end", "baseline"].map((value) => ({ value, label: value })) }),
        field(t("justifyContent"), readStyle(node, "justifyContent"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "justifyContent", value)), { options: ["start", "center", "end", "space-between", "space-around", "space-evenly"].map((value) => ({ value, label: value })) })
      );
      layout.append(field(t("wrap"), readStyle(node, "flexWrap"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "flexWrap", value)), { options: ["nowrap", "wrap", "wrap-reverse"].map((value) => ({ value, label: value })) }));
    }
    fieldRow(layout,
      field(t("gap"), readStyle(node, "gap"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gap", value)), { placeholder: "16px" }),
      field(t("padding"), readStyle(node, "padding"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "padding", value)), { placeholder: "24px" })
    );
    body.append(layout);
  }

  const sizing = section(t("size"));
  fieldRow(sizing,
    field(t("width"), readStyle(node, "width"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "width", value)), { placeholder: "auto" }),
    field(t("height"), readStyle(node, "height"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "height", value)), { placeholder: "auto" })
  );
  fieldRow(sizing,
    field(t("minWidth"), readStyle(node, "minWidth"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "minWidth", value))),
    field(t("minHeight"), readStyle(node, "minHeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "minHeight", value)))
  );
  if (node.type !== "image") sizing.append(field(t("maxWidth"), readStyle(node, "maxWidth"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "maxWidth", value)), { placeholder: "100%" }));
  sizing.append(field(t("position"), readStyle(node, "position"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "position", value)), { options: ["", "static", "relative", "absolute", "fixed", "sticky"].map((value) => ({ value, label: value || t("automatic") })) }));
  body.append(sizing);

  const appearance = section(t("style"));
  fieldRow(appearance,
    field(t("color"), readStyle(node, "color"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "color", value)), { placeholder: "#26332c" }),
    field(t("background"), readStyle(node, "backgroundColor"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "backgroundColor", value)), { placeholder: "transparent" })
  );
  fieldRow(appearance,
    field(t("radius"), readStyle(node, "borderRadius"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "borderRadius", value)), { placeholder: "8px" }),
    field(t("state"), node.state || "default", (value) => updateNode(node.id, (target) => { target.state = value || "default"; }))
  );
  if (["heading","text","link","button","item","option"].includes(node.type)) {
    fieldRow(appearance,
      field(t("fontSize"), readStyle(node, "fontSize"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "fontSize", value)), { placeholder: "1rem" }),
      field(t("fontWeight"), readStyle(node, "fontWeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "fontWeight", value)), { placeholder: "400" })
    );
    fieldRow(appearance,
      field(t("lineHeight"), readStyle(node, "lineHeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "lineHeight", value)), { placeholder: "1.5" }),
      field(t("letterSpacing"), readStyle(node, "letterSpacing"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "letterSpacing", value)), { placeholder: "normal" })
    );
  }
  body.append(appearance);

  const responsive = section(t("responsive"));
  const segment = document.createElement("div"); segment.className = "segment btn-group btn-group-sm";
  for (const [label, value] of [[t("desktopOverride"),"desktop"],[t("tabletOverride"),"tablet"],[t("mobileOverride"),"mobile"]]) {
    const button = document.createElement("button"); button.type = "button"; button.className = "btn btn-outline-secondary"; button.textContent = label; const active = state.viewport === value; button.classList.toggle("is-active", active); button.classList.toggle("active", active); button.addEventListener("click", () => { state.viewport = value; renderInspector(); }); segment.append(button);
  }
  responsive.append(segment); body.append(responsive);

  const advancedToggle = document.createElement("button"); advancedToggle.className = "btn btn-outline-secondary w-100"; advancedToggle.type = "button"; advancedToggle.textContent = t("advanced");
  const advanced = document.createElement("div"); advanced.hidden = true; advanced.className = "inspector-section";
  advanced.append(field(t("cssClasses"), node.props?.className || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.className = value; })));
  advanced.append(field(t("styleJson"), JSON.stringify(node.props?.style || {}, null, 2), (value) => {
    try { const style = JSON.parse(value); updateNode(node.id, (target) => { target.props ||= {}; target.props.style = style; }); }
    catch { /* Keep an incomplete JSON edit local until it parses. */ }
  }, { multiline: true }));
  advanced.append(field(t("statesJson"), JSON.stringify(node.states || {}, null, 2), (value) => {
    try { const states = JSON.parse(value); if (states && typeof states === "object" && !Array.isArray(states)) updateNode(node.id, (target) => { target.states = states; }); } catch {}
  }, { multiline: true }));
  advanced.append(field(t("bindingsJson"), JSON.stringify(node.bindings || node.props?.bindings || {}, null, 2), (value) => {
    try { const bindings = JSON.parse(value); if (bindings && typeof bindings === "object" && !Array.isArray(bindings)) updateNode(node.id, (target) => { target.bindings = bindings; }); } catch {}
  }, { multiline: true }));
  advancedToggle.addEventListener("click", () => { advanced.hidden = !advanced.hidden; advancedToggle.textContent = `${t("advanced")} ${advanced.hidden ? "+" : "−"}`; });
  body.append(advancedToggle, advanced);

  const actions = document.createElement("div"); actions.className = "inspector-actions";
  const interactionButton = document.createElement("button"); interactionButton.type = "button"; interactionButton.className = "btn btn-outline-secondary"; interactionButton.textContent = t("openInteraction"); interactionButton.addEventListener("click", () => setTask("interactions"));
  const motionButton = document.createElement("button"); motionButton.type = "button"; motionButton.className = "btn btn-outline-secondary"; motionButton.textContent = t("motion"); motionButton.addEventListener("click", () => setTask("animation"));
  const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.className = "btn btn-outline-secondary"; duplicate.textContent = t("duplicate"); duplicate.addEventListener("click", duplicateSelected);
  const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn danger"; remove.textContent = t("delete"); remove.addEventListener("click", deleteSelected);
  actions.append(interactionButton, motionButton, duplicate, remove); body.append(actions);
}
function renderNotionInspector(parent, node) {
  const type = notionType(node), data = notionData(node);
  const details = section(t("notionBlockFields"));
  const isRichText = Array.isArray(data.rich_text);
  const isCaption = Array.isArray(data.caption);
  const richText = isRichText ? data.rich_text : isCaption ? data.caption : null;
  if (richText) {
    if (!richText.length) {
      details.append(field(t(isCaption ? "notionCaption" : "notionText"), "", (value) => updateNotionNode(node.id, (target) => { notionData(target)[isCaption ? "caption" : "rich_text"] = value ? [{ type: "text", text: { content: value, link: null } }] : []; }), { multiline: true }));
    } else {
      for (let index = 0; index < richText.length; index++) {
        const part = richText[index];
        if (part?.type !== "text" || !part.text || typeof part.text.content !== "string") continue;
        details.append(field(`${t(isCaption ? "notionCaption" : "notionTextRun")} ${index + 1}`, part.text.content, (value) => updateNotionNode(node.id, (target) => {
          const valueAt = notionData(target)[isCaption ? "caption" : "rich_text"]?.[index];
          if (!valueAt?.text) return;
          valueAt.text.content = value;
          if (Object.hasOwn(valueAt, "plain_text")) valueAt.plain_text = value;
        })));
        const format = document.createElement("fieldset"); format.className = "notion-text-format";
        const legend = document.createElement("legend"); legend.textContent = t("notionFormat"); format.append(legend);
        const annotation = part.annotations || {};
        for (const [key, labelKey] of [["bold", "notionBold"], ["italic", "notionItalic"], ["strikethrough", "notionStrikethrough"], ["underline", "notionUnderline"], ["code", "notionCode"]]) {
          const row = document.createElement("label"); row.className = "notion-format-toggle";
          const label = document.createElement("span"); label.textContent = t(labelKey);
          const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.checked = annotation[key] === true;
          toggle.addEventListener("focus", beginFieldEdit);
          toggle.addEventListener("change", () => {
            updateNotionNode(node.id, (target) => {
              const run = notionData(target)[isCaption ? "caption" : "rich_text"]?.[index];
              if (!run?.text) return;
              run.annotations ||= { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" };
              run.annotations[key] = toggle.checked;
            });
            endFieldEdit();
          });
          row.append(label, toggle); format.append(row);
        }
        const colors = t("notionColors");
        format.append(field(t("notionColor"), annotation.color || "default", (value) => updateNotionNode(node.id, (target) => {
          const run = notionData(target)[isCaption ? "caption" : "rich_text"]?.[index];
          if (!run?.text) return;
          run.annotations ||= { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" };
          run.annotations.color = value;
        }), { options: Object.entries(colors).map(([value, label]) => ({ value, label })) }));
        format.append(field(t("notionLinkUrl"), part.text.link?.url || "", (value) => updateNotionNode(node.id, (target) => {
          const run = notionData(target)[isCaption ? "caption" : "rich_text"]?.[index];
          if (!run?.text) return;
          run.text.link = value.trim() ? { ...(run.text.link || {}), url: value.trim() } : null;
          delete run.href;
        }), { placeholder: "https://" }));
        details.append(format);
      }
      const addRun = document.createElement("button"); addRun.type = "button"; addRun.className = "btn btn-link btn-sm text-button"; addRun.textContent = t("notionAddTextRun");
      addRun.addEventListener("click", () => { mutate(() => { const target=findNode(node.id)?.node;if(target){const key=isCaption?"caption":"rich_text";notionData(target)[key].push({type:"text",text:{content:"",link:null}});} });renderInspector(); });
      details.append(addRun);
    }
  }
  if (type === "equation") details.append(field(t("notionExpression"), data.expression || "", (value) => updateNotionNode(node.id, (target) => { notionData(target).expression = value; }), { multiline: true }));
  if (type === "to_do") {
    const checked = document.createElement("label"); checked.className = "plugin-setting-row";
    const label = document.createElement("span"); label.textContent = t("notionChecked");
    const input = document.createElement("input"); input.type = "checkbox"; input.checked = data.checked === true;
    input.addEventListener("focus", beginFieldEdit); input.addEventListener("change", () => { updateNotionNode(node.id, (target) => { notionData(target).checked = input.checked; }); endFieldEdit(); });
    checked.append(label, input); details.append(checked);
  }
  if (type === "code") details.append(field(t("notionLanguage"), data.language || "plain text", (value) => updateNotionNode(node.id, (target) => { notionData(target).language = value; })));
  if (["embed", "bookmark", "link_preview"].includes(type)) details.append(field(t("url"), data.url || "", (value) => updateNotionNode(node.id, (target) => { notionData(target).url = value; }), { placeholder: "https://" }));
  if (["image", "video", "audio", "pdf", "file"].includes(type)) details.append(field(t("notionMediaUrl"), mediaUrlForEditor(data), (value) => updateNotionNode(node.id, (target) => {
    const media = notionData(target);
    if (media.file) media.file = { ...media.file, url: value };
    else { media.type = "external"; media.external = { ...(media.external || {}), url: value }; delete media.file; }
  }), { placeholder: "https://" }));
  if (["child_page", "child_database", "template", "tab", "meeting_notes"].includes(type)) details.append(field(t("notionTitle"), data.title || "", (value) => updateNotionNode(node.id, (target) => { notionData(target).title = value; })));
  if (type === "callout") details.append(field(t("notionIconEmoji"), data.icon?.emoji || "", (value) => updateNotionNode(node.id, (target) => { notionData(target).icon = { type: "emoji", emoji: value }; })));
  if (type === "link_to_page") {
    const targetType = ["page_id", "database_id", "data_source_id"].find((key) => Object.hasOwn(data, key)) || data.type || "page_id";
    details.append(field(t("notionTargetType"), targetType, (value) => updateNotionNode(node.id, (target) => {
      const targetData = notionData(target);
      const id = targetData[targetData.type] || targetData.page_id || targetData.database_id || targetData.data_source_id || "";
      for (const key of ["page_id", "database_id", "data_source_id"]) delete targetData[key];
      targetData.type = value;
      targetData[value] = id;
    }), { options: ["page_id", "database_id", "data_source_id"].map((value) => ({ value, label: t(value === "page_id" ? "notionPageId" : value === "database_id" ? "notionDatabaseId" : "notionDataSourceId") })) }));
    details.append(field(t(targetType === "page_id" ? "notionPageId" : targetType === "database_id" ? "notionDatabaseId" : "notionDataSourceId"), data[targetType] || "", (value) => updateNotionNode(node.id, (target) => { notionData(target)[targetType] = value; })));
  }
  if (type === "table") {
    details.append(field(t("notionTableWidth"), String(data.table_width || 1), (value) => updateNotionNode(node.id, (target) => {
      const table = notionData(target);
      const width = Math.max(1, Math.min(100, Math.trunc(Number(value)) || 1));
      table.table_width = width;
      for (const row of notionChildren(target)) {
        const cells = notionData(row).cells || (notionData(row).cells = []);
        while (cells.length > width) cells.pop();
        while (cells.length < width) cells.push([]);
      }
    }), { type: "number", min: 1, max: 100 }));
    for (const [key, labelKey] of [["has_column_header", "notionColumnHeader"], ["has_row_header", "notionRowHeader"]]) {
      const row = document.createElement("label"); row.className = "plugin-setting-row";
      const label = document.createElement("span"); label.textContent = t(labelKey);
      const input = document.createElement("input"); input.type = "checkbox"; input.checked = data[key] === true; input.setAttribute("aria-label", t(labelKey));
      input.addEventListener("focus", beginFieldEdit); input.addEventListener("change", () => { updateNotionNode(node.id, (target) => { notionData(target)[key] = input.checked; }); endFieldEdit(); });
      row.append(label, input); details.append(row);
    }
  }
  if (type === "table_row") {
    const cells = Array.isArray(data.cells) ? data.cells : [];
    cells.forEach((cell, index) => details.append(field(`${t("notionCell")} ${index + 1}`, notionText({ type: "table_row", table_row: { cells: [cell] } }), (value) => updateNotionNode(node.id, (target) => {
      const row = notionData(target).cells[index] || [];
      const firstText = row.find((part) => part?.type === "text" && part.text);
      if (firstText) { firstText.text.content = value; if (Object.hasOwn(firstText, "plain_text")) firstText.plain_text = value; }
      else notionData(target).cells[index] = value ? [{ type: "text", text: { content: value, link: null } }] : [];
    }))));
  }
  if (type === "image") {
    if (mediaUrlForEditor(data)) {
      const preview = document.createElement("img"); preview.className = "inspector-image-preview"; preview.src = mediaUrlForEditor(data); preview.alt = String(node.edgepress_alt || notionText(node) || ""); preview.loading = "lazy"; details.append(preview);
    }
    details.append(field(t("alternativeText"), node.edgepress_alt || "", (value) => updateNotionNode(node.id, (target) => { target.edgepress_alt = value; if (value.trim()) target.edgepress_decorative = false; })));
    const decorativeRow = document.createElement("label"); decorativeRow.className = "plugin-setting-row";
    const decorativeName = document.createElement("span"); decorativeName.textContent = t("decorativeImage");
    const decorative = document.createElement("input"); decorative.type = "checkbox"; decorative.checked = node.edgepress_decorative === true;
    decorative.setAttribute("aria-label", t("decorativeImage")); decorative.addEventListener("focus", beginFieldEdit);
    decorative.addEventListener("change", () => { updateNotionNode(node.id, (target) => { target.edgepress_decorative = decorative.checked; }); endFieldEdit(); });
    decorativeRow.append(decorativeName, decorative); details.append(decorativeRow);
  }
  if (["video", "audio"].includes(type)) {
    details.append(field(t("accessibilityName"), node.edgepress_accessible_name || data.accessibility_label || "", (value) => updateNotionNode(node.id, (target) => { target.edgepress_accessible_name = value; })));
  }
  if (type === "to_do" || type.startsWith("heading_") || ["paragraph", "bulleted_list_item", "numbered_list_item", "quote", "toggle", "callout"].includes(type)) {
    if (!richText && !Array.isArray(data.rich_text)) details.append(field(t("notionText"), "", (value) => updateNotionNode(node.id, (target) => { notionData(target).rich_text = value ? [{ type: "text", text: { content: value, link: null } }] : []; }), { multiline: true }));
  }
  const raw = section(t("notionBlockJson"));
  const textarea = document.createElement("textarea"); textarea.className = "form-control notion-json-editor"; textarea.spellcheck = false; textarea.value = notionBlockSource(node); textarea.setAttribute("aria-label", t("notionBlockJson"));
  const status = document.createElement("small"); status.className = "notion-json-status";
  textarea.addEventListener("focus", beginFieldEdit);
  textarea.addEventListener("input", () => {
    try {
      const parsed = JSON.parse(textarea.value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("notionJsonObjectRequired"));
      if (!parsed.id) parsed.id = node.id;
      if (parsed.id !== node.id && findNode(parsed.id)) throw new Error(t("notionDuplicateId"));
      updateNotionNode(node.id, (target) => { Object.keys(target).forEach((key) => delete target[key]); Object.assign(target, parsed); });
      state.activeId = parsed.id;
      status.textContent = ""; textarea.setCustomValidity("");
    } catch (error) { status.textContent = error instanceof SyntaxError ? t("notionJsonInvalid") : error.message; textarea.setCustomValidity(status.textContent); }
  });
  textarea.addEventListener("change", endFieldEdit); textarea.addEventListener("blur", endFieldEdit);
  raw.append(textarea, status);
  parent.append(details, raw);
  const actions = document.createElement("div"); actions.className = "inspector-actions";
  const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.className = "btn btn-outline-secondary"; duplicate.textContent = t("duplicate"); duplicate.addEventListener("click", duplicateSelected);
  const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn danger"; remove.textContent = t("delete"); remove.addEventListener("click", deleteSelected);
  actions.append(duplicate, remove); parent.append(actions);
}
function renderNotionObjectGraph(parent) {
  const notion = state.blocks?.notion;
  if (!notion?.objectGraph && !notion?.sourceObject) return;
  const box = section(t("notionObjectGraph"));
  const hint = document.createElement("p"); hint.className = "empty-note"; hint.textContent = t("notionObjectGraphHint"); box.append(hint);
  const label = document.createElement("label"); label.className = "form-field";
  const labelText = document.createElement("span"); labelText.className = "form-label"; labelText.textContent = t("notionObjectGraph");
  const textarea = document.createElement("textarea"); textarea.className = "form-control notion-json-editor"; textarea.spellcheck = false;
  const source = notion.sourceObject ?? notion.objectGraph?.raw ?? notion.objectGraph;
  textarea.value = JSON.stringify(source, null, 2); textarea.setAttribute("aria-label", t("notionObjectGraph"));
  const status = document.createElement("p"); status.className = "notion-json-status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  textarea.addEventListener("focus", beginFieldEdit);
  textarea.addEventListener("input", () => {
    try {
      const parsed = JSON.parse(textarea.value);
      if (!parsed || typeof parsed !== "object") throw new Error(t("notionJsonObjectRequired"));
      const records = Array.isArray(parsed) ? parsed : Array.isArray(parsed.results) ? parsed.results : Array.isArray(parsed.records) ? parsed.records : [parsed];
      notion.sourceObject = clone(parsed);
      notion.objectGraph = {
        ...(notion.objectGraph || {}), format: "notion-object-graph", records: clone(records), raw: clone(parsed),
        objectTypes: [...new Set(records.map((record) => String(record?.object || record?.type || "unknown")))]
      };
      status.textContent = t("notionObjectGraphValid"); textarea.setCustomValidity(""); dirty();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? t("notionJsonInvalid") : error.message; textarea.setCustomValidity(status.textContent);
    }
  });
  textarea.addEventListener("change", endFieldEdit); textarea.addEventListener("blur", endFieldEdit);
  label.append(labelText, textarea); box.append(label, status); parent.append(box);
}
function mediaUrlForEditor(data) { const media = data?.file || data?.external; return media?.url || data?.url || ""; }
function updateNode(id, updater) {
  const found = findNode(id); if (!found) return;
  updater(found.node);
  dirty();  renderDocumentEditor(); renderTimeline();
  if (state.task === "animation" && found.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
}
function renderInteractionPanel(parent, node) {
  const intro = document.createElement("p"); intro.className = "empty-note"; intro.textContent = t("interactionHint"); parent.append(intro);
  const list = Array.isArray(node.interactions) ? node.interactions : [];
  for (let index = 0; index < list.length; index++) {
    const interaction = list[index];
    const box = section(`${t("event")} ${index + 1}`); box.dataset.index = index;
    box.append(field(t("trigger"), interaction.trigger?.type || "click", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.type = value; }), { options: Object.entries(words[state.locale]?.triggers || words.en.triggers).map(([value,label]) => ({value,label})) }));
    fieldRow(box,
      field(t("target"), interaction.trigger?.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.target = value; }), { placeholder: "self, #id, or selector" }),
      field(t("mode"), interaction.match || "all", (value) => updateNode(node.id, (target) => { target.interactions[index].match = value; }), { options: [{value:"all",label:"All conditions"},{value:"any",label:"Any condition"}] })
    );
    if (interaction.trigger?.type === "keydown") box.append(field(t("key"), interaction.trigger.key || "Escape", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.key = value; })));
    if (interaction.trigger?.type === "custom") box.append(field(t("eventName"), interaction.trigger.name || "app:ready", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.name = value; })));
    const cond = Array.isArray(interaction.conditions) ? interaction.conditions : [];
    for (let c = 0; c < cond.length; c++) {
      const condition = cond[c];
      const conditionRow = document.createElement("div"); conditionRow.className = "inspector-section";
      conditionRow.append(field(t("condition"), condition.type || "state", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].type = value; }), { options: ["state","value","checked","attribute","text","media"].map((value)=>({value,label:value})) }));
      fieldRow(conditionRow,
        field(t("target"), condition.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].target = value; }), { placeholder: "self, #id, or selector" }),
        field(t("operator"), condition.operator || "equals", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].operator = value; }), { options: ["equals","notEquals","contains","greaterThan","lessThan","truthy","falsy"].map((value)=>({value,label:value})) })
      );
      if (condition.type === "attribute") conditionRow.append(field(t("attributeName"), condition.name || "aria-expanded", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].name = value; })));
      conditionRow.append(field(condition.type === "media" ? t("query") : t("value"), condition.type === "media" ? condition.query || "" : condition.value || "", (value) => updateNode(node.id, (target) => { const item=target.interactions[index].conditions[c];if(item.type==="media")item.query=value;else item.value=value; }), { placeholder: t("conditionValue") }));
      const remove = document.createElement("button"); remove.type="button";remove.className="btn btn-link btn-sm text-button danger";remove.textContent=t("remove");remove.addEventListener("click",()=>mutate(()=>node.interactions[index].conditions.splice(c,1)));conditionRow.append(remove);box.append(conditionRow);
    }
    const actions = Array.isArray(interaction.actions) ? interaction.actions : [];
    for (let a = 0; a < actions.length; a++) {
      const action = actions[a];
      fieldRow(box,
        field(t("action"), action.type || "toggleState", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].type = value; }), { options: actionTypes.map((value) => ({ value, label: words[state.locale]?.actions?.[value] || words.en.actions[value] || value })) }),
        field(t("target"), action.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].target = value; }), { placeholder: "self, #id, or selector" })
      );
      if (action.type === "setData") {
        fieldRow(box,
          field(t("dataPath"), action.key || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].key = value; })),
          field(t("value"), action.value || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].value = value; }), { placeholder: t("eventValueHint") })
        );
      } else if (["setText","setState","toggleState","navigate","dispatch","filter"].includes(action.type)) {
        const valueLabel = action.type === "filter" ? t("query") : t("value");
        box.append(field(valueLabel, action.value || action.state || action.url || "", (value) => updateNode(node.id, (target) => { const item=target.interactions[index].actions[a]; if(item.type.includes("State"))item.state=value;else if(item.type==="navigate")item.url=value;else item.value=value; }), { placeholder: action.type === "filter" ? t("eventValueHint") : "" }));
      }
      if (action.type === "filter" || action.type === "sort") {
        fieldRow(box,
          field(t("fieldName"), action.field || "text", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].field = value; })),
          field(t("operator"), action.type === "sort" ? action.direction || "asc" : action.operator || "contains", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a][action.type === "sort" ? "direction" : "operator"] = value; }), { options: action.type === "filter" ? ["contains","equals"].map((value)=>({value,label:value})) : [{value:"asc",label:"A → Z"},{value:"desc",label:"Z → A"}] })
        );
      }
      if (action.type === "setStyle") box.append(field(t("styleJson"), JSON.stringify(action.values || {}, null, 2), (value) => { try { const parsed=JSON.parse(value);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].values=parsed;}); } catch {} }, { multiline: true }));
      if (action.type === "setAttribute") fieldRow(box,
        field(t("attributeName"), action.name || "aria-expanded", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].name = value; })),
        field(t("value"), action.value || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].value = value; }))
      );
      if (action.type === "module") fieldRow(box,
        field(t("name"), action.name || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].name = value; })),
        field(t("styleJson"), JSON.stringify(action.detail || {}, null, 2), (value) => { try { const parsed=JSON.parse(value);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].detail=parsed;}); } catch {} }, { multiline: true })
      );
      if (action.type === "delay") box.append(field(t("duration"), action.duration || 250, (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].duration = Math.max(0,Number(value)||0); }), { type: "number", min: 0, max: 30000 }));
      if (action.type === "group") {
        box.append(field(t("mode"), action.mode || "serial", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].mode = value; }), { options: [{value:"serial",label:"Serial"},{value:"parallel",label:"Parallel"}] }));
        box.append(field(t("thenActions"), JSON.stringify(action.actions || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].actions=parsed;}); } catch {} }, { multiline: true }));
      }
      if (action.type === "branch") {
        box.append(field(t("condition"), JSON.stringify(action.conditions || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].conditions=parsed;}); } catch {} }, { multiline: true }));
        fieldRow(box,
          field(t("thenActions"), JSON.stringify(action.then || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].then=parsed;}); } catch {} }, { multiline: true }),
          field(t("value"), JSON.stringify(action.else || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].else=parsed;}); } catch {} }, { multiline: true })
        );
      }
      if (action.then && !["branch","group"].includes(action.type)) box.append(field(t("thenActions"), JSON.stringify(action.then, null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].then=parsed;}); } catch {} }, { multiline: true }));
      const remove = document.createElement("button"); remove.type="button";remove.className="btn btn-link btn-sm text-button danger";remove.textContent=t("remove");remove.addEventListener("click",()=>mutate(()=>node.interactions[index].actions.splice(a,1)));box.append(remove);
    }
    const addAction = document.createElement("button"); addAction.type="button"; addAction.className="btn btn-outline-secondary"; setIconLabel(addAction,"plus",t("addAction")); addAction.addEventListener("click",()=>mutate(()=>node.interactions[index].actions.push({type:"show",target:"self"}))); box.append(addAction);
    const addCondition = document.createElement("button"); addCondition.type="button"; addCondition.className="btn btn-link btn-sm text-button"; setIconLabel(addCondition,"plus",t("addCondition")); addCondition.addEventListener("click",()=>mutate(()=>node.interactions[index].conditions.push({type:"state",target:"self",operator:"equals",value:"open"}))); box.append(addCondition);
    const removeEvent = document.createElement("button"); removeEvent.type="button"; removeEvent.className="btn btn-link btn-sm text-button danger"; removeEvent.textContent=t("removeEvent"); removeEvent.addEventListener("click",()=>mutate(()=>node.interactions.splice(index,1))); box.append(removeEvent);
    parent.append(box);
  }
  const add = document.createElement("button"); add.type="button";add.className="btn btn-primary w-100";setIconLabel(add,"plus",t("addEvent"));add.addEventListener("click",()=>mutate(()=>{node.interactions ||= [];node.interactions.push({id:makeId(),trigger:{type:"click",target:"self"},conditions:[],actions:[]});}));parent.append(add);
}
function ensureAnimation(node) {
  node.animation ||= { id: makeId(), trigger: { type: "manual" }, playback: { speed: 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" }, timeline: { duration: 700, labels: { start: 0, end: 700 }, tracks: [{ id: makeId(), target: "self", property: "opacity", easing: "ease-out", keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }] } };
  node.animation.timeline ||= { duration: node.animation.duration || 700, tracks: node.animation.tracks || [] };
  node.animation.timeline.tracks ||= [];
  node.animation.playback ||= { speed: 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" };
  return node.animation;
}
function renderEasingControls(parent, node) {
  const current = String(node.animation.playback.easing || "ease-out");
  const mode = current.startsWith("cubic-bezier(") ? "cubic-bezier" : current.startsWith("spring(") ? "spring" : current;
  const curve = document.createElement("div"); curve.className = "easing-curve-editor"; curve.hidden = mode !== "cubic-bezier";
  const spring = section(t("springSettings")); spring.hidden = mode !== "spring";
  const select = field(t("easing"), mode, (value) => {
    const next = value === "cubic-bezier" ? "cubic-bezier(0.25, 0.1, 0.25, 1)" : value === "spring" ? "spring(1, 170, 26, 0)" : value;
    updateNode(node.id, (target) => { ensureAnimation(target).playback.easing = next; });
    curve.hidden = value !== "cubic-bezier"; spring.hidden = value !== "spring";
  }, { options: ["linear","ease","ease-in","ease-out","ease-in-out","steps(5, end)","cubic-bezier","spring"].map((value) => ({ value, label: value === "cubic-bezier" ? t("cubicBezier") : value === "spring" ? t("spring") : value })) });
  parent.append(select);

  const match = current.match(/^cubic-bezier\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/);
  const values = match ? match.slice(1).map(Number) : [0.25, 0.1, 0.25, 1];
  const canvas = document.createElement("canvas"); canvas.className = "easing-curve-preview"; canvas.width = 240; canvas.height = 150; canvas.setAttribute("role","img"); canvas.setAttribute("aria-label",t("curvePreview"));
  const context = canvas.getContext("2d");
  const inputs = document.createElement("div"); inputs.className="easing-control-grid";
  const updateCurve = () => {
    const [x1Value,y1Value,x2Value,y2Value]=values;
    const x1=Math.min(canvas.width,Math.max(0,x1Value*canvas.width)), y1=Math.min(canvas.height,Math.max(0,(1-y1Value)*canvas.height));
    const x2=Math.min(canvas.width,Math.max(0,x2Value*canvas.width)), y2=Math.min(canvas.height,Math.max(0,(1-y2Value)*canvas.height));
    if(context){
      const brand=getComputedStyle(document.documentElement).getPropertyValue("--studio-brand").trim()||"#28583f";
      const line=getComputedStyle(document.documentElement).getPropertyValue("--studio-line").trim()||"#dce3dd";
      context.clearRect(0,0,canvas.width,canvas.height);context.lineWidth=1;context.strokeStyle=line;
      context.beginPath();context.moveTo(0,canvas.height);context.lineTo(canvas.width,0);context.stroke();
      context.strokeStyle=brand;context.lineWidth=3;context.beginPath();context.moveTo(0,canvas.height);context.bezierCurveTo(x1,y1,x2,y2,canvas.width,0);context.stroke();
      for(const [x,y] of [[x1,y1],[x2,y2]]){context.beginPath();context.arc(x,y,6,0,Math.PI*2);context.fillStyle="#fff";context.fill();context.strokeStyle=brand;context.lineWidth=2;context.stroke();}
    }
    inputs.querySelectorAll("input").forEach((input,index)=>{if(document.activeElement!==input)input.value=String(values[index]);});
  };
  const saveCurve = () => updateNode(node.id,(target)=>{ensureAnimation(target).playback.easing="cubic-bezier("+values.join(", ")+")";});
  [["x1",0,1],["y1",-2,2],["x2",0,1],["y2",-2,2]].forEach(([key,min,max],index)=>inputs.append(field(t(key),values[index],(value)=>{values[index]=Math.min(max,Math.max(min,Number(value)||0));saveCurve();updateCurve();},{type:"number",min,max,step:0.01})));
  curve.append(canvas,inputs); parent.append(curve); updateCurve();
  let dragging = -1;
  const move = (event) => {
    if (dragging < 0) return;
    const rect=canvas.getBoundingClientRect();
    values[dragging*2]=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
    values[dragging*2+1]=Math.min(2,Math.max(-2,1-(event.clientY-rect.top)/rect.height));
    saveCurve();updateCurve();
  };
  canvas.addEventListener("pointerdown",(event)=>{const rect=canvas.getBoundingClientRect(),scaleX=canvas.width/rect.width,scaleY=canvas.height/rect.height;const x=(event.clientX-rect.left)*scaleX,y=(event.clientY-rect.top)*scaleY;const points=[[values[0]*canvas.width,(1-values[1])*canvas.height],[values[2]*canvas.width,(1-values[3])*canvas.height]];const distances=points.map(([px,py])=>Math.hypot(px-x,py-y));const nearest=distances.indexOf(Math.min(...distances));if(distances[nearest]>24)return;dragging=nearest;canvas.setPointerCapture(event.pointerId);move(event);});
  canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",()=>{dragging=-1;});canvas.addEventListener("pointercancel",()=>{dragging=-1;});

  const springMatch=current.match(/^spring\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/);
  const springValues=springMatch?springMatch.slice(1).map(Number):[1,170,26,0];
  [["mass",0.05,20,0.01],["stiffness",1,2000,1],["damping",0,300,0.1],["velocity",-100,100,0.1]].forEach(([key,min,max,step],index)=>spring.append(field(t(key),springValues[index],(value)=>{springValues[index]=Math.min(max,Math.max(min,Number(value)||0));updateNode(node.id,(target)=>{ensureAnimation(target).playback.easing="spring("+springValues.join(", ")+")";});},{type:"number",min,max,step})));
  parent.append(spring);
}
function editNestedTimeline(nodeId, path, update) {
  updateNode(nodeId, (target) => {
    let timeline = target.animation.timeline;
    for (const index of path) timeline = timeline?.children?.[index];
    if (timeline) update(timeline);
  });
}
function timelineForPath(timeline, path) {
  let current = timeline;
  for (const index of path) current = current?.children?.[index];
  return current;
}
function defaultNestedTrack(depth, duration) {
  const presets = [
    { property:"transform", from:"translateY(18px)", to:"translateY(0)" },
    { property:"filter", from:"blur(8px)", to:"blur(0px)" },
    { property:"opacity", from:0, to:1 }
  ];
  const preset = presets[Math.min(depth, presets.length - 1)];
  return { id:makeId(), target:"self", property:preset.property, duration, keyframes:[{offset:0,value:preset.from},{offset:1,value:preset.to}] };
}
function collectTimelineTracks(timeline, offset = 0, label = "", result = []) {
  const base = Number(timeline?.offset ?? offset) || 0;
  for (const track of timeline?.tracks || []) result.push({ track, start: base + (Number(track.start) || 0), duration: Number(track.duration) || Number(timeline.duration) || 1, label });
  for (const [index, child] of (timeline?.children || []).entries()) collectTimelineTracks(child, base + (Number(child.offset) || 0), label ? label + " / " + (child.name || (index + 1)) : (child.name || (index + 1)), result);
  return result;
}
function renderNestedTimelines(parent, node, path = [], depth = 0) {
  const timeline = timelineForPath(node.animation.timeline, path);
  if (!timeline) return;
  for (const [index, child] of (timeline.children || []).entries()) {
    const childPath = [...path, index];
    const box = section((child.name || t("nestedTimelines")) + " " + (index + 1));
    fieldRow(box,
      field(t("name"), child.name || "", (value) => editNestedTimeline(node.id, childPath, (target) => { target.name = value; })),
      field(t("offset"), child.offset || 0, (value) => editNestedTimeline(node.id, childPath, (target) => { target.offset = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 })
    );
    box.append(field(t("duration"), child.duration || timeline.duration || 700, (value) => editNestedTimeline(node.id, childPath, (target) => { target.duration = Math.max(1, Number(value) || 1); }), { type:"number", min:1, max:60000 }));
    for (const [trackIndex, track] of (child.tracks || []).entries()) {
      const trackBox = section(t("track") + " " + (trackIndex + 1));
      fieldRow(trackBox,
        field(t("property"), track.property || "opacity", (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].property = value; })),
        field(t("target"), track.target || "self", (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].target = value; }), { placeholder:"self, #id, or selector" })
      );
      fieldRow(trackBox,
        field(t("start"), track.start || 0, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].start = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 }),
        field(t("duration"), track.duration || child.duration || timeline.duration || 700, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].duration = Math.max(1, Number(value) || 1); }), { type:"number", min:1, max:60000 })
      );
      for (const [frameIndex, frame] of (track.keyframes || []).entries()) {
        fieldRow(trackBox,
          field(t("keyframePosition"), Math.round(Number(frame.offset ?? frame.at ?? 0) * 100), (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].keyframes[frameIndex].offset = Math.min(100, Math.max(0, Number(value) || 0)) / 100; }), { type:"number", min:0, max:100 }),
          field(t("value"), frame.value, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].keyframes[frameIndex].value = value; }))
        );
      }
      const conflict = document.createElement("div"); conflict.className="form-grid";
      conflict.append(field(t("conflict"),track.conflict||"replace",(value)=>editNestedTimeline(node.id,childPath,(target)=>{target.tracks[trackIndex].conflict=value;}),{options:[["replace",t("replace")],["add",t("composite")],["pause",t("pauseOther")],["ignore",t("ignoreNew")]].map(([value,label])=>({value,label}))}));
      trackBox.append(conflict);
      const removeTrack = document.createElement("button"); removeTrack.type="button"; removeTrack.className="btn btn-link btn-sm text-button danger"; removeTrack.textContent=t("removeTrack");
      removeTrack.addEventListener("click",()=>mutate(()=>timelineForPath(node.animation.timeline,childPath).tracks.splice(trackIndex,1))); trackBox.append(removeTrack); box.append(trackBox);
    }
    const addTrack = document.createElement("button"); addTrack.type="button"; addTrack.className="btn btn-outline-secondary"; setIconLabel(addTrack,"plus",t("addTrack"));
    addTrack.addEventListener("click",()=>mutate(()=>{const target=timelineForPath(node.animation.timeline,childPath);target.tracks ||= [];target.tracks.push(defaultNestedTrack(depth,Number(child.duration)||Number(timeline.duration)||700));})); box.append(addTrack);
    if (depth < 3) renderNestedTimelines(box, node, childPath, depth + 1);
    const remove = document.createElement("button"); remove.type="button"; remove.className="btn btn-link btn-sm text-button danger"; remove.textContent=t("remove");
    remove.addEventListener("click",()=>mutate(()=>timelineForPath(node.animation.timeline,path).children.splice(index,1))); box.append(remove); parent.append(box);
  }
  if (depth >= 4) return;
  const add = document.createElement("button"); add.type="button"; add.className="btn btn-outline-secondary w-100"; setIconLabel(add,"plus",t("addNestedTimeline"));
  add.addEventListener("click",()=>mutate(()=>{
    const target=timelineForPath(node.animation.timeline,path),duration=Math.max(1,Number(target.duration)||Number(node.animation.timeline.duration)||700),childDuration=Math.max(1,Math.round(duration/2));
    target.children ||= [];target.children.push({id:makeId(),name:t("nestedTimelines")+" "+(target.children.length+1),offset:0,duration:childDuration,tracks:[defaultNestedTrack(depth,childDuration)],children:[]});
  })); parent.append(add);
}
function makeMotionPreset(node, preset, duration = 700, trigger = "enterView") {
  const motion = {
    fade: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "translateY(20px)", to: "translateY(0)" }],
    scale: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "scale(0.94)", to: "scale(1)" }],
    slide: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "translateX(24px)", to: "translateX(0)" }]
  }[preset] || [];
  return {
    id: node.animation?.id || makeId(),
    trigger: { type: trigger },
    playback: { speed: node.animation?.playback?.speed || 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" },
    timeline: {
      duration,
      labels: { start: 0, end: duration },
      tracks: motion.map(({ property, from, to }) => ({ id: makeId(), target: "self", property, easing: "ease-out", keyframes: [{ offset: 0, value: from }, { offset: 1, value: to }] }))
    }
  };
}
function renderMotionPresets(parent, node) {
  const gallery = document.createElement("div"); gallery.className = "motion-preset-grid";
  for (const [preset, label] of [["fade", t("presetFade")], ["scale", t("presetScale")], ["slide", t("presetSlide")]]) {
    const button = document.createElement("button"); button.type = "button"; button.className = "motion-preset"; button.dataset.preset = preset;
    const demo = document.createElement("span"); demo.className = "motion-demo"; demo.dataset.preset = preset; demo.setAttribute("aria-hidden", "true");
    const dot = document.createElement("i"); demo.append(dot);
    const title = document.createElement("strong"); title.textContent = label;
    button.append(demo, title);
    button.addEventListener("click", () => mutate(() => { node.animation = makeMotionPreset(node, preset, Number(node.animation?.timeline?.duration) || 700, node.animation?.trigger?.type || "enterView"); }));
    gallery.append(button);
  }
  parent.append(gallery);
}
function renderAnimationPanel(parent, node) {
  const intro = document.createElement("p"); intro.className = "empty-note"; intro.textContent = t("motionPresetsHint"); parent.append(intro);
  renderMotionPresets(parent, node);
  if (!node.animation) return;

  const quick = section(t("motion"));
  const trigger = field(t("motionTrigger"), node.animation.trigger?.type || "enterView", (value) => updateNode(node.id, (target) => {
    const animation = ensureAnimation(target); animation.trigger ||= {}; animation.trigger.type = value;
    if (value === "scroll") animation.driver = { type: "scroll", start: "top bottom", end: "bottom top", scrub: true }; else delete animation.driver;
  }), { options: ["enterView", "load", "click", "hover", "manual", "scroll"].map((value) => ({ value, label: words[state.locale]?.triggers?.[value] || value })) });
  quick.append(trigger);
  const durationLabel = document.createElement("label"); durationLabel.className = "motion-duration";
  const durationText = document.createElement("span"); durationText.textContent = t("motionDuration");
  const durationInput = document.createElement("input"); durationInput.type = "range"; durationInput.min = "150"; durationInput.max = "2000"; durationInput.step = "50"; durationInput.value = String(Math.max(150, Math.min(2000, Number(node.animation.timeline?.duration) || 700)));
  const durationValue = document.createElement("output"); durationValue.textContent = `${durationInput.value} ms`;
  durationInput.addEventListener("input", () => { durationValue.textContent = `${durationInput.value} ms`; updateNode(node.id, (target) => { ensureAnimation(target).timeline.duration = Number(durationInput.value); }); });
  durationLabel.append(durationText, durationInput, durationValue); quick.append(durationLabel);
  const preview = document.createElement("button"); preview.type = "button"; preview.className = "btn btn-primary"; preview.textContent = t("previewMotion");
  preview.addEventListener("click", () => $("#previewFrame").contentWindow?.postMessage({ type: "edgepress:play", id: node.id }, location.origin)); quick.append(preview);
  parent.append(quick);

  const advancedToggle = document.createElement("button"); advancedToggle.type = "button"; advancedToggle.className = "btn btn-outline-secondary w-100"; advancedToggle.textContent = t("advancedTimeline");
  advancedToggle.addEventListener("click", () => {
    state.motionAdvanced = !state.motionAdvanced;
    if (state.motionAdvanced) {
      $("#timelineSettings").dataset.node = "";
      renderTimeline(); scheduleFrameSeek($("#timelineScrubber").value);
    } else {
      $("#timelineSettings").replaceChildren(); $("#timelineSettings").hidden = true;
      $("#timelineDock").hidden = true; $(".canvas-area").classList.remove("has-timeline");
    }
  });
  parent.append(advancedToggle);
}
function renderAnimationAdvanced(parent, node) {
  const animation = node.animation;
  const timeline = animation.timeline;
  const settings = section(t("animationSettings"));
  settings.append(field(t("trigger"), animation.trigger?.type || "manual", (value) => updateNode(node.id, (target) => { const a=ensureAnimation(target);a.trigger ||= {};a.trigger.type=value;if(value==="scroll")a.driver={type:"scroll",start:"top bottom",end:"bottom top",scrub:true};else delete a.driver; }), { options: ["manual","load","click","hover","enterView","scroll"].map((value)=>({value,label:words[state.locale]?.triggers?.[value]||value})) }));
  fieldRow(settings,
    field(t("duration"), timeline.duration || 700, (value) => updateNode(node.id, (target) => { ensureAnimation(target).timeline.duration = Number(value)||1; }), { type:"number", min:1, max:60000 }),
    field(t("speed"), animation.playback.speed || 1, (value) => updateNode(node.id, (target) => { ensureAnimation(target).playback.speed = Number(value)||1; }), { type:"number", min:.05, max:20, step:.05 })
  );
  renderEasingControls(settings, node);
  if (animation.driver?.type === "scroll") settings.append(field(t("scrub"), animation.driver.scrub === true ? "true" : animation.driver.scrub, (value) => updateNode(node.id,(target)=>{ensureAnimation(target).driver.scrub=value==="true"?true:Number(value)||1;}), { options:[{value:"true",label:t("direct")},{value:"0.6",label:t("smooth")}] }));
  parent.append(settings);

  const tracks = section(t("tracks"));
  for (let index=0; index<timeline.tracks.length; index++) {
    const track=timeline.tracks[index];
    const row=section(`${t("track")} ${index+1}`);
    fieldRow(row,
      field(t("property"),track.property||"opacity",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].property=value;})),
      field(t("target"),track.target||"self",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].target=value;}),{placeholder:"self, #id, or selector"})
    );
    fieldRow(row,
      field(t("start"),Math.max(0,Number(track.start)||0),(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].start=Math.max(0,Number(value)||0);}),{type:"number",min:0,max:60000}),
      field(t("duration"),track.duration||timeline.duration||700,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].duration=Math.max(1,Number(value)||1);}),{type:"number",min:1,max:60000})
    );
    row.append(field(t("conflict"),track.conflict||"replace",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].conflict=value;}),{options:[["replace",t("replace")],["add",t("composite")],["pause",t("pauseOther")],["ignore",t("ignoreNew")]].map(([value,label])=>({value,label}))}));
    for(let frameIndex=0;frameIndex<(track.keyframes||[]).length;frameIndex++){
      const frame=track.keyframes[frameIndex];
      fieldRow(row,
        field(t("keyframePosition"),Math.round(Number(frame.offset??frame.at??0)*100),(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].offset=Math.min(100,Math.max(0,Number(value)||0))/100;}),{type:"number",min:0,max:100}),
        field(t("value"),frame.value,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].value=value;}))
      );
      row.append(field(t("easing"),frame.easing||"",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].easing=value.trim();}),{placeholder:"ease-out, cubic-bezier(...), or spring(...)"}));
      const removeFrame=document.createElement("button");removeFrame.type="button";removeFrame.className="btn btn-link btn-sm text-button danger";removeFrame.textContent=t("removeKeyframe");removeFrame.addEventListener("click",()=>mutate(()=>track.keyframes.splice(frameIndex,1)));row.append(removeFrame);
    }
    const frameButton=document.createElement("button");frameButton.type="button";frameButton.className="btn btn-link btn-sm text-button";setIconLabel(frameButton,"plus",t("addKeyframe"));frameButton.addEventListener("click",()=>mutate(()=>{track.keyframes ||= [];track.keyframes.push({offset:.5,value:track.keyframes.at(-1)?.value??"0"});}));
    const removeTrack=document.createElement("button");removeTrack.type="button";removeTrack.className="btn btn-link btn-sm text-button danger";removeTrack.textContent=t("removeTrack");removeTrack.addEventListener("click",()=>mutate(()=>timeline.tracks.splice(index,1)));
    row.append(frameButton,removeTrack);tracks.append(row);
  }
  const addTrack=document.createElement("button");addTrack.type="button";addTrack.className="btn btn-outline-secondary w-100";setIconLabel(addTrack,"plus",t("addTrack"));addTrack.addEventListener("click",()=>mutate(()=>timeline.tracks.push({id:makeId(),target:"self",property:"transform",easing:"ease",keyframes:[{offset:0,value:"translateY(24px)"},{offset:1,value:"translateY(0)"}]})));
  tracks.append(addTrack);parent.append(tracks);
  const nestedTimelines = section(t("nestedTimelines")); renderNestedTimelines(nestedTimelines,node); parent.append(nestedTimelines);
  const playback=section(t("playback"));
  fieldRow(playback,
    field(t("repeat"),animation.playback.repeat??1,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).playback.repeat=value==="infinite"?"infinite":Number(value)||1;}),{options:[1,2,3,"infinite"].map((value)=>({value,label:String(value)}))}),
    field(t("direction"),animation.playback.direction||"normal",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).playback.direction=value;}),{options:["normal","reverse","alternate","alternate-reverse"].map((value)=>({value,label:value}))})
  ); parent.append(playback);
  timeline.labels ||= {};
  const labels = section(t("timelineLabels"));
  for (const [name, time] of Object.entries(timeline.labels)) {
    const row = document.createElement("div"); row.className = "form-grid";
    row.append(
      field(t("labelName"), name, (value) => {
        const next = value.trim();
        if (!next || (next !== name && Object.hasOwn(timeline.labels, next))) return;
        updateNode(node.id, (target) => { const items = ensureAnimation(target).timeline.labels; const current = items[name]; delete items[name]; items[next] = current; });
      }),
      field(t("milliseconds"), time, (value) => updateNode(node.id, (target) => { ensureAnimation(target).timeline.labels[name] = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 })
    );
    const remove = document.createElement("button"); remove.type="button"; remove.className="btn btn-link btn-sm text-button danger"; remove.textContent=t("remove");
    remove.addEventListener("click",()=>mutate(()=>delete node.animation.timeline.labels[name])); row.append(remove); labels.append(row);
  }
  const addLabel = document.createElement("button"); addLabel.type="button"; addLabel.className="btn btn-outline-secondary w-100"; setIconLabel(addLabel,"plus",t("addLabel"));
  addLabel.addEventListener("click",()=>mutate(()=>{const items=ensureAnimation(node).timeline.labels;let name="label",index=1;while(Object.hasOwn(items,name))name="label-"+(++index);items[name]=Math.round((Number(timeline.duration)||700)/2);}));
  labels.append(addLabel); parent.append(labels);
}
function renderTimeline() {
  const dock=$("#timelineDock");
  const node=findNode(state.activeId)?.node;
  const settings=$("#timelineSettings");
  if (!node?.animation || state.task !== "animation" || !state.motionAdvanced) { $("#trackList").replaceChildren(); $("#timelineLabels").replaceChildren(); settings.replaceChildren(); settings.hidden=true; delete settings.dataset.node; dock.hidden=true; $(".canvas-area").classList.remove("has-timeline"); return; }
  if (settings.dataset.node !== node.id) { settings.replaceChildren(); renderAnimationAdvanced(settings,node); settings.dataset.node=node.id; settings.hidden=false; }
  const timeline=node.animation.timeline||{};
  const tracks=collectTimelineTracks(timeline);
  const duration=Math.max(1,Number(timeline.duration)||700);
  const scrubber=$("#timelineScrubber");
  const progress=Math.min(1000,Math.max(0,Number(scrubber.value)||0))/10;
  $("#timelineDuration").textContent=duration+" ms";
  $("#timelineTime").textContent=Math.round(progress/100*duration)+" ms";
  const list=$("#trackList"); list.replaceChildren();
  const ruler=document.createElement("div");ruler.className="timeline-ruler";ruler.append(document.createElement("span"));
  for(const point of [0,25,50,75,100]){const mark=document.createElement("span");mark.textContent=Math.round(duration*point/100)+" ms";mark.style.insetInlineStart=point+"%";ruler.append(mark);}
  list.append(ruler);
  const labelList=$("#timelineLabels");labelList.replaceChildren();
  for(const [name,time] of Object.entries(timeline.labels||{})){const chip=document.createElement("span");chip.className="timeline-label-chip";const label=document.createElement("strong");label.textContent=name;const position=document.createElement("small");position.textContent=Math.round(Number(time)||0)+" ms";chip.append(label,position);labelList.append(chip);}
  for(const [trackIndex, entry] of tracks.entries()){
    const track=entry.track;
    const row=document.createElement("div");row.className="track-row";
    const title=document.createElement("span");title.className="track-title";if(entry.label){const label=document.createElement("small");label.textContent=entry.label;title.append(label);}const target=document.createElement("span");target.textContent=track.target||"self";const property=document.createElement("strong");property.textContent=track.property||"";title.append(target,property);
    const lane=document.createElement("div");lane.className="track-lane";lane.dataset.track=track.id;
    const playhead=document.createElement("span");playhead.className="timeline-playhead";playhead.style.insetInlineStart=progress+"%";lane.append(playhead);
    for(const [frameIndex, frame] of (track.keyframes||[]).entries()){
      const local=Number(frame.offset??frame.at??0);
      const marker=document.createElement("button");
      marker.type="button";marker.className="keyframe";marker.draggable=true;marker.dataset.track=track.id;marker.dataset.frameIndex=String(frameIndex);marker.dataset.offset=local;
      marker.style.insetInlineStart=Math.max(0,Math.min(100,(entry.start+local*entry.duration)/duration*100))+"%";
      marker.title=Math.round((entry.start+local*entry.duration)/duration*100)+"%: "+String(frame.value??"");
      marker.setAttribute("aria-label",`${t("track")} ${trackIndex+1}, ${track.property||""}, ${t("keyframePosition")} ${Math.round(local*100)}%, ${t("value")}: ${String(frame.value??"")}. ${t("keyframeKeyboardHelp")}`);
      marker.setAttribute("aria-keyshortcuts","ArrowLeft ArrowRight Home End");
      lane.append(marker);
    }
    row.append(title,lane);list.append(row);
  }
  dock.hidden=false;$(".canvas-area").classList.add("has-timeline");
}
function scheduleFrameSeek(value) {
  const frame=$("#previewFrame");
  frame.contentWindow?.postMessage({type:"edgepress:seek",id:state.activeId,progress:Number(value)/1000},location.origin);
  const duration=Number(findNode(state.activeId)?.node.animation?.timeline?.duration)||700;
  $("#timelineTime").textContent=Math.round(Number(value)/1000*duration)+" ms";
  for(const playhead of $$(".timeline-playhead"))playhead.style.insetInlineStart=Number(value)/10+"%";
}
function openPicker() { if (currentDocumentEditor()) { openDocumentBlockPicker(state.activeId); return; } state.blockPickerAnchor = null; state.blockPickerMode = "replace"; $("#elementPicker").hidden=false; $("#elementSearch").value=""; $("#elementSearch").focus(); renderElementOptions(); }
function openBlockPicker(id) { if (state.editBefore) finishDocumentInput(); state.blockPickerAnchor=id; state.blockPickerMode = "replace"; if (state.editMode === "write") { state.activeId = id; renderDocumentEditor(); } else selectionFromFrame(id); $("#elementPicker").hidden=false; $("#elementSearch").value=""; $("#elementSearch").focus(); renderElementOptions(); }
function openDocumentBlockPicker(id) {
  if (state.editBefore) finishDocumentInput();
  const last = documentEntries().filter((entry) => entry.node).at(-1)?.node;
  const anchorId = id || state.activeId || last?.id || null;
  const anchor = anchorId ? findNode(anchorId) : null;
  const metadata = state.notionTypes.find((item) => item.type === (anchor?.notion ? notionType(anchor.node) : ""));
  state.blockPickerAnchor = anchorId;
  state.blockPickerMode = anchor?.notion && metadata?.hasChildren ? "child" : "after";
  if (anchorId) { state.activeId = anchorId; renderDocumentEditor(); }
  $("#elementPicker").hidden = false; $("#elementSearch").value = ""; renderElementOptions(); $("#elementSearch").focus();
}
function notionAllowedChildType(parentType, childType) {
  if (!parentType) return !["column", "table_row"].includes(childType);
  if (parentType === "column_list") return childType === "column";
  if (parentType === "table") return childType === "table_row";
  return state.notionTypes.some((item) => item.type === parentType && item.hasChildren)
    && !["column", "table_row"].includes(childType);
}
function renderElementOptions(filter="") {
  const box=$("#elementOptions");box.replaceChildren();
  if (state.current) {
    const contentGroup=document.createElement("div");contentGroup.className="element-option-group";
    const heading=document.createElement("h3");heading.textContent=t("contentBlocks");contentGroup.append(heading);
    const markdownTypes=[["paragraph","paragraph"],["heading_1","heading1"],["heading_2","heading2"],["heading_3","heading3"],["heading_4","heading4"],["bulleted_list_item","bulletedList"],["numbered_list_item","numberedList"],["to_do","toDo"],["quote","quote"],["code","code"],["divider","divider"]];
    const mapped=new Set(markdownTypes.map(([type])=>type));
    const anchor=state.blockPickerAnchor?findNode(state.blockPickerAnchor):null;
    const anchorType=anchor?.notion?notionType(anchor.node):"";
    const parentType=anchor?.notion?notionType(anchor.owner):"";
    const notionContext=Boolean(anchor?.notion);
    const containerType=state.blockPickerMode==="child"?anchorType:parentType;
    for(const [type,kind] of markdownTypes){
      const label=words[state.locale]?.blockTypes?.[kind]||notionLabel(type);
      if(notionContext&&(!state.notionTypes.some((item)=>item.type===type&&item.editorCreatable)||!notionAllowedChildType(containerType,type)))continue;
      if(!`${label} ${type}`.toLowerCase().includes(filter.toLowerCase()))continue;
      const icons={paragraph:"align-left",heading_1:"heading",heading_2:"heading",heading_3:"heading",heading_4:"heading",bulleted_list_item:"list",numbered_list_item:"list",to_do:"circle-check",quote:"quote",code:"code",divider:"columns"};
      appendNotionBlockOption(contentGroup,{type,icon:icons[type],editorCreatable:true},label,notionContext?"":kind);
    }
    for(const item of state.notionTypes.filter((entry)=>entry.editorCreatable&&!mapped.has(entry.type)&&`${notionLabel(entry.type)} ${entry.type}`.toLowerCase().includes(filter.toLowerCase()))){
      if (notionContext && !notionAllowedChildType(containerType, item.type)) continue;
      if (item.type === "column" && !(anchor?.notion && (anchorType === "column_list" || parentType === "column_list"))) continue;
      if (item.type === "table_row" && !(anchor?.notion && (anchorType === "table" || parentType === "table"))) continue;
      appendNotionBlockOption(contentGroup,item);
    }
    if(contentGroup.children.length>1)box.append(contentGroup);
  }
  const visualGroup=document.createElement("div");visualGroup.className="element-option-group";
  const visualHeading=document.createElement("h3");visualHeading.textContent=t("visualElements");visualGroup.append(visualHeading);
  for(const type of elementTypes.filter((item)=>`${words[state.locale]?.elements?.[item]||item} ${item} ${words[state.locale]?.descriptions?.[item]||""}`.toLowerCase().includes(filter.toLowerCase()))) appendElementOption(visualGroup,type);
  for(const extension of state.extensions.filter((item)=>`${localized(item.label,item.type)} ${item.type} ${localized(item.description)}`.toLowerCase().includes(filter.toLowerCase())))appendElementOption(visualGroup,extension.type,extension);
  if(visualGroup.children.length>1)box.append(visualGroup);
}
function appendNotionBlockOption(box,item,label=null,markdownKind="") {
  const type=item.type;
  const button=document.createElement("button");button.type="button";button.className="element-option";button.dataset.contentType=type;if(markdownKind)button.dataset.markdownKind=markdownKind;
  const icons={paragraph:"align-left",heading_1:"heading",heading_2:"heading",heading_3:"heading",heading_4:"heading",bulleted_list_item:"list",numbered_list_item:"list",to_do:"circle-check",quote:"quote",code:"code",table:"table",table_row:"table",column_list:"columns",column:"columns",image:"photo",video:"video",audio:"volume",file:"upload",pdf:"file-text",divider:"columns",link_to_page:"link",embed:"link",bookmark:"link",tab:"layout-navbar",equation:"code",callout:"quote",synced_block:"copy",template:"box",breadcrumb:"layout-navbar",table_of_contents:"list"};
  const icon=document.createElement("span");icon.className="tree-type";icon.append(iconNode(icons[type]||"box"));
  const title=document.createElement("strong");title.textContent=label||notionLabel(type);
  button.append(icon,title);box.append(button);
}
function appendElementOption(box,type,extension=null) {
    const button=document.createElement("button");button.type="button";button.className="element-option";button.dataset.type=type;
    const icons={container:"box",section:"layout-grid",heading:"heading",text:"align-left",link:"link",button:"pointer",image:"photo",icon:"photo",video:"video",audio:"volume",list:"list",item:"list",divider:"columns",spacer:"box",input:"forms",textarea:"forms",select:"forms",option:"circle-check",custom:"code"};
    const icon=document.createElement("span");icon.className="tree-type";icon.append(iconNode(ICON_NAMES.has(extension?.icon)?extension.icon:icons[type]||"box"));
    const title=document.createElement("strong");title.textContent=localized(extension?.label,words[state.locale]?.elements?.[type]||type);
    const description=document.createElement("span");description.textContent=localized(extension?.description,words[state.locale]?.descriptions?.[type]||"");
    button.append(icon,title,description);box.append(button);
}
function createNode(type) {
  const defaults={heading:{text:t("newHeading"),level:2},text:{text:t("newText")},link:{text:t("newLink"),href:"#"},button:{text:t("newButton")},image:{src:"",alt:""},icon:{name:"photo"},video:{src:""},audio:{src:""},item:{text:t("newItem")},option:{text:t("newOption")},input:{inputType:"text",accessibleName:t("formInputLabel")},textarea:{text:"",accessibleName:t("formTextareaLabel")},select:{accessibleName:t("formSelectLabel")}};
  const extension=state.extensions.find((item)=>item.type===type);
  const props={...clone(defaults[type]||{}),...clone(extension?.defaults||{})};
  if(["input","textarea","select"].includes(type)&&!String(props.accessibleName||props["aria-label"]||"").trim())props.accessibleName=t(type==="input"?"formInputLabel":type==="textarea"?"formTextareaLabel":"formSelectLabel");
  return {id:makeId(),type,props,children:[]};
}
function createNotionBlock(type) {
  const id=crypto.randomUUID?.()||makeId();
  const emptyText=()=>[{type:"text",text:{content:"",link:null}}];
  const row=(width)=>({object:"block",type:"table_row",table_row:{cells:Array.from({length:width},()=>[])}});
  const column=()=>({object:"block",type:"column",column:{children:[]}});
  const paragraph=(value="")=>({object:"block",type:"paragraph",paragraph:{rich_text:[{type:"text",text:{content:value,link:null}}]}});
  const values={
    paragraph:{rich_text:emptyText()},heading_1:{rich_text:emptyText()},heading_2:{rich_text:emptyText()},heading_3:{rich_text:emptyText()},heading_4:{rich_text:emptyText()},
    bulleted_list_item:{rich_text:emptyText()},numbered_list_item:{rich_text:emptyText()},quote:{rich_text:emptyText()},to_do:{rich_text:emptyText(),checked:false},
    toggle:{rich_text:emptyText(),children:[]},template:{rich_text:emptyText(),children:[]},synced_block:{synced_from:null,children:[]},
    equation:{expression:""},code:{rich_text:emptyText(),language:"plain text"},callout:{rich_text:emptyText(),icon:{type:"emoji",emoji:"💡"}},
    divider:{},breadcrumb:{},table_of_contents:{},tab:{children:[paragraph(t("notionTab")+" 1"),paragraph(t("notionTab")+" 2")]},
    column_list:{children:[column(),column()]},column:{children:[]},link_to_page:{type:"page_id",page_id:""},
    table:{table_width:2,has_column_header:true,has_row_header:false,children:[row(2),row(2)]},table_row:{cells:[[],[]]},
    embed:{url:"",caption:[]},bookmark:{url:"",caption:[]},image:{type:"external",external:{url:""},caption:[]},video:{type:"external",external:{url:""},caption:[]},
    pdf:{type:"external",external:{url:""},caption:[]},file:{type:"external",external:{url:""},caption:[]},audio:{type:"external",external:{url:""},caption:[]}
  };
  if(!state.notionTypes.some((item)=>item.type===type&&item.editorCreatable))return null;
  return {object:"block",id,type,[type]:clone(values[type]||{})};
}
function appendNotionChild(parent, child) {
  const type = notionType(parent), data = notionData(parent);
  if (type === "tab") {
    data.tab ||= {};
    data.tab.children ||= [];
    data.tab.children.push(child);
  } else if (Array.isArray(parent.children)) parent.children.push(child);
  else if (Array.isArray(data.children)) data.children.push(child);
  else data.children = [child];
}
function insertNotionBlock(type) {
  if (state.editBefore) finishDocumentInput();
  if(!state.notionTypes.find((item)=>item.type===type&&item.editorCreatable))return;
  const anchor=state.blockPickerAnchor?findNode(state.blockPickerAnchor):null;
  if (anchor?.notion && state.blockPickerMode === "child" && !notionAllowedChildType(notionType(anchor.node), type)) return;
  const before=snapshot();
  if(anchor?.markdown){
    const insertion=anchor.node.start;
    if (state.blockPickerMode === "replace") state.raw=replaceMarkdownNode(state.raw,anchor.node,"");
    if(!state.raw.includes("<!-- edgepress:notion -->")) {
      if (state.blockPickerMode === "replace") state.raw=state.raw.slice(0,insertion)+"\n\n<!-- edgepress:notion -->\n\n"+state.raw.slice(insertion);
      else state.raw=state.raw.replace(/\s*$/,"\n\n<!-- edgepress:notion -->\n");
    }
  } else if(!state.raw.includes("<!-- edgepress:notion -->")) state.raw=state.raw.replace(/\s*$/,"\n\n<!-- edgepress:notion -->\n");
  const blocks=ensureBlocks();blocks.notion||={version:1,format:"notion-blocks",blocks:[]};blocks.notion.blocks||=[];
  const node=createNotionBlock(type);if(!node)return;
  if(anchor?.notion && state.blockPickerMode === "child"){
    appendNotionChild(anchor.node, node);
  }else if(anchor?.notion && state.blockPickerMode === "after") anchor.parent.splice(anchor.index+1,0,node);
  else blocks.notion.blocks.push(node);
  state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=node.id;state.blockPickerAnchor=null;state.blockPickerMode="replace";
  commitHistory(before);dirty();renderDocumentEditor();renderInspector();renderTimeline();
  $("#elementPicker").hidden=true;
  if (state.editMode === "write") requestAnimationFrame(() => $$("#documentBlocks [contenteditable='true']").find((item) => item.closest(".document-block")?.dataset.id === node.id)?.focus());
  else { setPane("pagesPane");setTask("properties"); }
}
function insertElement(type, parentId = null) {
  const node=createNode(type);
  mutate(()=>{
    const explicit=parentId?findNode(parentId):null;
    const selected=findNode(state.activeId);
    const visualExplicit=explicit&&!explicit.markdown&&!explicit.notion?explicit.node:null;
    const visualSelected=selected&&!selected.markdown&&!selected.notion?selected:null;
    const parentCandidate=visualExplicit || (!parentId ? visualSelected?.node : null);
    if(parentCandidate&&["container","section","list","item"].includes(parentCandidate.type)){
      parentCandidate.children ||= [];parentCandidate.children.push(node);
    } else if(visualSelected&&!parentId){visualSelected.parent.splice(visualSelected.index+1,0,node);}
    else ensureBlocks().elements.push(node);
    state.activeId=node.id;
  });
  $("#elementPicker").hidden=true;
  if (!currentDocumentEditor()) { setPane("pagesPane"); setTask("properties"); }
  else { renderDocumentEditor();  }
}
function moveNotionByDrop(sourceId, targetId, placement = "before") {
  const source = findNode(sourceId), target = findNode(targetId);
  if (!source?.notion || !target?.notion || source.parent !== target.parent || sourceId === targetId) return;
  const before = snapshot();
  const [node] = source.parent.splice(source.index, 1);
  const fresh = findNode(targetId);
  if (!fresh?.notion || fresh.parent !== source.parent) { source.parent.splice(source.index, 0, node); return; }
  fresh.parent.splice(fresh.index + (placement === "after" ? 1 : 0), 0, node);
  state.activeId = node.id;
  commitHistory(before); dirty();  renderDocumentEditor(); renderInspector();
}
function moveDocumentElementByDrop(sourceId, targetId, placement = "before") {
  const source = findNode(sourceId), target = findNode(targetId);
  if (!source || !target || source.markdown || source.notion || target.markdown || target.notion || source.parent !== target.parent || sourceId === targetId) return;
  const before = snapshot();
  const [node] = source.parent.splice(source.index, 1);
  const fresh = findNode(targetId);
  if (!fresh || fresh.parent !== source.parent) { source.parent.splice(source.index, 0, node); return; }
  fresh.parent.splice(fresh.index + (placement === "after" ? 1 : 0), 0, node);
  state.activeId = node.id;
  commitHistory(before); dirty();  renderDocumentEditor(); renderInspector();
}
function moveElement(sourceId,targetId,asChild=false) {
  if(sourceId===targetId)return;
  const source=findNode(sourceId),target=findNode(targetId);if(!source||!target)return;
  if(source.notion||target.notion){
    if(!source.notion||!target.notion)return;
    if(asChild){let current=target.node;while(current){if(current.id===sourceId)return;current=findNode(current.id)?.owner;}}
    mutate(()=>{const [node]=source.parent.splice(source.index,1);const fresh=findNode(targetId);if(!fresh)return;if(asChild){const metadata=state.notionTypes.find((item)=>item.type===notionType(fresh.node));if(!metadata?.hasChildren){source.parent.splice(source.index,0,node);return;}const children=notionChildren(fresh.node),data=notionData(fresh.node);if(Array.isArray(fresh.node.children))fresh.node.children=children;else data.children=children;children.push(node);}else fresh.parent.splice(fresh.index,0,node);});
    return;
  }
  if(asChild){let current=target.node;while(current){if(current.id===sourceId)return;current=findNode(current.id)?.owner;} }
  mutate(()=>{
    const [node]=source.parent.splice(source.index,1);
    const fresh=findNode(targetId);
    if(!fresh)return;
    if(asChild){fresh.node.children ||= [];fresh.node.children.push(node);}else fresh.parent.splice(fresh.index,0,node);
  });
}
function moveIndex(id,direction){
  const found=findNode(id);if(!found)return;
  if(found.markdown){
    const siblings=state.markdownNodes.filter((node)=>node.segmentIndex===found.node.segmentIndex).sort((a,b)=>a.start-b.start);
    const target=siblings[siblings.indexOf(found.node)+(direction==="up"?-1:1)];if(!target)return;
    const before=snapshot();const moved=moveMarkdownNode(state.raw,found.node,target,direction==="up"?"before":"after");if(moved.raw===state.raw)return;
    state.raw=moved.raw;state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=state.markdownNodes.find((node)=>node.start===moved.start)?.id||null;
    commitHistory(before);dirty();renderDocumentEditor();renderInspector();if(!$("#markdownDock").hidden)$("#markdownEditor").value=state.raw;return;
  }
  const next=found.index+(direction==="up"?-1:1);if(next<0||next>=found.parent.length)return;mutate(()=>{const [node]=found.parent.splice(found.index,1);found.parent.splice(next,0,node);});
}
function moveMarkdownByDrop(sourceId,targetId,placement){
  const source=findNode(sourceId),target=findNode(targetId);if(!source?.markdown||!target?.markdown)return;
  const before=snapshot();const moved=moveMarkdownNode(state.raw,source.node,target.node,placement);if(moved.raw===state.raw)return;
  state.raw=moved.raw;state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=state.markdownNodes.find((node)=>node.start===moved.start)?.id||null;
  commitHistory(before);dirty();renderDocumentEditor();renderInspector();if(!$("#markdownDock").hidden)$("#markdownEditor").value=state.raw;
}
function duplicateTree(source) {
  const copy=clone(source), ids=new Map();
  const collect=(node)=>{const previous=node.id;node.id=makeId();ids.set(previous,node.id);for(const child of node.children||[])collect(child);};collect(copy);
  const rewrite=(value)=>{if(typeof value==="string"&&value.startsWith("#")&&ids.has(value.slice(1)))return `#${ids.get(value.slice(1))}`;if(Array.isArray(value))return value.map(rewrite);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewrite(item)]));return value;};
    const update=(node)=>{node.interactions=rewrite(node.interactions);node.animation=rewrite(node.animation);node.bindings=rewrite(node.bindings);for(const child of node.children||[])update(child);};update(copy);return copy;
}
function duplicateNotionTree(source) {
  const copy=clone(source);
  const visit=(node)=>{node.id=crypto.randomUUID?.()||makeId();const type=notionType(node),data=notionData(node);if(Array.isArray(node.children))node.children.forEach(visit);else if(Array.isArray(data.children))data.children.forEach(visit);};
  visit(copy);return copy;
}
function updateMarkdownSelection(id, source, refreshInspector = false) {
  const found = findNode(id);
  if (!found?.markdown) return;
  const before = snapshot();
  state.raw = replaceMarkdownNode(state.raw, found.node, source);
  state.markdownNodes = getMarkdownNodes(state.raw);
  state.activeId = state.markdownNodes.find((node) => node.id === id)?.id || null;
  commitHistory(before); dirty();  renderDocumentEditor();
  if (refreshInspector || !state.activeId) renderInspector();
  if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
}
function convertMarkdownBlock(id, kind) {
  const found=findNode(id);if(!found?.markdown)return;
  const source=found.node.source.trim();
  const lines=source.split("\n");
  const plainLine=(line)=>line.replace(/^#{1,6}\s+/,"").replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?/,"").replace(/^\s*\d+\.\s+/,"").replace(/^>\s?/,"");
  const contentLines=lines.map(plainLine);
  const inline=contentLines.join("\n").replace(/^```[^\n]*\n?/,"").replace(/\n?```\s*$/,"").trim();
  let replacement=inline;
  if(/^heading[1-6]$/.test(kind))replacement=`${"#".repeat(Number(kind.at(-1)))} ${inline}`;
  else if(kind==="bulletedList")replacement=(contentLines.length?contentLines:[""]).map((line)=>`- ${line}`).join("\n");
  else if(kind==="numberedList")replacement=(contentLines.length?contentLines:[""]).map((line,index)=>`${index+1}. ${line}`).join("\n");
  else if(kind==="toDo")replacement=(contentLines.length?contentLines:[""]).map((line)=>`- [ ] ${line}`).join("\n");
  else if(kind==="quote")replacement=contentLines.map((line)=>`> ${line}`).join("\n");
  else if(kind==="callout")replacement=`> [!NOTE]\n${contentLines.map((line)=>`> ${line}`).join("\n")}`;
  else if(kind==="code")replacement=`\`\`\`\n${inline}\n\`\`\``;
  else if(kind==="divider")replacement="---";
  const anchor=found.node.start;
  updateMarkdownSelection(id,replacement,true);
  const selected=state.markdownNodes.find((node)=>node.start===anchor||node.source===replacement);
  if(selected){state.activeId=selected.id;renderDocumentEditor();renderInspector();}
  state.blockPickerAnchor=null;$("#elementPicker").hidden=true;
}
function duplicateSelected() {
  const found=findNode(state.activeId);if(!found)return;
  if(found.markdown){
    const before=snapshot();state.raw=duplicateMarkdownNode(state.raw,found.node);state.markdownNodes=getMarkdownNodes(state.raw);
    state.activeId=state.markdownNodes.find((node)=>node.start>found.node.start&&node.source===found.node.source)?.id||found.node.id;
    commitHistory(before);dirty();renderDocumentEditor();renderInspector();return;
  }
  if(found.notion){mutate(()=>{const copy=duplicateNotionTree(found.node);found.parent.splice(found.index+1,0,copy);state.activeId=copy.id;});return;}
  mutate(()=>{const copy=duplicateTree(found.node);found.parent.splice(found.index+1,0,copy);state.activeId=copy.id;});
}
function deleteSelected() {
  const found=findNode(state.activeId);if(!found)return;
  if(found.markdown){const before=snapshot();state.raw=replaceMarkdownNode(state.raw,found.node,"");state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=null;commitHistory(before);dirty();renderDocumentEditor();renderInspector();if(!$("#markdownDock").hidden)$("#markdownEditor").value=state.raw;return;}
  mutate(()=>{found.parent.splice(found.index,1);state.activeId=null;});
}
async function pushDraft() {
  if(!state.current)return;
  const sequence=++state.previewSeq;setSaveState(t("rendering"),"dirty");
  try {
    const result=await request("/__edgepress/api/draft",{method:"PUT",body:JSON.stringify({file:state.current.file,raw:state.raw,blocks:state.blocks})});
    if(sequence!==state.previewSeq)return;
    $("#previewFrame").src=result.preview;setSaveState(t("unsaved"),"dirty");
  } catch(error) { setSaveState(error.message,"error"); }
}
async function save() {
  finishDocumentInput();
  if(!state.current)return;
  clearTimeout(state.draftTimer);setSaveState(t("saving"));
  try {
    const result=await request("/__edgepress/api/save",{method:"POST",body:JSON.stringify({file:state.current.file,raw:state.raw,blocks:state.blocks})});
    state.current=result;state.raw=result.raw;state.blocks=result.blocks;state.markdownNodes=getMarkdownNodes(state.raw);state.undo=[];state.redo=[];clean();renderDocumentList();renderDocumentEditor();renderInspector();
    await reloadPreview(result.url);
  } catch(error) { setSaveState(error.message,"error"); }
}
async function reloadPreview(route=state.current?.url||"/") {
  $("#previewFrame").src=previewUrl(route,Date.now());
}
async function loadDocument(file, force = false) {
  if(!force&&state.dirty&&!confirm(t("discardChanges")))return;
  const loadId = ++state.documentLoadId;
  try {
    const doc=await request(`/__edgepress/api/document?file=${encodeURIComponent(file)}`);
    if (loadId !== state.documentLoadId) return;
    state.current=doc;state.raw=doc.raw;state.blocks=doc.blocks;state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=null;state.multi.clear();state.undo=[];state.redo=[];state.task="properties";state.motionAdvanced=false;state.previewMode=false;for(const button of $$(".task-tabs [data-task]")){const active=button.dataset.task==="properties";button.classList.toggle("is-active",active);button.classList.toggle("active",active);}clean();
    $("#timelineSettings").replaceChildren();$("#timelineSettings").hidden=true;delete $("#timelineSettings").dataset.node;
    $("#canvasPageTitle").textContent=doc.title;$("#markdownEditor").value=doc.raw;$("#emptyState").hidden=true;$("#previewFrame").hidden=false;
    renderDocumentList($("#pageSearch").value);renderDocumentEditor();renderInspector();renderTimeline();setEditorMode("write");
    await reloadPreview(doc.url);
    if (loadId !== state.documentLoadId) return;
    $("#documentSelect").value=file;
  }catch(error){if (loadId === state.documentLoadId) setSaveState(error.message,"error");}
}
async function refreshDocuments(selectFile) {
  const refreshId = ++state.documentLoadId;
  const docs = await request("/__edgepress/api/documents");
  if (refreshId !== state.documentLoadId) return;
  state.docs=docs;renderDocumentList($("#pageSearch").value);
  const file=selectFile||state.current?.file||state.docs[0]?.file;
  if(file)await loadDocument(file,true);else{$("#emptyState").hidden=false;$("#previewFrame").hidden=true;setEditorMode("write");}
}
function markdownFrontmatterTitle(markdown) {
  const text = String(markdown || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const frontmatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const line = frontmatter?.[1].split("\n").find((entry) => /^title\s*:/.test(entry.trim()));
  if (!line) return "";
  const value = line.slice(line.indexOf(":") + 1).trim();
  if (value.startsWith('"')) { try { return String(JSON.parse(value)).trim(); } catch {} }
  if (value.startsWith("'")) return value.slice(1, value.endsWith("'") ? -1 : undefined).replace(/''/g, "'").trim();
  return value.trim();
}
function resetContentCreationForm() {
  $("#newPageForm")?.reset();
  const status = $("#pageCreationStatus");
  if (status) { status.textContent = ""; status.dataset.state = ""; }
}
async function importMarkdownFile(file) {
  const status = $("#markdownImportStatus");
  if (!file || !state.current) return;
  if (file.size > 5 * 1024 * 1024) {
    status.textContent = t("markdownImportLarge");
    status.dataset.state = "error";
    $("#markdownImport").value = "";
    return;
  }
  try {
    const imported = await file.text();
    const frontmatterTitle = markdownFrontmatterTitle(imported);
    const markdown = frontmatterTitle ? imported : setFrontmatterTitle(imported, state.current.title);
    const before = snapshot();
    state.raw = markdown;
    state.current = { ...state.current, title: frontmatterTitle || state.current.title, raw: markdown };
    state.markdownNodes = getMarkdownNodes(markdown);
    syncMarkdownEditor();
    commitHistory(before); dirty(); renderDocumentList($("#pageSearch").value); renderDocumentEditor(); renderInspector();
    status.textContent = file.name;
    status.dataset.state = "success";
  } catch {
    status.textContent = t("markdownImportReadError");
    status.dataset.state = "error";
  }
}
async function importNotionFile(file) {
  if (!file || !state.current) return;
  if (file.size > 10 * 1024 * 1024) { setSaveState(t("notionImportTooLarge"), "error"); return; }
  try {
    const parsed = JSON.parse(await file.text());
    const blocks = notionBlocksFromImport(parsed);
    const sourceRecord = parsed && typeof parsed === "object" ? clone(parsed) : null;
    const imported = normalizeNotionForEditor(parsed, blocks, sourceRecord);
    const before = snapshot();
    const target = ensureBlocks(); target.notion = imported;
    if (blocks.length && !state.raw.includes("<!-- edgepress:notion -->")) state.raw = `${state.raw.replace(/\s*$/, "")}\n\n<!-- edgepress:notion -->\n`;
    state.markdownNodes = getMarkdownNodes(state.raw); state.activeId = imported.blocks[0]?.id || null;
    commitHistory(before); dirty();  renderDocumentEditor(); renderInspector();
    setPane("pagesPane"); setSaveState(`${t("notionImported")}: ${file.name}`, "success");
  } catch (error) { setSaveState(`${t("notionImportFailed")}: ${error.message}`, "error"); }
  finally { $("#notionImportFile").value = ""; }
}
function normalizeNotionForEditor(source, blocks, sourceRecord) {
  const envelope = sourceRecord ? clone(sourceRecord) : {};
  delete envelope.results;
  delete envelope.records;
  const usedIds = new Set(allNodes().map((node) => String(node.id)));
  const normalizeTree = (items) => items.map((value) => {
    const block = value && typeof value === "object" && !Array.isArray(value)
      ? value
      : { object: "block", type: "unknown", edgepress_raw: value };
    let id = String(block.id || "");
    if (!id || usedIds.has(id)) id = makeId();
    block.id = id;
    usedIds.add(id);
    const type = notionType(block), data = block[type];
    if (Array.isArray(block.children)) block.children = normalizeTree(block.children);
    else if (Array.isArray(data?.children)) data.children = normalizeTree(data.children);
    return block;
  });
  const normalizedBlocks = normalizeTree(clone(blocks));
  const normalized = { ...envelope, version: Number.isInteger(envelope.version) ? envelope.version : 1, format: "notion-document", blocks: normalizedBlocks };
  if (sourceRecord) {
    normalized.sourceObject = sourceRecord;
    normalized.objectGraph = { format: "notion-object-graph", records: extractNotionRecords(sourceRecord) };
  }
  return normalized;
}
function extractNotionRecords(value) {
  return notionObjectRecords(value);
}
function synchronizeNotionSource(notion) {
  const output = clone(notion);
  const blocks = clone(output.blocks || []);
  const source = output.sourceObject;
  if (source && typeof source === "object") {
    output.sourceObject = synchronizeNotionSourceObject(source, blocks);
    const synchronized = output.sourceObject;
    output.objectGraph = {
      ...(output.objectGraph || {}),
      format: "notion-object-graph",
      records: clone(extractNotionRecords(synchronized)),
      raw: clone(synchronized),
      objectTypes: [...new Set(extractNotionRecords(synchronized).map((record) => String(record?.object || record?.type || "unknown")))]
    };
  }
  return output;
}
function exportNotionJson() {
  if (!state.current) return;
  const value = synchronizeNotionSource(state.blocks?.notion || { version: 1, format: "notion-blocks", blocks: [] });
  const blob = new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: "application/json" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${state.current.file.split("/").at(-1).replace(/\.md$/i, "")}.notion.json`;
  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function exportNotionMarkdown() {
  if (!state.current) return;
  const blocks = state.blocks?.notion?.blocks;
  if (!Array.isArray(blocks) || !blocks.length) { setSaveState(t("notionMarkdownEmpty"), "error"); return; }
  try {
    const result = await request("/__edgepress/api/notion/markdown", { method: "POST", body: JSON.stringify({ blocks }) });
    const blob = new Blob([result.markdown], { type: "text/markdown; charset=utf-8" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${state.current.file.split("/").at(-1).replace(/\.md$/i, "")}.notion.md`;
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); setSaveState(t("notionMarkdownExported"), "success");
  } catch (error) { setSaveState(error.message, "error"); }
}
async function createPage() {
  const title=$("#newPageTitle").value.trim();if(!title)return;
  const status = $("#pageCreationStatus");
  try {
    const doc=await request("/__edgepress/api/new",{method:"POST",body:JSON.stringify({title,kind:"page",language:state.project.language})});
    $("#newPageDialog").close();resetContentCreationForm();await refreshDocuments(doc.file);setEditorMode("write");
  } catch(error) {
    status.textContent=error.message;status.dataset.state="error";
    setSaveState(error.message,"error");
  }
}
async function deleteDocument(file) {
  const documentInfo = state.docs.find((item) => item.file === file);
  if (!documentInfo || !confirm(t("deletePageConfirm"))) return;
  if (state.current?.file === file && state.dirty && !confirm(t("discardChanges"))) return;
  try {
    await request("/__edgepress/api/delete", { method: "POST", body: JSON.stringify({ file }) });
    if (state.current?.file === file) { state.current = null; state.raw = ""; state.blocks = null; state.markdownNodes = []; state.activeId = null; state.dirty = false; }
    setSaveState(t("pageDeleted"));
    await refreshDocuments();
  } catch (error) { setSaveState(error.message, "error"); }
}
function renderCommands(filter="") {
  const box=$("#commandOptions");box.replaceChildren();box.className="command-list";
  const commands=[
    ["newPage","newPage","Ctrl+Alt+N",()=>openNewPage()],
    ["addElement","addElement","",()=>openPicker()],
    ["markdown","markdown","",()=>openMarkdown()],
    ["interactions","interactions","",()=>setTask("interactions")],
    ["motion","motion","",()=>setTask("animation")],
    ["save","save","Ctrl+S",()=>save()],
    ["preview","preview","",()=>reloadPreview()],
    ["build","build","",()=>runBuild()],
    ["siteLayout","siteLayout","",()=>openSiteLayout()],
    ["pages","pages","",()=>setPane("pagesPane")]
  ].filter((entry)=>`${t(entry[0])} ${t(entry[1])}`.toLowerCase().includes(filter.toLowerCase()));
  for(const [label,_,shortcut,run] of commands){const button=document.createElement("button");button.type="button";button.className="command-item";const name=document.createElement("span");name.textContent=t(label);const hint=document.createElement("small");hint.textContent=shortcut;button.append(name,hint);button.addEventListener("click",()=>{$("#commandPalette").hidden=true;run();});box.append(button);}
}
function openNewPage() {
  resetContentCreationForm();
  const dialog = $("#newPageDialog");
  if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  $("#newPageTitle").focus();
}
async function openPluginSettings() {
  const dialog = $("#pluginSettingsDialog");
  const status = $("#pluginSettingsStatus");
  status.textContent = ""; status.dataset.state = "";
  try {
    const settings = await request("/__edgepress/api/plugins");
    state.pluginSettings = settings;
    const registry=new Map((settings.plugins||[]).map((plugin)=>[plugin.name,plugin]));
    for(const group of $$("[data-plugin-setting]",$("#pluginSettingsDialog")))group.hidden=!registry.has(group.dataset.pluginSetting);
    const enabled=(name,fallback)=>registry.has(name)?registry.get(name).enabled===true:fallback;
    $("#pluginSearchEnabled").checked = enabled("search",settings.search.enabled);
    $("#pluginSearchLimit").value = settings.search.maxResults;
    $("#pluginRssEnabled").checked = enabled("rss",settings.rss.enabled);
    $("#pluginSitemapEnabled").checked = enabled("sitemap",settings.sitemap.enabled);
    $("#pluginConsentEnabled").checked = enabled("consent",settings.consent.enabled);
    $("#pluginConsentVersion").value = settings.consent.version;
    $("#pluginConsentExpiry").value = settings.consent.expiryDays;
    $("#pluginConsentBanner").checked = settings.consent.showBanner;
    $("#pluginTocEnabled").checked = enabled("toc",settings.toc.enabled);
    $("#pluginDataSaverEnabled").checked = enabled("dataSaver",settings.dataSaver.enabled);
    $("#pluginDataSaverMode").value = settings.dataSaver.mode;
    renderInspector();
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  } catch (error) {
    status.textContent = `${t("pluginsError")} ${error.message}`; status.dataset.state = "error";
  }
}
async function savePluginSettings() {
  const button = $("#savePluginSettings");
  const status = $("#pluginSettingsStatus");
  button.disabled = true; status.textContent = t("savingPlugins"); status.dataset.state = "";
  try {
    clearTimeout(state.draftTimer);
    if (state.dirty) await pushDraft();
    const available = new Set((state.pluginSettings?.plugins || []).map((plugin) => plugin.name));
    const allSettings = {
      search: { enabled: $("#pluginSearchEnabled").checked, maxResults: Number($("#pluginSearchLimit").value) || 8 },
      rss: { enabled: $("#pluginRssEnabled").checked },
      sitemap: { enabled: $("#pluginSitemapEnabled").checked },
      consent: { enabled: $("#pluginConsentEnabled").checked, version: Number($("#pluginConsentVersion").value) || 1, expiryDays: Number($("#pluginConsentExpiry").value) || 180, showBanner: $("#pluginConsentBanner").checked },
      toc: { enabled: $("#pluginTocEnabled").checked },
      dataSaver: { enabled: $("#pluginDataSaverEnabled").checked, mode: $("#pluginDataSaverMode").value }
    };
    const settings = Object.fromEntries(Object.entries(allSettings).filter(([name]) => available.has(name)));
    const result = await request("/__edgepress/api/plugins", { method: "PUT", body: JSON.stringify(settings) });
    state.pluginSettings = { ...result.settings, plugins: result.plugins };
    status.textContent = `${t("pluginsSaved")} (${result.durationMs} ms)`;
    if (state.current) {
      renderInspector();
      await reloadPreview(state.current.url);
    }
  } catch (error) {
    status.textContent = `${t("pluginsError")} ${error.message}`; status.dataset.state = "error";
  } finally { button.disabled = false; }
}
function renderSiteLayoutLinks(kind) {
  const root = $(kind === "navigation" ? "#siteNavigationList" : "#siteFooterLinks");
  root.replaceChildren();
  const locale = state.siteLayout?.locales?.[state.siteLayoutLocale];
  const links = locale?.[kind === "navigation" ? "header" : "footer"]?.[kind === "navigation" ? "navigation" : "links"] || [];
  for (let index = 0; index < links.length; index++) {
    const link = links[index];
    const row = document.createElement("div"); row.className = "site-layout-link-row";
    for (const [field, key, value] of [["label", "siteLinkText", link.label], ["url", "siteLinkUrl", link.url]]) {
      const input = document.createElement("input"); input.type = "text"; input.maxLength = field === "label" ? 120 : 2048;
      input.className = "form-control form-control-sm"; input.value = value || "";
      input.placeholder = t(key); input.setAttribute("aria-label", `${t(key)} ${index + 1}`);
      input.dataset.siteLayoutKind = kind; input.dataset.siteLayoutField = field; input.dataset.siteLayoutIndex = String(index);
      row.append(input);
    }
    const remove = document.createElement("button"); remove.type = "button";
    remove.className = "btn btn-icon btn-outline-secondary site-layout-remove"; remove.dataset.siteLayoutRemove = kind; remove.dataset.siteLayoutIndex = String(index);
    remove.title = t("siteRemoveLink"); remove.setAttribute("aria-label", `${t("siteRemoveLink")} ${index + 1}`); remove.append(iconNode("trash"));
    row.append(remove); root.append(row);
  }
}
function renderSiteLayout() {
  if (!state.siteLayout) return;
  const select = $("#siteLayoutLocale");
  const previous = state.siteLayoutLocale;
  select.replaceChildren();
  for (const language of state.siteLayout.languages || []) {
    const option = document.createElement("option"); option.value = language.tag; option.textContent = language.label;
    option.selected = language.tag === previous; select.append(option);
  }
  if (!state.siteLayout.locales[state.siteLayoutLocale]) state.siteLayoutLocale = state.siteLayout.languages[0]?.tag || "en";
  select.value = state.siteLayoutLocale;
  const locale = state.siteLayout.locales[state.siteLayoutLocale] || { header: {}, footer: {} };
  $("#siteBrandLabel").value = locale.header.brandLabel || "";
  $("#siteFooterText").value = locale.footer.text || "";
  for (const button of $$("[data-site-layout-tab]")) {
    const active = button.dataset.siteLayoutTab === state.siteLayoutTab;
    button.classList.toggle("is-active", active); button.setAttribute("aria-selected", String(active));
  }
  $("#siteHeaderRegion").hidden = state.siteLayoutTab !== "header";
  $("#siteFooterRegion").hidden = state.siteLayoutTab !== "footer";
  renderSiteLayoutLinks("navigation"); renderSiteLayoutLinks("footer");
}
async function openSiteLayout() {
  const status = $("#siteLayoutStatus");
  status.textContent = ""; status.dataset.state = "";
  try {
    state.siteLayout = await request("/__edgepress/api/site-layout");
    state.siteLayoutLocale = state.project.language || state.siteLayout.languages[0]?.tag || "en";
    state.siteLayoutTab = "header";
    renderSiteLayout();
    const dialog = $("#siteLayoutDialog");
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  } catch (error) {
    status.textContent = error.message; status.dataset.state = "error";
    const dialog = $("#siteLayoutDialog"); if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  }
}
async function saveSiteLayout() {
  const button = $("#saveSiteLayout");
  const status = $("#siteLayoutStatus");
  button.disabled = true; status.textContent = t("saving"); status.dataset.state = "";
  try {
    clearTimeout(state.draftTimer);
    if (state.dirty) await pushDraft();
    const result = await request("/__edgepress/api/site-layout", { method: "PUT", body: JSON.stringify(state.siteLayout) });
    state.siteLayout = result.layout;
    status.textContent = `${t("siteLayoutSaved")} (${result.durationMs} ms)`; status.dataset.state = "success";
    if (state.current) await reloadPreview(state.current.url);
  } catch (error) {
    status.textContent = error.message; status.dataset.state = "error";
  } finally { button.disabled = false; }
}
function setEditorMode(mode) {
  if (!["write", "markdown"].includes(mode)) mode = "write";
  if (!state.current) mode = "write";
  if (mode === "markdown" && state.editMode !== "markdown") state.markdownReturnMode = state.editMode;
  state.editMode = mode;
  const studio = $("#studio"), workspace = $(".workspace"), canvas = $(".canvas-area");
  $(".canvas-tabs").hidden = !state.current;
  studio.dataset.mode = mode; workspace.dataset.mode = mode; canvas.dataset.mode = mode;
  if (mode !== "write") state.previewMode = false;
  canvas.dataset.preview = String(mode === "write" && state.previewMode);
  $("#documentEditor").hidden = mode !== "write" || !state.current || state.previewMode;
  $("#markdownDock").hidden = mode !== "markdown" || !state.current;
  const tabs = [["#writeTab", mode === "write"], ["#markdownTab", mode === "markdown"]];
  for (const [selector, active] of tabs) { const button = $(selector); button.classList.toggle("active", active); button.classList.toggle("is-active", active); button.setAttribute("aria-selected", String(active)); }
  syncMarkdownEditor();
  const previewButton = $("#previewButton");
  previewButton.textContent = t(state.previewMode ? "edit" : "preview");
  if (mode === "write") renderDocumentEditor();
}
function openMarkdown() { if(!state.current)return;finishDocumentInput();setEditorMode("markdown");$("#markdownEditor").focus(); }
async function runBuild() { const button=$("#buildButton");button.disabled=true;setSaveState(t("building"));try{const result=await request("/__edgepress/api/build",{method:"POST",body:"{}"});setSaveState(`${t("built")} (${result.durationMs} ms)`);if(state.current&&!state.dirty)await reloadPreview(state.current.url);}catch(error){setSaveState(error.message,"error");}finally{button.disabled=false;} }
function setDrawerOpen(name, open) {
  const leftPanel = $(".left-panel");
  const inspector = $(".inspector");
  const target = name === "left" ? leftPanel : inspector;
  const other = name === "left" ? inspector : leftPanel;
  target.classList.toggle("is-open", Boolean(open));
  if (open) other.classList.remove("is-open");
  syncDrawerControls();
}
function dismissTransientUi() {
  let handled = false;
  let focusTarget = null;
  const interaction = $("#interactionWorkspace");
  if (!interaction.hidden) {
    setTask("properties");
    focusTarget = $(".task-tabs [data-task='properties']");
    handled = true;
  }
  const picker = $("#elementPicker");
  if (!picker.hidden) { picker.hidden = true; focusTarget ||= currentDocumentEditor() ? $("#documentAddBlock") : $("#insertElementButton"); handled = true; }
  const commands = $("#commandPalette");
  if (!commands.hidden) { commands.hidden = true; focusTarget ||= $("#commandButton"); handled = true; }
  for (const id of ["newPageDialog", "pluginSettingsDialog", "siteLayoutDialog"]) {
    const dialog = $("#" + id);
    if (dialog.open || dialog.hasAttribute("open")) {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      if (id === "newPageDialog") resetContentCreationForm();
      handled = true;
    }
  }
  const markdown = $("#markdownDock");
  if (!markdown.hidden) {
    setEditorMode("write");
    focusTarget ||= $("#writeTab");
    handled = true;
  }
  const timeline = $("#timelineDock");
  if (!timeline.hidden) { timeline.hidden = true; $(".canvas-area").classList.remove("has-timeline"); handled = true; }
  const inspectorOpen = $(".inspector").classList.contains("is-open");
  const leftPanelOpen = $(".left-panel").classList.contains("is-open");
  if (inspectorOpen || leftPanelOpen) {
    setDrawerOpen("inspector", false);
    setDrawerOpen("left", false);
    focusTarget ||= inspectorOpen ? $("#openInspector") : $("#openLeftPanel");
    handled = true;
  }
  if (focusTarget && !document.querySelector("dialog[open]")) focusTarget.focus();
  return handled;
}
function handleEditorKey(event) {
  if (event.key === "Escape") {
    if (dismissTransientUi()) event.preventDefault();
    return;
  }
  const command = event.ctrlKey || event.metaKey;
  const editingText = event.target.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable="plaintext-only"]');
  if (editingText && !(command && ["s", "k"].includes(event.key.toLowerCase()))) return;
  if (command && event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
  else if (command && event.key.toLowerCase() === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
  else if (command && (event.key.toLowerCase() === "z" && event.shiftKey || event.key.toLowerCase() === "y")) { event.preventDefault(); redo(); }
  else if (command && event.key.toLowerCase() === "k") { event.preventDefault(); openCommands(); }
  else if (command && event.altKey && event.key.toLowerCase() === "n") { event.preventDefault(); openNewPage(); }
  else if (command && event.key.toLowerCase() === "d") { event.preventDefault(); duplicateSelected(); }
  else if (event.altKey && event.key === "ArrowUp") { event.preventDefault(); moveIndex(state.activeId, "up"); }
  else if (event.altKey && event.key === "ArrowDown") { event.preventDefault(); moveIndex(state.activeId, "down"); }
  else if (event.key === "Delete" && state.activeId) { event.preventDefault(); deleteSelected(); }
}
function installListeners() {
  installLeftPanelResizer();
  $("#pageSearch").addEventListener("input",(event)=>renderDocumentList(event.target.value));
  $("#assetSearch").addEventListener("input",renderAssets);
  $("#documentSelect").addEventListener("change",(event)=>loadDocument(event.target.value));
  $("#pageList").addEventListener("click",(event)=>{const remove=event.target.closest("[data-delete-page]");if(remove){event.preventDefault();event.stopPropagation();deleteDocument(remove.dataset.deletePage);return;}const button=event.target.closest("[data-file]");if(button)loadDocument(button.dataset.file);});
  $("#documentAddBlock").addEventListener("click",()=>openDocumentBlockPicker(state.activeId));
  $("#documentAddLine").addEventListener("click",()=>openDocumentBlockPicker(state.activeId));
  $("#pageProperties").addEventListener("toggle",(event)=>{state.pagePropertiesOpen=event.currentTarget.open;});
  $("#documentTitle").addEventListener("focus",beginFieldEdit);
  $("#documentTitle").addEventListener("input",(event)=>{const value=event.currentTarget.innerText||event.currentTarget.textContent||"";state.raw=setFrontmatterTitle(state.raw,value);state.current={...state.current,title:value};state.markdownNodes=getMarkdownNodes(state.raw);$("#canvasPageTitle").textContent=value;$("#documentBreadcrumb").textContent=value;dirty();});
  $("#documentTitle").addEventListener("blur",()=>setTimeout(()=>{if(!$("#documentEditor").contains(document.activeElement)&&!$("#elementPicker").contains(document.activeElement)){finishDocumentInput();renderDocumentList($("#pageSearch").value);}},40));
  $("#documentTitle").addEventListener("keydown",(event)=>{if(event.key==="Enter"){event.preventDefault();($$("#documentBlocks [data-document-editable]")[0]||$("[data-document-tail]")||$("#writeTab")).focus();}});
  const documentBlocks=$("#documentBlocks");
  documentBlocks.addEventListener("focusin",beginDocumentInput);
  documentBlocks.addEventListener("input",(event)=>{const editable=event.target.closest("[data-document-editable], [data-document-tail]");if(!editable)return;if(editable.dataset.documentTail==="true")syncDocumentTail(editable);else if(editable.dataset.notionTableCell!==undefined)syncNotionTableCell(editable);else if(editable.dataset.markdownTableCell!==undefined)syncMarkdownTableCell(editable);else if(editable.closest(".document-block")?.dataset.nodeKind==="notion")syncNotionDocumentInput(editable);else if(editable.closest(".document-block")?.dataset.nodeKind==="element")syncElementDocumentInput(editable);else syncMarkdownDocumentInput(editable);});
  documentBlocks.addEventListener("paste",(event)=>{const editable=event.target.closest("[data-document-editable]");if(!editable?.closest(".document-code"))return;event.preventDefault();const text=event.clipboardData?.getData("text/plain");if(text!==undefined)document.execCommand("insertText",false,text);});
  documentBlocks.addEventListener("change",(event)=>{const checkbox=event.target.closest("[data-notion-checked]");if(!checkbox)return;const found=findNode(checkbox.closest(".document-block")?.dataset.id);if(!found?.notion)return;notionData(found.node).checked=checkbox.checked;dirty();});
  $("#documentEditor").addEventListener("focusout",(event)=>{if(!event.target.matches("[data-document-editable], [data-document-tail], #documentTitle"))return;setTimeout(()=>{if(!$("#documentEditor").contains(document.activeElement)&&!$("#elementPicker").contains(document.activeElement)){finishDocumentInput();renderDocumentList($("#pageSearch").value);}},40);});
  documentBlocks.addEventListener("keydown",(event)=>{
    const row=event.target.closest(".document-block[data-id]");
    if((event.key==="ContextMenu"||event.shiftKey&&event.key==="F10")&&row){event.preventDefault();openBlockActionMenu(row);return;}
    if(event.key==="Delete"&&row&&!event.target.closest('[contenteditable="true"], [contenteditable="plaintext-only"], input, textarea, select')){event.preventDefault();state.activeId=row.dataset.id;deleteSelected();return;}
    const editable=event.target.closest("[data-document-editable], [data-document-tail]");if(!editable)return;
     if(event.key==="Tab"&&!event.shiftKey&&row?.querySelector(".document-code")){event.preventDefault();document.execCommand("insertText",false,"  ");return;}
    if(event.key==="/"&&!String(editable.innerText||editable.textContent||"").trim()){event.preventDefault();const id=editable.closest(".document-block")?.dataset.id;if(editable.dataset.documentTail==="true")openDocumentBlockPicker(id||state.activeId);else openBlockPicker(id);}
  });
  documentBlocks.addEventListener("click",(event)=>{
    const row=event.target.closest(".document-block");if(!row)return;
    const action=event.target.closest("[data-block-add], [data-block-edit-settings], [data-block-move-up], [data-block-move-down], [data-block-duplicate], [data-block-delete]");
    if(event.target.closest("a")){event.preventDefault();if(!action)return;}
    if(action){
      if(action.hasAttribute("data-block-add")){finishDocumentInput();openDocumentBlockPicker(row.dataset.id||state.activeId);return;}
      finishDocumentInput();state.activeId=row.dataset.id||null;
      const menu=action.closest(".document-block-menu");if(menu)menu.open=false;
      if(action.hasAttribute("data-block-edit-settings")){openBlockSettings(state.activeId);return;}
      if(action.hasAttribute("data-block-move-up")){moveIndex(state.activeId,"up");return;}
      if(action.hasAttribute("data-block-move-down")){moveIndex(state.activeId,"down");return;}
      if(action.hasAttribute("data-block-duplicate")){duplicateSelected();return;}
      if(action.hasAttribute("data-block-delete")){deleteSelected();return;}
    }
    if(row.dataset.id&&event.target.closest(".document-block-content")){
      state.activeId=row.dataset.id;
      for(const item of $$(".document-block",documentBlocks))item.classList.toggle("is-active",item===row);
      renderInspector(); renderTimeline();
    }
  });
  documentBlocks.addEventListener("contextmenu",(event)=>{const row=event.target.closest(".document-block[data-id]");if(!row)return;event.preventDefault();openBlockActionMenu(row);});
  documentBlocks.addEventListener("dragstart",(event)=>{const handle=event.target.closest("[data-block-handle]");const row=handle?.closest(".document-block[data-id]");if(!row){event.preventDefault();return;}state.draggedId=row.dataset.id;event.dataTransfer.setData("text/plain",state.draggedId);event.dataTransfer.effectAllowed="move";});
  documentBlocks.addEventListener("dragover",(event)=>{if(event.target.closest(".document-block[data-id]"))event.preventDefault();});
  documentBlocks.addEventListener("drop",(event)=>{const target=event.target.closest(".document-block[data-id]");if(!target||!state.draggedId)return;event.preventDefault();const rect=target.getBoundingClientRect(),placement=event.clientY>=rect.top+rect.height/2?"after":"before";const source=findNode(state.draggedId),destination=findNode(target.dataset.id);if(source?.markdown&&destination?.markdown)moveMarkdownByDrop(state.draggedId,target.dataset.id,placement);else if(source?.notion&&destination?.notion)moveNotionByDrop(state.draggedId,target.dataset.id,placement);else if(source&&!source.markdown&&!source.notion&&destination&&!destination.markdown&&!destination.notion)moveDocumentElementByDrop(state.draggedId,target.dataset.id,placement);state.draggedId=null;});
  $("#leftPanel");
  for(const button of $$(".left-tabs [data-pane]"))button.addEventListener("click",()=>setPane(button.dataset.pane));
  for(const button of $$(".task-tabs [data-task]"))button.addEventListener("click",()=>setTask(button.dataset.task));
  $("#assetList").addEventListener("click",(event)=>{const button=event.target.closest("[data-url]");if(!button)return;const mediaType=/\.(?:mp4|webm)$/i.test(button.dataset.file||"")?"video":/\.(?:mp3|m4a|ogg|wav)$/i.test(button.dataset.file||"")?"audio":/\.pdf$/i.test(button.dataset.file||"")?"pdf":"image";useAssetInDocument(button.dataset.url,button.dataset.file||"",mediaType);});
  for(const button of $$("[data-width]"))button.addEventListener("click",()=>{for(const item of $$("[data-width]")){const active=item===button;item.classList.toggle("is-active",active);item.classList.toggle("active",active);}$("#previewFrame").style.width=button.dataset.width;state.viewport=button.dataset.width==="390px"?"mobile":button.dataset.width==="768px"?"tablet":"desktop";renderInspector();});
  $("#insertElementButton").addEventListener("click",openPicker);
  $("#assetUpload").addEventListener("change",async(event)=>{const file=event.target.files?.[0];if(file)await uploadAsset(file);event.target.value="";});
  $("#inlineFormatToolbar").addEventListener("mousedown",(event)=>{if(event.target.closest("button"))event.preventDefault();});
  $("#inlineFormatToolbar").addEventListener("click",(event)=>{const button=event.target.closest("[data-inline-format]");if(!button)return;applyInlineFormat(button.dataset.inlineFormat);});
  $("#inlineLinkButton").addEventListener("click",()=>{if(!restoreInlineSelection())return;$("#inlineLinkForm").hidden=false;$("#inlineLinkUrl").value="";$("#inlineLinkUrl").focus();});
  $("#inlineLinkForm").addEventListener("submit",(event)=>{event.preventDefault();const input=$("#inlineLinkUrl");const href=safeDocumentLink(input.value);if(!href){input.setCustomValidity(t("invalidLinkUrl"));input.reportValidity();return;}input.setCustomValidity("");if(applyInlineLink(href)){$("#inlineLinkForm").hidden=true;$("#inlineLinkButton").focus();}});
  document.addEventListener("selectionchange",updateInlineFormatToolbar);
  $("#elementOptions").addEventListener("click",(event)=>{
    const content=event.target.closest("[data-content-type]");
    if(content){
      const kind=content.dataset.markdownKind;
      if(kind){
        const anchor=state.blockPickerAnchor?findNode(state.blockPickerAnchor):null;
        if(currentDocumentEditor()&&state.blockPickerMode==="after"){
          const anchorStart=anchor?.markdown?anchor.node.end:state.raw.length;
          if(kind==="divider"){state.blockPickerMode="replace";state.blockPickerAnchor=null;$("#elementPicker").hidden=true;insertMarkdownAtDocumentEnd(markdownForKind("",kind),anchorStart);}
          else setPendingMarkdownBlock(kind,anchor?.markdown?anchor.node.id:null);
        }else if(anchor?.markdown)convertMarkdownBlock(anchor.node.id,kind);
        else {state.blockPickerAnchor=null;state.blockPickerMode="replace";$("#elementPicker").hidden=true;insertMarkdownAtDocumentEnd(markdownForKind("",kind));}
      }else insertNotionBlock(content.dataset.contentType);
      return;
    }
    const button=event.target.closest("[data-type]");
    if(button){state.blockPickerAnchor=null;state.blockPickerMode="replace";insertElement(button.dataset.type);}
  });
  $("#notionImportButton").addEventListener("click",()=>$("#notionImportFile").click());
  $("#notionImportFile").addEventListener("change",(event)=>importNotionFile(event.target.files?.[0]));
  $("#notionExportButton").addEventListener("click",()=>{ $(".notion-export-menu").open=false; exportNotionJson(); });
  $("#notionMarkdownExportButton").addEventListener("click",()=>{ $(".notion-export-menu").open=false; exportNotionMarkdown(); });
  $("#elementSearch").addEventListener("input",(event)=>renderElementOptions(event.target.value));
  $("#closeElementPicker").addEventListener("click",()=>$("#elementPicker").hidden=true);
  $("#newPageButton").addEventListener("click",openNewPage);$("#addPageInline").addEventListener("click",openNewPage);$("#emptyNewPage").addEventListener("click",openNewPage);
  $("#chooseMarkdownImport").addEventListener("click", () => $("#markdownImport").click());
  $("#markdownImport").addEventListener("change", async (event) => { await importMarkdownFile(event.target.files?.[0]); event.target.value = ""; });
  $("#newPageDialog").addEventListener("close", resetContentCreationForm);
  $("#pluginSettingsButton").addEventListener("click",openPluginSettings);$("#closePluginSettings").addEventListener("click",()=>$("#pluginSettingsDialog").close());$("#cancelPluginSettings").addEventListener("click",()=>$("#pluginSettingsDialog").close());$("#savePluginSettings").addEventListener("click",savePluginSettings);
  $("#siteLayoutButton").addEventListener("click",openSiteLayout);
  $("#closeSiteLayout").addEventListener("click",()=>$("#siteLayoutDialog").close());
  $("#cancelSiteLayout").addEventListener("click",()=>$("#siteLayoutDialog").close());
  $("#saveSiteLayout").addEventListener("click",saveSiteLayout);
  $("#siteLayoutLocale").addEventListener("change",(event)=>{state.siteLayoutLocale=event.target.value;renderSiteLayout();});
  for (const button of $$("[data-site-layout-tab]")) button.addEventListener("click",()=>{state.siteLayoutTab=button.dataset.siteLayoutTab;renderSiteLayout();});
  $("#addNavigationLink").addEventListener("click",()=>{const locale=state.siteLayout?.locales?.[state.siteLayoutLocale];if(!locale)return;locale.header.navigation.push({label:"",url:""});renderSiteLayoutLinks("navigation");});
  $("#addFooterLink").addEventListener("click",()=>{const locale=state.siteLayout?.locales?.[state.siteLayoutLocale];if(!locale)return;locale.footer.links.push({label:"",url:""});renderSiteLayoutLinks("footer");});
  $("#siteLayoutDialog").addEventListener("input",(event)=>{
    const locale=state.siteLayout?.locales?.[state.siteLayoutLocale];if(!locale)return;
    if(event.target.id==="siteBrandLabel"){locale.header.brandLabel=event.target.value;return;}
    if(event.target.id==="siteFooterText"){locale.footer.text=event.target.value;return;}
    const kind=event.target.dataset.siteLayoutKind;const field=event.target.dataset.siteLayoutField;const index=Number(event.target.dataset.siteLayoutIndex);
    if(!kind||!field||!Number.isInteger(index))return;
    const links=kind==="navigation"?locale.header.navigation:locale.footer.links;if(links[index])links[index][field]=event.target.value;
  });
  $("#siteLayoutDialog").addEventListener("click",(event)=>{
    const remove=event.target.closest("[data-site-layout-remove]");if(!remove)return;
    const locale=state.siteLayout?.locales?.[state.siteLayoutLocale];if(!locale)return;
    const links=remove.dataset.siteLayoutRemove==="navigation"?locale.header.navigation:locale.footer.links;
    links.splice(Number(remove.dataset.siteLayoutIndex),1);renderSiteLayoutLinks(remove.dataset.siteLayoutRemove);
  });
  $("#newPageForm").addEventListener("submit",(event)=>{event.preventDefault();if(event.submitter?.value==="cancel"){const dialog=$("#newPageDialog");resetContentCreationForm();if(dialog.open)dialog.close();else dialog.removeAttribute("open");return;}createPage();});
  $("#writeTab").addEventListener("click",()=>{finishDocumentInput();state.previewMode=false;setEditorMode("write");$("#previewFrame").contentWindow?.postMessage({type:"edgepress:mode",mode:"edit"},location.origin);});$("#markdownTab").addEventListener("click",openMarkdown);$("#closeMarkdown").addEventListener("click",()=>{state.previewMode=false;setEditorMode("write");});
   $("#markdownEditor").addEventListener("focus",beginFieldEdit);$("#markdownEditor").addEventListener("input",(event)=>{state.raw=event.target.value;state.markdownNodes=getMarkdownNodes(state.raw);syncMarkdownEditor();dirty();renderDocumentEditor();});$("#markdownEditor").addEventListener("scroll",()=>{const gutter=$("#markdownGutter");if(gutter)gutter.scrollTop=$("#markdownEditor").scrollTop;});$("#markdownEditor").addEventListener("change",endFieldEdit);$("#markdownEditor").addEventListener("blur",endFieldEdit);
  $("#saveButton").addEventListener("click",save);$("#undoButton").addEventListener("click",undo);$("#redoButton").addEventListener("click",redo);$("#buildButton").addEventListener("click",runBuild);$("#previewButton").addEventListener("click",async()=>{finishDocumentInput();if(!state.previewMode){clearTimeout(state.draftTimer);if(state.dirty)await pushDraft();}state.previewMode=!state.previewMode;setEditorMode("write");const button=$("#previewButton");button.dataset.mode=state.previewMode?"preview":"edit";$("#previewFrame").contentWindow?.postMessage({type:"edgepress:mode",mode:state.previewMode?"preview":"edit"},location.origin);});
  $("#motionButton").addEventListener("click",()=>setTask("animation"));$("#playTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:play",id:state.activeId},location.origin));$("#pauseTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:pause",id:state.activeId},location.origin));$("#reverseTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:reverse",id:state.activeId},location.origin));$("#timelineScrubber").addEventListener("input",(event)=>scheduleFrameSeek(event.target.value));
  $("#closeTimeline").addEventListener("click",()=>{state.motionAdvanced=false;$("#timelineDock").hidden=true;$("#timelineSettings").hidden=true;$("#timelineSettings").replaceChildren();delete $("#timelineSettings").dataset.node;$(".canvas-area").classList.remove("has-timeline");});
  $("#closeInteractionWorkspace").addEventListener("click",()=>{setTask("properties");$(".task-tabs [data-task='properties']")?.focus();});
  $("#trackList").addEventListener("keydown",(event)=>{
    const marker=event.target.closest(".keyframe");
    if(!marker)return;
    const node=findNode(state.activeId)?.node;
    const entry=node?.animation?.timeline?collectTimelineTracks(node.animation.timeline).find((item)=>item.track.id===marker.dataset.track):null;
    const frameIndex=Number(marker.dataset.frameIndex);
    const frame=entry?.track.keyframes?.[frameIndex];
    if(!frame)return;
    if(event.key==="Delete"||event.key==="Backspace"){
      event.preventDefault();event.stopPropagation();
      const trackId=marker.dataset.track;
      mutate(()=>entry.track.keyframes.splice(frameIndex,1));
      const nextIndex=Math.max(0,Math.min(frameIndex-1,(entry.track.keyframes||[]).length-1));
      const nextMarker=[...$("#trackList").querySelectorAll(".keyframe")].find((item)=>item.dataset.track===trackId&&Number(item.dataset.frameIndex)===nextIndex);
      (nextMarker||$("#timelineScrubber"))?.focus();
      return;
    }
    const current=Math.min(1,Math.max(0,Number(frame.offset??frame.at??0)));
    const step=event.shiftKey ? 0.05 : 0.01;
    let next;
    if(event.key==="ArrowLeft")next=current-step;
    else if(event.key==="ArrowRight")next=current+step;
    else if(event.key==="Home")next=0;
    else if(event.key==="End")next=1;
    else return;
    event.preventDefault();event.stopPropagation();
    next=Math.round(Math.min(1,Math.max(0,next))*100)/100;
    if(next===current)return;
    const trackId=marker.dataset.track;
    mutate(()=>{entry.track.keyframes[frameIndex].offset=next;});
    [...$("#trackList").querySelectorAll(".keyframe")].find((item)=>item.dataset.track===trackId&&Number(item.dataset.frameIndex)===frameIndex)?.focus();
  });
  $("#trackList").addEventListener("dragstart",(event)=>{const frame=event.target.closest(".keyframe");if(frame){event.dataTransfer.setData("text/plain",JSON.stringify({track:frame.dataset.track,frameIndex:Number(frame.dataset.frameIndex)}));event.dataTransfer.effectAllowed="move";}});
  $("#trackList").addEventListener("dragover",(event)=>{if(event.target.closest(".track-lane"))event.preventDefault();});
  $("#trackList").addEventListener("drop",(event)=>{const lane=event.target.closest(".track-lane");if(!lane)return;let data;try{data=JSON.parse(event.dataTransfer.getData("text/plain"));}catch{return;}if(!data.track||lane.dataset.track!==data.track)return;event.preventDefault();const rect=lane.getBoundingClientRect();if(rect.width<=0)return;const progress=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));const node=findNode(state.activeId)?.node;if(!node?.animation)return;const entry=collectTimelineTracks(node.animation.timeline).find((item)=>item.track.id===data.track);const frame=entry?.track.keyframes?.[data.frameIndex];if(frame)mutate(()=>{frame.offset=Math.round(Math.min(1,Math.max(0,(progress*(Number(node.animation.timeline.duration)||700)-entry.start)/entry.duration))*100)/100;});});
  $("#commandButton").addEventListener("click",()=>openCommands());$("#commandSearch").addEventListener("input",(event)=>renderCommands(event.target.value));
  $("#commandPalette").addEventListener("keydown",(event)=>{if(event.key==="Enter")$(".command-item",event.currentTarget)?.click();});
  $("#openInspector").addEventListener("click",()=>setDrawerOpen("inspector",!$(".inspector").classList.contains("is-open")));
  $("#closeInspector").addEventListener("click",()=>setDrawerOpen("inspector",false));
  $("#openLeftPanel").addEventListener("click",()=>setDrawerOpen("left",!$(".left-panel").classList.contains("is-open")));
  $("#previewFrame").addEventListener("load",()=>{const frame=$("#previewFrame").contentWindow;frame?.postMessage({type:"edgepress:mode",mode:state.previewMode?"preview":"edit"},location.origin);const selected=findNode(state.activeId),node=selected?.node;if(node&&!state.previewMode&&!selected.markdown&&!selected.notion&&!currentDocumentEditor()&&$(".inspector").classList.contains("is-open"))frame?.postMessage({type:"edgepress:select",id:node.id},location.origin);if(state.task==="animation"&&node?.animation)scheduleFrameSeek($("#timelineScrubber").value);if(currentDocumentEditor()&&!$("#documentEditor").contains(document.activeElement))renderDocumentEditor();});
  window.addEventListener("message",(event)=>{
    if(event.origin!==location.origin||event.source!==$("#previewFrame").contentWindow)return;
    const data=event.data||{};
    if (data.type === "edgepress:escape") { dismissTransientUi(); return; }
    if (data.type === "edgepress:shortcut") {
      handleEditorKey({ ...data, target: { closest: () => null }, preventDefault() {} });
      return;
    }
    if(data.type==="edgepress:select")selectionFromFrame(data.id);
    if(data.type==="edgepress:markdown-edit"){
      if(state.previewMode){state.previewMode=false;setEditorMode("write");}
      state.activeId=data.id||state.activeId;
      requestAnimationFrame(()=>$("#documentBlocks .document-block[data-id=\"" + CSS.escape(String(state.activeId||"")) + "\"] [contenteditable=\"true\"]")?.focus());
    }
    if(data.type==="edgepress:markdown-source")updateMarkdownSelection(data.id,data.source,true);
    if(data.type==="edgepress:slash-command")openBlockPicker(data.id);
    if(data.type==="edgepress:delete"||data.type==="edgepress:duplicate"){
      selectionFromFrame(data.id);if(data.type==="edgepress:delete")deleteSelected();else duplicateSelected();
    }
    if(data.type==="edgepress:text"){
      const node=findNode(data.id)?.node;
      if(node&&node.props.text!==data.text){const before=snapshot();node.props.text=data.text;commitHistory(before);dirty();renderInspector();}
    }
    if(data.type==="edgepress:move"){
      const node=findNode(data.id)?.node;
      if(node){const before=snapshot();const style=node.props.style||{};node.props.style={...style,position:"relative",left:`${(parseFloat(style.left)||0)+Math.round(data.x)}px`,top:`${(parseFloat(style.top)||0)+Math.round(data.y)}px`};commitHistory(before);dirty();renderInspector();}
    }
    if(data.type==="edgepress:resize"){
      const node=findNode(data.id)?.node;
      if(node){const before=snapshot();node.props.style={...(node.props.style||{}),width:data.width,height:data.height};commitHistory(before);dirty();renderInspector();}
    }
    if(data.type==="edgepress:animationerror")setSaveState(data.message||t("animationError"),"error");
  });
  window.addEventListener("keydown",handleEditorKey);
}
function undo() { finishDocumentInput();const previous=state.undo.pop();if(!previous)return;state.redo.push(snapshot());state.raw=previous.raw;state.blocks=clone(previous.blocks);state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=previous.activeId;$("#markdownEditor").value=state.raw;dirty();renderDocumentEditor();renderInspector();renderTimeline();renderHistory(); }
function redo() { finishDocumentInput();const next=state.redo.pop();if(!next)return;state.undo.push(snapshot());state.raw=next.raw;state.blocks=clone(next.blocks);state.markdownNodes=getMarkdownNodes(state.raw);state.activeId=next.activeId;$("#markdownEditor").value=state.raw;dirty();renderDocumentEditor();renderInspector();renderTimeline();renderHistory(); }
async function openAssets() { try{state.assets=await request("/__edgepress/api/assets");renderAssets();}catch(error){setSaveState(error.message,"error");} }
async function uploadAsset(file) {
  const input=$("#assetUpload");
  input.disabled=true;setSaveState(t("uploading"));
  try {
    const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(reader.error||new Error("File read failed"));reader.readAsDataURL(file);});
    const data=dataUrl.slice(dataUrl.indexOf(",")+1);
    const asset=await request("/__edgepress/api/assets",{method:"POST",body:JSON.stringify({name:file.name,type:file.type,data})});
    const type=file.type.startsWith("video/")?"video":file.type.startsWith("audio/")?"audio":file.type==="application/pdf"?"pdf":"image";
    useAssetInDocument(asset.url,file.name,type);
    await openAssets();setSaveState(`${file.name}: ${t("saved")}`);
  } catch(error) { setSaveState(error.message,"error"); }
  finally { input.disabled=false; }
}
function openCommands() { $("#commandPalette").hidden=false;$("#commandSearch").value="";renderCommands();$("#commandSearch").focus(); }
async function init() {
  try {
    [state.project,state.pluginSettings,state.extensions,state.notionTypes]=await Promise.all([request("/__edgepress/api/project"),request("/__edgepress/api/plugins"),request("/__edgepress/api/extensions"),request("/__edgepress/api/notion/types")]);
    await loadEditorLocale(state.project.language || "en");
    applyTranslations();installListeners();renderElementOptions();
    await openAssets();
    const initialFile = new URL(location.href).searchParams.get("file") || undefined;
    await refreshDocuments(initialFile);
    renderHistory();
  } catch(error) { setSaveState(error.message,"error");$("#emptyState").hidden=false; }
}

init();
