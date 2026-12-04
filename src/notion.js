import { notionMessages, pluginMessages } from "./plugins/i18n.js";

const NOTION_TYPES = [
  "paragraph", "heading_1", "heading_2", "heading_3", "heading_4",
  "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle",
  "template", "synced_block", "child_page", "child_database", "equation", "code",
  "callout", "divider", "breadcrumb", "table_of_contents", "tab", "column_list",
  "column", "link_to_page", "table", "table_row", "meeting_notes", "embed",
  "bookmark", "image", "video", "pdf", "file", "audio", "link_preview", "unsupported"
];

const LEGACY_NOTION_TYPES = ["transcription"];
const TYPE_SET = new Set([...NOTION_TYPES, ...LEGACY_NOTION_TYPES]);
const WRITABLE_TYPES = new Set([
  "embed", "bookmark", "image", "video", "pdf", "file", "audio", "code", "equation",
  "divider", "breadcrumb", "tab", "table_of_contents", "link_to_page", "table_row", "table",
  "column_list", "column", "heading_1", "heading_2", "heading_3", "heading_4", "paragraph",
  "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle", "callout", "synced_block"
]);
export const NOTION_BLOCK_WRITE_TYPES = Object.freeze([...WRITABLE_TYPES]);
export const NOTION_OBJECT_TYPES = Object.freeze([
  "block", "page", "database", "data_source", "view", "comment", "comment_attachment",
  "comment_display_name", "file", "file_upload", "user", "list", "parent", "rich_text",
  "text", "mention", "equation", "emoji", "custom_emoji", "icon", "external",
  "unfurl_attribute", "property", "property_value", "property_item", "agent", "session"
]);
const MEDIA_TYPES = new Set(["image", "video", "pdf", "file", "audio"]);
const TEXT_TYPES = new Set([
  "paragraph", "heading_1", "heading_2", "heading_3", "heading_4",
  "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle",
  "code", "callout", "table_row", "meeting_notes", "transcription"
]);

function describeNotionBlockType(type) {
  return Object.freeze({
  type,
  group: MEDIA_TYPES.has(type) ? "media" : TEXT_TYPES.has(type) ? "text" : ["column_list", "column", "table"].includes(type) ? "layout" : "reference",
  hasChildren: [
    "bulleted_list_item", "numbered_list_item", "toggle", "template", "synced_block",
    "column_list", "column", "table", "tab", "meeting_notes", "transcription", "callout",
    "child_page", "child_database", "paragraph", "quote", "heading_1", "heading_2", "heading_3", "heading_4"
  ].includes(type),
  richText: TEXT_TYPES.has(type) && type !== "code" && type !== "meeting_notes" && type !== "transcription",
  apiCreatable: WRITABLE_TYPES.has(type) || ["child_page", "child_database", "meeting_notes"].includes(type),
  apiUpdatable: WRITABLE_TYPES.has(type) && type !== "synced_block",
  apiCreateOperation: type === "child_page" ? "POST /v1/pages" : type === "child_database" ? "POST /v1/databases" : type === "meeting_notes" ? "POST /v1/blocks/meeting_notes or POST /v1/meeting_notes" : WRITABLE_TYPES.has(type) ? "PATCH /v1/blocks/{block_id}/children" : "response-only",
  editorCreatable: type !== "unsupported",
  editorEditable: true
  });
}

export const NOTION_BLOCK_TYPES = Object.freeze(NOTION_TYPES.map(describeNotionBlockType));
export const NOTION_LEGACY_BLOCK_TYPES = Object.freeze(LEGACY_NOTION_TYPES.map((type) => Object.freeze({
  ...describeNotionBlockType(type),
  legacy: true,
  editorCreatable: false,
  apiCreatable: false,
  apiUpdatable: false,
  apiCreateOperation: "legacy-response-only"
})));

const NOTION_OBJECT_SET = new Set(NOTION_OBJECT_TYPES);

export function notionObjectType(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "unknown";
  const discriminator = String(value.object || value.type || "");
  if (NOTION_OBJECT_SET.has(discriminator)) return discriminator;
  if (value.object === "list" && Array.isArray(value.results)) return "list";
  if (["page_id", "block_id", "database_id", "data_source_id", "workspace", "agent_id"].includes(discriminator)) return "parent";
  if (["text", "mention", "equation"].includes(discriminator) && (value.text || value.mention || value.equation)) return discriminator;
  if (["emoji", "custom_emoji", "icon", "external", "file", "file_upload"].includes(discriminator)) return discriminator;
  if (["inline", "embed"].includes(discriminator) && value.id && value.name && (value.inline || value.embed)) return "unfurl_attribute";
  if (value.data_source_id || value.database_id || value.page_id || value.block_id || value.workspace === true || value.agent_id) return "parent";
  if (value.properties && (value.object === "data_source" || value.object === "database")) return "property";
  if (value.type && value.id && (value.title || value.rich_text || value.number || value.select || value.status)) return "property_value";
  return "unknown";
}

/**
 * Preserve complete Notion response objects. The API evolves independently of
 * EdgePress, so this boundary never strips unfamiliar fields or union values.
 */
export function preserveNotionObjects(value) {
  const copy = cloneJson(value);
  const records = Array.isArray(copy) ? copy : Array.isArray(copy?.results) ? copy.results : copy && typeof copy === "object" ? [copy] : [];
  return {
    version: 1,
    format: "notion-objects",
    records,
    objectTypes: [...new Set(records.map(notionObjectType))],
    raw: copy
  };
}

/**
 * Keep the Notion object graph as received. Notion has several independent
 * object unions (pages, databases, data sources, views, comments, files, users,
 * parents, icons, and unfurl attributes); EdgePress must not collapse them to
 * block text or assume unknown future fields are disposable.
 */
export function normalizeNotionObjectGraph(value) {
  const preserved = preserveNotionObjects(value);
  const source = preserved.raw;
  const envelope = source && !Array.isArray(source) && typeof source === "object" ? cloneJson(source) : {};
  const records = preserved.records.map((record, index) => {
    if (notionObjectType(record) !== "block") return record;
    return normalizeBlock(record, `object-${index}`, []);
  });
  return {
    ...envelope,
    version: Number.isInteger(envelope.version) ? envelope.version : 1,
    format: "notion-object-graph",
    records,
    objectTypes: [...new Set(records.map(notionObjectType))],
    raw: preserved.raw
  };
}

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
}[char]));

function safeUrl(value) {
  const url = String(value || "").trim();
  if (!url || /[\u0000-\u001f\u007f]/.test(url) || url.startsWith("//")) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return /^(?:https?:|mailto:|tel:)/i.test(url) ? url : "";
  return url;
}

export function notionBlockType(block) {
  if (!block || typeof block !== "object" || Array.isArray(block)) return "unsupported";
  if (typeof block.type === "string") return TYPE_SET.has(block.type) ? block.type : "unsupported";
  for (const type of NOTION_TYPES) if (Object.hasOwn(block, type)) return type;
  return "unsupported";
}

function childrenOf(block) {
  if (Array.isArray(block?.children)) return block.children;
  const value = block?.[notionBlockType(block)];
  return Array.isArray(value?.children) ? value.children : [];
}

function cloneJson(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneJson);
  const copy = {};
  for (const [key, child] of Object.entries(value)) copy[key] = cloneJson(child);
  return copy;
}

function normalizeBlock(block, path, warnings) {
  if (!block || typeof block !== "object" || Array.isArray(block)) {
    warnings.push({ path, code: "invalid_block", message: "Block must be a JSON object." });
    return { id: `edgepress-${path.replace(/[^a-z0-9-]/gi, "-")}`, type: "unsupported", edgepress_raw: cloneJson(block) };
  }
  const output = cloneJson(block);
  const type = notionBlockType(output);
  if (!TYPE_SET.has(output.type)) {
    if (type === "unsupported" && output.type && !TYPE_SET.has(output.type)) {
      warnings.push({ path, code: "unknown_type", type: String(output.type), message: "Unknown Notion block type is retained without rewriting." });
    } else if (!output.type) {
      output.type = type;
    }
  }
  if (!output.id) output.id = `edgepress-${path.replace(/[^a-z0-9-]/gi, "-")}`;
  const childBlocks = childrenOf(output);
  if (childBlocks.length) {
    const property = Array.isArray(output.children) ? "children" : type;
    if (Array.isArray(output[property]?.children)) {
      output[property].children = childBlocks.map((child, index) => normalizeBlock(child, `${path}-${index}`, warnings));
    } else {
      output.children = childBlocks.map((child, index) => normalizeBlock(child, `${path}-${index}`, warnings));
    }
  }
  return output;
}

/** Keep the complete Notion block object, including fields unknown to this release. */
export function normalizeNotionDocument(value) {
  const input = Array.isArray(value) ? value : Array.isArray(value?.results) ? value.results : Array.isArray(value?.blocks) ? value.blocks : [];
  const warnings = [];
  const blocks = input.map((block, index) => normalizeBlock(block, String(index), warnings));
  const copy = value && !Array.isArray(value) && typeof value === "object" ? cloneJson(value) : {};
  return { ...copy, version: 1, format: "notion-blocks", blocks, warnings };
}

export function notionBlockChildren(block) {
  return childrenOf(block);
}

function blockData(block) {
  const type = notionBlockType(block);
  return block?.[type] && typeof block[type] === "object" ? block[type] : block || {};
}

export function notionRichTextPlain(richText) {
  if (!Array.isArray(richText)) return "";
  return richText.map((item) => {
    if (typeof item === "string") return item;
    return item?.plain_text ?? item?.text?.content ?? item?.mention?.page?.id ?? item?.mention?.user?.name ?? item?.equation?.expression ?? "";
  }).join("");
}

export function notionBlockText(block) {
  const type = notionBlockType(block);
  const data = blockData(block);
  if (type === "tab") {
    const item = notionBlockChildren(block).find((child) => notionBlockType(child) === "paragraph");
    return item ? notionRichTextPlain(blockData(item).rich_text) : notionRichTextPlain(data.rich_text) || String(data.title || "");
  }
  if (type === "meeting_notes" || type === "transcription") return notionRichTextPlain(data.title) || String(data.title || "");
  if (type === "child_page" || type === "child_database") return String(data.title || "");
  if (type === "equation") return String(data.expression || "");
  if (type === "code") return notionRichTextPlain(data.rich_text) || String(data.text || "");
  if (type === "table_row") return Array.isArray(data.cells) ? data.cells.map(notionRichTextPlain).join(" | ") : "";
  if (type === "link_to_page") return String(data.page_id || data.database_id || data.data_source_id || "");
  if (type === "embed" || type === "bookmark" || type === "link_preview") return String(data.url || "");
  if (type === "breadcrumb" || type === "divider" || type === "table_of_contents") return "";
  return notionRichTextPlain(data.rich_text) || String(data.title || data.text || "");
}

export function notionDocumentText(blocks) {
  return (Array.isArray(blocks) ? blocks : []).map((block) => [
    notionBlockText(block), notionDocumentText(notionBlockChildren(block))
  ].filter(Boolean).join("\n")).filter(Boolean).join("\n");
}

function safeInlineHtml(richText) {
  if (!Array.isArray(richText)) return esc(richText || "");
  return richText.map((item) => {
    if (typeof item === "string") return esc(item);
    const mention = item?.mention;
    let text = item?.plain_text ?? item?.text?.content ?? mention?.page?.id ?? mention?.user?.name ?? item?.equation?.expression ?? "";
    let html = esc(text);
    const annotation = item?.annotations || {};
    if (annotation.code) html = `<code>${html}</code>`;
    if (annotation.bold) html = `<strong>${html}</strong>`;
    if (annotation.italic) html = `<em>${html}</em>`;
    if (annotation.strikethrough) html = `<del>${html}</del>`;
    if (annotation.underline) html = `<u>${html}</u>`;
    if (annotation.color && annotation.color !== "default") html = `<span class="ep-notion-color-${esc(annotation.color)}">${html}</span>`;
    const href = safeUrl(item?.href || item?.text?.link?.url);
    if (href) html = `<a href="${esc(href)}" rel="noopener noreferrer">${html}</a>`;
    return html;
  }).join("");
}

function mediaUrl(data) {
  const media = data?.file || data?.external;
  return safeUrl(media?.url || data?.url || data?.source);
}

function captionHtml(data, block) {
  const caption = Array.isArray(data?.caption) ? safeInlineHtml(data.caption) : "";
  const label = String(data?.accessibility_label || block?.edgepress_accessible_name || "").trim();
  const value = caption || esc(label);
  if (!value) return "";
  const id = block?.id ? ` id="ep-notion-caption-${esc(String(block.id).replace(/[^A-Za-z0-9_-]/g, "-"))}"` : "";
  return `<figcaption${id}>${value}</figcaption>`;
}

function blockAccessibleName(data, block) {
  return String(data?.accessibility_label || block?.edgepress_accessible_name || notionRichTextPlain(data?.caption) || data?.title || "").trim();
}

function renderBlock(block, context) {
  const type = notionBlockType(block);
  const data = blockData(block);
  const children = notionBlockChildren(block);
  const labels = context.labels || pluginMessages(notionMessages, context.language || "en");
  const childHtml = () => renderNotionBlocks(children, context);
  const content = safeInlineHtml(data.rich_text);
  const id = esc(block?.id || "");
  const attrs = ` data-notion-block data-notion-type="${esc(type)}"${id ? ` data-notion-id="${id}"${context.editorPreview ? ` data-ep-id="${id}" data-ep-type="notion-${esc(type)}"` : ""}` : ""}`;
  if (/^heading_[1-4]$/.test(type)) {
    const level = Number(type.slice(-1));
    const text = content || esc(notionBlockText(block));
    return `<h${level}${attrs}>${text}</h${level}>${childHtml()}`;
  }
  switch (type) {
    case "paragraph": return `<p${attrs}>${content}${childHtml()}</p>`;
    case "bulleted_list_item": case "numbered_list_item": return `<li${attrs}>${content}${childHtml()}</li>`;
    case "to_do": {
      const label = notionRichTextPlain(data.rich_text) || String(data.accessibility_label || "").trim();
      return `<div${attrs} class="ep-notion-todo"><input type="checkbox" disabled${data.checked ? " checked" : ""}${label ? ` aria-label="${esc(label)}"` : ""}><span>${content || esc(data.accessibility_label || "")}</span>${childHtml()}</div>`;
    }
    case "quote": return `<blockquote${attrs}>${content}${childHtml()}</blockquote>`;
    case "callout": {
      const icon = data.icon?.emoji || "";
      return `<aside${attrs} class="ep-notion-callout">${icon ? `<span aria-hidden="true">${esc(icon)}</span>` : ""}<div>${content}${childHtml()}</div></aside>`;
    }
    case "code": {
      const language = esc(data.language || "text");
      return `<pre${attrs}><code class="language-${language}">${esc(notionRichTextPlain(data.rich_text) || data.text || "")}</code></pre>`;
    }
    case "divider": return `<hr${attrs}>`;
    case "toggle": return `<details${attrs}><summary>${content || esc(data.title || "")}</summary>${childHtml()}</details>`;
    case "template": return `<section${attrs} class="ep-notion-template"><h3>${content || esc(data.title || labels.template)}</h3>${childHtml()}</section>`;
    case "synced_block": return `<div${attrs} class="ep-notion-synced">${childHtml()}</div>`;
    case "column_list": return `<div${attrs} class="ep-notion-columns">${childHtml()}</div>`;
    case "column": return `<section${attrs} class="ep-notion-column">${childHtml()}</section>`;
    case "tab": {
      const tabItems = children.filter((child) => notionBlockType(child) === "paragraph");
      if (!tabItems.length) return `<section${attrs} class="ep-notion-tab"><h3>${content || esc(data.title || "")}</h3>${childHtml()}</section>`;
      context.tabSequence = (Number(context.tabSequence) || 0) + 1;
      const groupId = `ep-notion-tabs-${String(block?.id || "block").replace(/[^A-Za-z0-9_-]/g, "-")}-${context.tabSequence}`;
      const controls = tabItems.map((item, index) => {
        const itemData = blockData(item);
        const labelId = `${groupId}-label-${index + 1}`;
        const panelId = `${groupId}-panel-${index + 1}`;
        const inputId = `${groupId}-input-${index + 1}`;
        const label = safeInlineHtml(itemData.rich_text) || esc(itemData.title || `${labels.tab} ${index + 1}`);
        const icon = itemData.icon?.emoji ? `<span aria-hidden="true">${esc(itemData.icon.emoji)}</span>` : "";
        const itemId = esc(item?.id || "");
        const editorAttrs = context.editorPreview && itemId ? ` data-ep-id="${itemId}" data-ep-type="notion-paragraph"` : "";
        const style = ` style="--ep-notion-tab-index:${index + 1}"`;
        const checked = index === 0 ? " checked" : "";
        const panel = renderNotionBlocks(notionBlockChildren(item), context);
        return `<input class="ep-notion-tabs__radio" type="radio" id="${inputId}" name="${groupId}" aria-controls="${panelId}"${checked}><label class="ep-notion-tabs__label" id="${labelId}" for="${inputId}"${editorAttrs}${style}>${icon}${label}</label><section class="ep-notion-tabs__panel" id="${panelId}" role="region" aria-labelledby="${labelId}"${style}>${panel}</section>`;
      }).join("");
      const countStyle = ` style="--ep-notion-tab-count:${tabItems.length}"`;
      return `<fieldset${attrs} class="ep-notion-tabs"${countStyle}><legend class="ep-notion-tabs__legend">${esc(labels.tabs)}</legend>${controls}</fieldset>`;
    }
    case "table": {
      const caption = Array.isArray(data.caption) && data.caption.length
        ? `<caption>${safeInlineHtml(data.caption)}</caption>`
        : data.accessibility_label || block?.edgepress_accessible_name
          ? `<caption>${esc(data.accessibility_label || block.edgepress_accessible_name)}</caption>`
          : "";
      const rowMarkup = (row, rowIndex, isColumnHeader) => {
        const rowData = blockData(row);
        const cells = (rowData.cells || []).map((cell, cellIndex) => {
          const columnHeader = Boolean(isColumnHeader);
          const rowHeader = Boolean(data.has_row_header && cellIndex === 0 && !columnHeader);
          const tag = columnHeader || rowHeader ? "th" : "td";
          const scope = columnHeader ? ' scope="col"' : rowHeader ? ' scope="row"' : "";
          return `<${tag}${scope}>${safeInlineHtml(cell)}</${tag}>`;
        }).join("");
        return `<tr${row?.id ? ` data-notion-row-id="${esc(row.id)}"` : ""}>${cells}</tr>`;
      };
      const headerCount = data.has_column_header ? Math.min(1, children.length) : 0;
      const headerRows = children.slice(0, headerCount).map((row, index) => rowMarkup(row, index, true)).join("");
      const bodyRows = children.slice(headerCount).map((row, index) => rowMarkup(row, index + headerCount, false)).join("");
      return `<div${attrs} class="ep-notion-table-wrap"><table>${caption}${headerRows ? `<thead>${headerRows}</thead>` : ""}${bodyRows ? `<tbody>${bodyRows}</tbody>` : ""}</table></div>`;
    }
    case "table_row": {
      return `<div${attrs} class="ep-notion-table-row"><dl aria-label="${esc(labels.tableRow)}">${(data.cells || []).map((cell, index) => `<div><dt>${esc(labels.column)} ${index + 1}</dt><dd>${safeInlineHtml(cell)}</dd></div>`).join("")}</dl></div>`;
    }
    case "equation": return `<div${attrs} class="ep-notion-equation"><code>${esc(data.expression || "")}</code></div>`;
    case "table_of_contents": {
      if (!Array.isArray(context.toc) || !context.toc.length) return "";
      const entries = context.toc.map((item) => `<li data-level="${Math.max(2, Math.min(3, Number(item.level) || 2))}"><a href="#${esc(item.id)}">${esc(item.text)}</a></li>`).join("");
      return `<nav${attrs} class="ep-notion-toc" aria-label="${esc(labels.tableOfContents)}" data-notion-toc><ol>${entries}</ol></nav>`;
    }
    case "breadcrumb": return context.pageTitle ? `<nav${attrs} class="ep-notion-breadcrumb" aria-label="${esc(labels.breadcrumb)}"><ol><li><a href="/">${esc(labels.home)}</a></li><li aria-current="page">${esc(context.pageTitle)}</li></ol></nav>` : "";
    case "child_page": case "child_database": case "link_to_page": {
      const href = safeUrl(data.url || block?.url);
      const label = data.title || notionBlockText(block) || labels.reference;
      return `<div${attrs} class="ep-notion-reference">${href ? `<a href="${esc(href)}" rel="noopener noreferrer">${esc(label)}</a>` : esc(label)}</div>`;
    }
    case "meeting_notes": case "transcription": {
      const title = safeInlineHtml(data.title) || content || esc(labels.meetingNotes);
      return `<section${attrs} class="ep-notion-meeting-notes"><h3>${title}</h3>${childHtml()}</section>`;
    }
    case "embed": case "bookmark": case "link_preview": {
      const href = mediaUrl(data);
      const title = safeInlineHtml(data.caption) || esc(data.title || data.url || type);
      return `<figure${attrs} class="ep-notion-link">${href ? `<a href="${esc(href)}" rel="noopener noreferrer">${title}</a>` : title}${captionHtml(data, block)}</figure>`;
    }
    case "image": case "video": case "audio": case "pdf": case "file": {
      const href = mediaUrl(data);
      const caption = safeInlineHtml(data.caption) || esc(blockAccessibleName(data, block));
      const figureCaption = captionHtml(data, block);
      if (!href) return `<figure${attrs} class="ep-notion-media">${caption || esc(type)}${figureCaption}</figure>`;
      if (type === "image") {
        const decorative = data.edgepress_decorative === true || block?.edgepress_decorative === true;
        const alt = decorative ? "" : String(data.edgepress_alt || block?.edgepress_alt || notionRichTextPlain(data.caption) || "");
        const altAttribute = alt.trim() || decorative ? ` alt="${esc(alt)}"${decorative ? ' role="presentation"' : ""}` : "";
        return `<figure${attrs} class="ep-notion-media"><img src="${esc(href)}"${altAttribute} loading="lazy" decoding="async">${figureCaption}</figure>`;
      }
      const name = blockAccessibleName(data, block);
      const label = name ? ` aria-label="${esc(name)}"` : "";
      if (type === "video") return `<figure${attrs} class="ep-notion-media"><video controls preload="metadata" src="${esc(href)}"${label}></video>${figureCaption}</figure>`;
      if (type === "audio") return `<figure${attrs} class="ep-notion-media"><audio controls preload="metadata" src="${esc(href)}"${label}></audio>${figureCaption}</figure>`;
      return `<figure${attrs} class="ep-notion-media"><a href="${esc(href)}" rel="noopener noreferrer">${caption || esc(type)}</a>${figureCaption}</figure>`;
    }
    case "unsupported": return `<aside${attrs} class="ep-notion-unsupported"><code>${esc(String(block?.type || "unknown"))}</code><pre>${esc(JSON.stringify(block, null, 2))}</pre></aside>`;
    default: return `<aside${attrs} class="ep-notion-unsupported"><code>${esc(String(block?.type || type))}</code><pre>${esc(JSON.stringify(block, null, 2))}</pre></aside>`;
  }
}

export function renderNotionBlocks(blocks, context = {}) {
  const source = Array.isArray(blocks) ? blocks : [];
  const output = [];
  for (let index = 0; index < source.length; index++) {
    const type = notionBlockType(source[index]);
    if (type === "bulleted_list_item" || type === "numbered_list_item") {
      const ordered = type === "numbered_list_item";
      const tag = ordered ? "ol" : "ul";
      const items = [];
      while (index < source.length && (notionBlockType(source[index]) === "numbered_list_item") === ordered && ["numbered_list_item", "bulleted_list_item"].includes(notionBlockType(source[index]))) {
        items.push(renderBlock(source[index], context));
        index++;
      }
      index--;
      output.push(`<${tag}>${items.join("")}</${tag}>`);
    } else if (type === "table") {
      output.push(renderBlock(source[index], context));
    } else if (type === "table_row") {
      const rows = [];
      while (index < source.length && notionBlockType(source[index]) === "table_row") { rows.push(renderBlock(source[index], context)); index++; }
      index--;
      output.push(`<div class="ep-notion-table-rows">${rows.join("")}</div>`);
    } else output.push(renderBlock(source[index], context));
  }
  return output.join("\n");
}

function escapeMarkdown(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/([\\`*_{}\[\]()#+.!|>~-])/g, "\\$1");
}
function notionMarkdownColor(value) {
  const color = String(value || "default");
  const normalized = color.endsWith("_background") ? `${color.slice(0, -11)}_bg` : color;
  const allowed = new Set(["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"]);
  if (allowed.has(normalized)) return normalized;
  if (normalized.endsWith("_bg") && allowed.has(normalized.slice(0, -3))) return normalized;
  return "default";
}

function markdownUrl(value) {
  const url = safeUrl(value);
  return url ? encodeURI(url).replace(/[()]/g, (char) => encodeURIComponent(char)) : "";
}

function notionMentionUrl(item) {
  const mention = item?.mention;
  if (!mention || typeof mention !== "object") return "";
  if (mention.user?.id) return `user://${mention.user.id}`;
  if (mention.agent?.id) return `agent://${mention.agent.id}`;
  if (mention.group?.id) return `group://${mention.group.id}`;
  if (mention.data_source?.id) return `collection://${mention.data_source.id}`;
  if (mention.database?.id) return `collection://${mention.database.id}`;
  if (mention.page?.id) return `https://www.notion.so/${String(mention.page.id).replace(/-/g, "")}`;
  return "";
}

function richTextMarkdown(richText) {
  if (!Array.isArray(richText)) return escapeMarkdown(richText || "");
  return richText.map((item) => {
    if (typeof item === "string") return escapeMarkdown(item);
    let text = escapeMarkdown(item?.plain_text ?? item?.text?.content ?? item?.mention?.page?.id ?? item?.mention?.user?.name ?? item?.equation?.expression ?? "");
    const a = item?.annotations || {};
    if (a.code) text = `\`${text}\``;
    if (a.bold) text = `<b>${text}</b>`;
    if (a.italic) text = `<i>${text}</i>`;
    if (a.strikethrough) text = `<s>${text}</s>`;
    if (a.underline) text = `<u>${text}</u>`;
    const mentionUrl = notionMentionUrl(item);
    if (mentionUrl) text = `<mention url="${esc(mentionUrl)}">${text}</mention>`;
    else {
      const href = markdownUrl(item?.href || item?.text?.link?.url);
      if (href) text = `[${text}](${href})`;
    }
    if (a.color && a.color !== "default") text = `<span color="${notionMarkdownColor(a.color)}">${text}</span>`;
    return text;
  }).join("");
}

function fenceFor(text) {
  const runs = String(text).match(/`+/g) || [];
  return "`".repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

function mediaMarkdown(block, type) {
  const data = blockData(block), url = mediaUrl(data), caption = notionRichTextPlain(data.caption) || type;
  if (!url) return `<div data-notion-type="${type}" data-notion-id="${esc(block?.id || "")}">${escapeMarkdown(caption)}</div>`;
  return type === "image" ? `![${escapeMarkdown(caption)}](${url})` : `[${escapeMarkdown(caption)}](${url})`;
}

function indentMarkdown(value, spaces) {
  const prefix = " ".repeat(Math.max(0, spaces));
  return String(value).split("\n").map((line) => `${prefix}${line}`).join("\n");
}

function markdownBlocks(blocks, depth = 0, nested = false) {
  const source = Array.isArray(blocks) ? blocks : [];
  const output = [];
  for (let index = 0; index < source.length; index++) {
    const type = notionBlockType(source[index]);
    if (type === "tab") {
      const items = notionBlockChildren(source[index]).filter((item) => notionBlockType(item) === "paragraph");
      if (items.length) {
        const tabTags = items.map((item) => {
          const itemData = blockData(item);
          const title = richTextMarkdown(itemData.rich_text) || escapeMarkdown(itemData.title || "Tab");
          const icon = itemData.icon?.emoji ? ` icon="${esc(itemData.icon.emoji)}"` : "";
          const color = itemData.color && itemData.color !== "default" ? ` color="${notionMarkdownColor(itemData.color)}"` : "";
          const body = markdownBlocks(notionBlockChildren(item), depth + 1, true);
          return `<tab${icon}${color}>${[title, body].filter(Boolean).join("\n\n")}</tab>`;
        });
        output.push(`<tabs>\n${tabTags.join("\n")}\n</tabs>`);
        continue;
      }
      const tabs = [];
      while (index < source.length && notionBlockType(source[index]) === "tab") {
        const data = blockData(source[index]);
        const title = (Array.isArray(data.title) ? notionRichTextPlain(data.title) : String(data.title || "")) || notionRichTextPlain(data.rich_text) || "";
        const icon = data.icon?.emoji ? ` icon="${esc(data.icon.emoji)}"` : "";
        const color = data.color && data.color !== "default" ? ` color="${notionMarkdownColor(data.color)}"` : "";
        const body = [escapeMarkdown(title), markdownBlocks(notionBlockChildren(source[index]), depth + 1, true)].filter(Boolean).join("\n\n");
        tabs.push(`<tab${icon}${color}>${body}</tab>`);
        index++;
      }
      index--;
      output.push(`<tabs>\n${tabs.join("\n")}\n</tabs>`);
    } else if (type === "bulleted_list_item" || type === "numbered_list_item") {
      const ordered = type === "numbered_list_item";
      const group = [];
      while (index < source.length && notionBlockType(source[index]) === type) group.push(source[index++]);
      index--;
      const details = group.map((block) => {
        const data = blockData(block);
        const children = markdownBlocks(notionBlockChildren(block), depth + 1, true);
        return { data, text: richTextMarkdown(data.rich_text), children, color: data.color && data.color !== "default" ? notionMarkdownColor(data.color) : "" };
      });
      const hasBlockFeatures = details.some((item) => item.color || item.children || /^\s|\s$/.test(notionRichTextPlain(item.data.rich_text)));
      if (hasBlockFeatures) {
        const tag = ordered ? "ol" : "ul";
        const typeAttribute = ordered ? ' type="1"' : "";
        output.push(`<${tag}${typeAttribute}>${details.map((item) => `<li${item.color ? ` color="${item.color}"` : ""}>${item.text}${item.children ? `\n${item.children}` : ""}</li>`).join("\n")}</${tag}>`);
      } else {
        const marker = ordered ? "1." : "-";
        const pad = "  ".repeat(Math.min(depth, 8));
        output.push(details.map((item) => `${pad}${marker} ${item.text}${item.children ? `\n${indentMarkdown(item.children, pad.length + 2)}` : ""}`).join("\n"));
      }
    } else output.push(markdownBlock(source[index], depth, nested));
  }
  return output.filter(Boolean).join("\n\n");
}

function markdownBlock(block, depth = 0, nested = false) {
  const type = notionBlockType(block), data = blockData(block), text = richTextMarkdown(data.rich_text);
  const children = markdownBlocks(notionBlockChildren(block), depth + 1, true);
  const indent = "  ".repeat(Math.min(depth, 8));
  const colorName = data.color && data.color !== "default" ? notionMarkdownColor(data.color) : "";
  const color = colorName && colorName !== "default" ? ` color="${colorName}"` : "";
  const wrapped = (tag, attrs = "", body = text) => `<${tag}${attrs}>${body}</${tag}>`;
  let output = "";
  if (/^heading_[1-4]$/.test(type)) {
    const heading = Number(type.slice(-1));
    output = data.is_toggleable || children
      ? wrapped("toggle", ` heading="h${heading}"${color}`, [text, children].filter(Boolean).join("\n\n"))
      : color ? wrapped(`h${heading}`, color) : `${"#".repeat(heading)} ${text}`;
  }
  else if (type === "paragraph") output = color || children ? wrapped("p", color, [text, children].filter(Boolean).join("\n\n")) : text || "<p />";
  else if (type === "bulleted_list_item") output = wrapped("li", color, [text, children].filter(Boolean).join("\n\n"));
  else if (type === "numbered_list_item") output = wrapped("li", color, [text, children].filter(Boolean).join("\n\n"));
  else if (type === "to_do") output = `${indent}- [${data.checked ? "x" : " "}] ${text}`;
  else if (type === "quote") output = color || children ? wrapped("quote", color, [text, children].filter(Boolean).join("\n\n")) : text.split("\n").map((line) => `> ${line}`).join("\n");
  else if (type === "callout") output = wrapped("callout", `${data.icon?.emoji ? ` icon="${esc(data.icon.emoji)}"` : ""}${color}`, [text, children].filter(Boolean).join("\n\n"));
  else if (type === "code") {
    const value = notionRichTextPlain(data.rich_text) || data.text || "";
    const language = String(data.language || "").trim().replace(/[^a-z0-9_+#.-]/gi, "");
    const fence = fenceFor(value);
    output = `${fence}${language && language !== "plaintext" ? language : ""}\n${value}\n${fence}`;
  }
  else if (type === "divider") output = "---";
  else if (type === "equation") output = `$$\n${data.expression || ""}\n$$`;
  else if (type === "toggle") output = wrapped("toggle", color, [text, children].filter(Boolean).join("\n\n"));
  else if (type === "table") {
    const rows = notionBlockChildren(block).map((row) => (blockData(row).cells || []).map((cell) => richTextMarkdown(cell).replace(/\|/g, "\\|")).join(" | "));
    if (!rows.length) output = "";
    else {
      const width = Math.max(...rows.map((row) => row.split(" | ").length));
      const header = rows[0].split(" | ");
      const needsTableTags = Boolean(data.has_row_header || color || notionBlockChildren(block).some((row) => blockData(row).color && blockData(row).color !== "default"));
      if (needsTableTags) {
        const attrs = `${data.has_column_header ? ' header-row="true"' : ' header-row="false"'}${data.has_row_header ? ' header-column="true"' : ' header-column="false"'}${color}`;
        output = `<table${attrs}>${notionBlockChildren(block).map((row, rowIndex) => {
          const rowData = blockData(row);
          const rowColor = rowData.color && rowData.color !== "default" ? ` color="${notionMarkdownColor(rowData.color)}"` : "";
          const cellTag = data.has_column_header && rowIndex === 0 ? "th" : data.has_row_header ? "th" : "td";
          return `<tr${rowColor}>${(rowData.cells || []).map((cell) => `<${cellTag}>${richTextMarkdown(cell)}</${cellTag}>`).join("")}</tr>`;
        }).join("")}</table>`;
      } else if (data.has_column_header) {
        output = [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...rows.slice(1).map((row) => `| ${row} |`)].join("\n");
      } else {
        output = `<table header-row="false">${rows.map((row) => `<tr>${row.split(" | ").slice(0, width).map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</table>`;
      }
    }
  }
  else if (type === "table_row") output = `<table><tr>${(data.cells || []).map((cell) => `<td>${richTextMarkdown(cell)}</td>`).join("")}</tr></table>`;
  else if (type === "column_list") output = `<columns>${children}</columns>`;
  else if (type === "column") output = `<column${data.width_ratio ? ` ratio="${Math.round(Number(data.width_ratio) * 100)}"` : ""}>${children}</column>`;
  else if (type === "tab") output = `<tab>${[text || notionRichTextPlain(data.title), children].filter(Boolean).join("\n\n")}</tab>`;
  else if (type === "template") output = wrapped("toggle", color, [text || escapeMarkdown(data.title || ""), children].filter(Boolean).join("\n\n"));
  else if (type === "synced_block") {
    const url = markdownUrl(data.synced_from?.block_id ? data.synced_from.url : data.url);
    output = data.synced_from ? url ? `<synced-block-reference url="${esc(url)}"></synced-block-reference>` : "[Synced block reference: source URL unavailable]" : `<synced-block>${children}</synced-block>`;
  }
  else if (type === "meeting_notes" || type === "transcription") {
    const title = Array.isArray(data.title) ? richTextMarkdown(data.title) : escapeMarkdown(data.title || "");
    const attendees = Array.isArray(data.attendees) ? data.attendees : Array.isArray(data.calendar_event?.attendees) ? data.calendar_event.attendees : [];
    const attendeeIds = attendees.map((person) => typeof person === "string" ? person : String(person?.id || person?.user_id || "")).filter(Boolean);
    const viewUrl = markdownUrl(data.view_url || block?.url);
    const attributes = [attendeeIds.length ? ` attendees="${esc(attendeeIds.map((id) => `user://${id}`).join(","))}"` : "", viewUrl ? ` view-url="${esc(viewUrl)}"` : "", type === "transcription" || data.legacy ? ' legacy="true"' : ""].join("");
    const sectionText = (value) => Array.isArray(value) ? richTextMarkdown(value) : value && typeof value === "object" && Array.isArray(value.rich_text) ? richTextMarkdown(value.rich_text) : typeof value === "string" ? escapeMarkdown(value) : "";
    const sections = [data.notes ? `<meeting-notes-section-notes>${sectionText(data.notes)}</meeting-notes-section-notes>` : "", data.summary ? `<meeting-notes-section-summary>${sectionText(data.summary)}</meeting-notes-section-summary>` : "", children].filter(Boolean).join("");
    output = `<meeting-notes${attributes}>${title}${sections}</meeting-notes>`;
  }
  else if (type === "table_of_contents") output = "<table-of-contents />";
  else if (type === "breadcrumb") output = "";
  else if (type === "child_page") { const url = safeUrl(data.url || block.url); output = `<page${url ? ` url="${esc(url)}"` : ""}>${escapeMarkdown(data.title || "")}</page>`; }
  else if (type === "child_database") { const url = safeUrl(data.url || block.url); output = `<database${url ? ` url="${esc(url)}"` : ""}>${escapeMarkdown(data.title || "")}</database>`; }
  else if (type === "link_to_page") { const url = markdownUrl(data.url || block.url); const label = escapeMarkdown(data.title || notionBlockText(block)); output = url ? `[${label}](${url})` : label; }
  else if (type === "image") { const url = markdownUrl(mediaUrl(data)); output = url ? `![${escapeMarkdown(notionRichTextPlain(data.caption))}](${url})` : ""; }
  else if (MEDIA_TYPES.has(type)) {
    const source = markdownUrl(data?.external?.url || data?.url || data?.source || data?.file?.url);
    const fileUrl = markdownUrl(data?.file?.url || data?.url);
    output = source ? wrapped(type, ` source="${esc(source)}"${type === "file" && fileUrl ? ` url="${esc(fileUrl)}"` : ""}`, escapeMarkdown(notionRichTextPlain(data.caption))) : "";
  }
  else if (type === "link_preview") { const href = markdownUrl(mediaUrl(data)); output = href ? `[${escapeMarkdown(notionRichTextPlain(data.caption) || href)}](${href})` : ""; }
  else if (type === "embed" || type === "bookmark") { const href = markdownUrl(mediaUrl(data)); output = href ? wrapped(type, ` source="${esc(href)}"`, escapeMarkdown(notionRichTextPlain(data.caption) || href)) : ""; }
  else if (type === "unsupported") output = `\`\`\`json\n${JSON.stringify(block, null, 2)}\n\`\`\``;
  else output = `\`\`\`json\n${JSON.stringify(block, null, 2)}\n\`\`\``;
  const ownsChildren = ["toggle", "table", "column_list", "column", "tab", "template", "synced_block", "meeting_notes", "transcription", "callout", "heading_1", "heading_2", "heading_3", "heading_4"].includes(type);
  return [output, children && !ownsChildren ? children : ""].filter(Boolean).join("\n\n");
}

/**
 * Emit a Notion-flavored Markdown view. The adjacent JSON sidecar remains the
 * lossless source for API-only fields, object metadata, and unknown values.
 */
export function notionBlocksToMarkdown(blocks) {
  return `${markdownBlocks(blocks).trim()}\n`;
}

