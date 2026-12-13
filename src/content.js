import { parseMarkdownDirective, parseMarkdownDirectiveClose, findMarkdownDirectiveEnd, renderMarkdownLayout, markdownLayoutNames } from "./markdown-layouts.js";

/**
 * 受控并发执行池 & 轻量内容解析工具（零依赖）
 * - mapPool: 限制同时打开的文件描述符数量，防止 EMFILE 与内存峰值抖动
 * - parseFrontmatter: 零依赖解析 YAML Frontmatter (title, date, tags, category, summary, draft, layout)
 * - renderMarkdown: 零依赖高性能 Markdown -> HTML 渲染器（带自动 TOC 目录提取与安全转义）
 */

export async function mapPool(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency || 8, items.length || 1));
  const results = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, run));
  return results;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeObjectKey(key) {
  return !["__proto__", "prototype", "constructor"].includes(String(key).toLowerCase());
}

export function parseFrontmatter(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  if (!text.startsWith("---\n")) {
    return { data: {}, body: text };
  }
  const closing = /\n---(?=\n|$)/.exec(text.slice(4));
  if (!closing) {
    return { data: {}, body: text };
  }

  const endIdx = closing.index + 4;
  const yamlBlock = text.slice(4, endIdx);
  const bodyStart = endIdx + 4 + (text[endIdx + 4] === "\n" ? 1 : 0);
  const body = text.slice(bodyStart);
  return { data: parseYaml(yamlBlock), body };
}

function stripYamlComment(line) {
  let quote = "";
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quote === '"' && char === "\\") { index++; continue; }
    if (quote === "'" && char === "'" && line[index + 1] === "'") { index++; continue; }
    if (quote && char === quote) { quote = ""; continue; }
    if (!quote && (char === '"' || char === "'")) { quote = char; continue; }
    if (!quote && char === "#" && (index === 0 || /\s/.test(line[index - 1]))) return line.slice(0, index).trimEnd();
  }
  return line.trimEnd();
}

function splitYamlFlow(source) {
  const values = [];
  let start = 0;
  let quote = "";
  let depth = 0;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quote === '"' && char === "\\") { index++; continue; }
    if (quote === "'" && char === "'" && source[index + 1] === "'") { index++; continue; }
    if (quote && char === quote) { quote = ""; continue; }
    if (!quote && (char === '"' || char === "'")) { quote = char; continue; }
    if (!quote && (char === "[" || char === "{")) depth++;
    if (!quote && (char === "]" || char === "}")) depth--;
    if (!quote && depth === 0 && char === ",") { values.push(source.slice(start, index).trim()); start = index + 1; }
  }
  if (source.slice(start).trim()) values.push(source.slice(start).trim());
  return values;
}

function parseYamlScalar(source, lineNumber) {
  const value = String(source).trim();
  if (!value) return "";
  if (/^[&*!]|^(?:<<\s*:|\|$|>$)/.test(value)) throw new Error(`Unsupported YAML feature on line ${lineNumber}`);
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value); } catch { throw new Error(`Invalid quoted YAML string on line ${lineNumber}`); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value.startsWith("[") && value.endsWith("]")) return splitYamlFlow(value.slice(1, -1)).map((item) => parseYamlScalar(item, lineNumber));
  if (value.startsWith("{") && value.endsWith("}")) {
    try { return JSON.parse(value); } catch {
      const object = {};
      for (const entry of splitYamlFlow(value.slice(1, -1))) {
        const pair = /^([^:]+):\s*(.*)$/.exec(entry);
        if (!pair) throw new Error(`Invalid YAML flow object on line ${lineNumber}`);
        const key = String(parseYamlScalar(pair[1], lineNumber));
        if (!safeObjectKey(key)) throw new Error(`Unsafe YAML key on line ${lineNumber}`);
        object[key] = parseYamlScalar(pair[2], lineNumber);
      }
      return object;
    }
  }
  if (/^(?:true|false)$/i.test(value)) return value.toLowerCase() === "true";
  if (/^(?:null|~)$/i.test(value)) return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

/** Parse the safe YAML subset used by frontmatter, block properties and content/data. */
export function parseYaml(source) {
  const rows = String(source || "").replace(/\r\n?/g, "\n").split("\n").map((raw, index) => {
    if (/\t/.test(raw.match(/^\s*/)?.[0] || "")) throw new Error(`Tabs are not allowed for YAML indentation on line ${index + 1}`);
    const clean = stripYamlComment(raw);
    return { indent: clean.match(/^ */)[0].length, text: clean.trim(), line: index + 1 };
  }).filter((row) => row.text);
  if (!rows.length) return {};
  const pairFrom = (text, line) => {
    const match = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*:\s*(.*)$/.exec(text);
    if (!match) throw new Error(`Invalid YAML mapping on line ${line}`);
    if (!safeObjectKey(match[1])) throw new Error(`Unsafe YAML key on line ${line}`);
    return [match[1], match[2]];
  };
  const parseNode = (start, indent) => {
    const sequence = /^-(?:\s|$)/.test(rows[start]?.text || "");
    const value = sequence ? [] : {};
    let index = start;
    const assign = (target, key, rawValue, row, nextIndex) => {
      let parsed;
      if (rawValue) parsed = parseYamlScalar(rawValue, row.line);
      else if (nextIndex < rows.length && rows[nextIndex].indent > row.indent) {
        [parsed, nextIndex] = parseNode(nextIndex, rows[nextIndex].indent);
      } else parsed = null;
      if (Object.hasOwn(target, key)) throw new Error(`Duplicate YAML key "${key}" on line ${row.line}`);
      target[key] = parsed;
      return nextIndex;
    };
    while (index < rows.length && rows[index].indent === indent) {
      const row = rows[index];
      if (sequence) {
        if (!/^-(?:\s|$)/.test(row.text)) break;
        const itemText = row.text.replace(/^-\s*/, "");
        index++;
        if (!itemText) {
          if (index >= rows.length || rows[index].indent <= indent) { value.push(null); continue; }
          const [item, nextIndex] = parseNode(index, rows[index].indent);
          value.push(item); index = nextIndex; continue;
        }
        if (/^[A-Za-z_][A-Za-z0-9_.-]*\s*:/.test(itemText)) {
          const item = {};
          const [key, rawValue] = pairFrom(itemText, row.line);
          index = assign(item, key, rawValue, row, index);
          if (index < rows.length && rows[index].indent > indent) {
            const [continuation, nextIndex] = parseNode(index, rows[index].indent);
            if (!continuation || typeof continuation !== "object" || Array.isArray(continuation)) throw new Error(`Invalid YAML sequence item on line ${row.line}`);
            for (const [extraKey, extraValue] of Object.entries(continuation)) {
              if (Object.hasOwn(item, extraKey)) throw new Error(`Duplicate YAML key "${extraKey}" on line ${row.line}`);
              item[extraKey] = extraValue;
            }
            index = nextIndex;
          }
          value.push(item);
        } else {
          value.push(parseYamlScalar(itemText, row.line));
          if (index < rows.length && rows[index].indent > indent) throw new Error(`Invalid YAML continuation on line ${rows[index].line}`);
        }
      } else {
        if (/^-\s/.test(row.text)) break;
        const [key, rawValue] = pairFrom(row.text, row.line);
        index++;
        index = assign(value, key, rawValue, row, index);
      }
    }
    return [value, index];
  };
  if (rows[0].indent !== 0) throw new Error(`YAML root must start at column one (line ${rows[0].line})`);
  const [data, end] = parseNode(0, 0);
  if (end !== rows.length || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`YAML root must be a mapping near line ${rows[end]?.line || rows.at(-1).line}`);
  }
  return data;
}

function slugifyHeading(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .slice(0, 64) || "section";
}

function renderInline(text, options = {}) {
  // 1. 提取行内代码防二次解析
  const codes = [];
  let out = escapeHtml(text).replace(/`([^`]+)`/g, (_, code) => {
    const id = codes.push(`<code>${code}</code>`) - 1;
    return `\u0000CODE${id}\u0000`;
  });

  // 2. 图片 ![alt](url)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => {
    const decodedSrc = decodeEscapedInline(src);
    const safeSrc = /^(?:https?:\/\/|\/|\.\/|\.\.\/)/i.test(decodedSrc) ? decodedSrc : "#";
    return `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(decodeEscapedInline(alt))}" loading="lazy" decoding="async">`;
  });

  out = out.replace(/:button\[([^\]]+)\]\(([^)\s]+)\)(?:\{variant=(primary|secondary)\})?:/g, (_, label, href, variant = "primary") => {
    const decodedHref = decodeEscapedInline(href);
    const safeHref = /^(?:https?:\/\/|\/|#|mailto:|tel:|\.\/|\.\.\/)/i.test(decodedHref) ? decodedHref : "#";
    const external = /^https?:\/\//i.test(safeHref);
    return `<a class="ep-button ep-button--${variant}" href="${escapeHtml(safeHref)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>`;
  });

  out = out.replace(/:icon\[([a-z0-9-]{1,48})\]:/gi, (_, name) => `<span class="ep-icon ti ti-${name.toLowerCase()}" data-ep-icon="${name.toLowerCase()}" aria-hidden="true"></span>`);
  out = out.replace(/:badge\[([^\]]+)\](?:\{tone=(brand|neutral|success|warning|danger)\})?:/g, (_, label, tone = "neutral") => `<span class="ep-badge ep-badge--${tone}">${label}</span>`);
  out = out.replace(/:kbd\[([^\]]+)\]:/g, (_, value) => `<kbd>${value}</kbd>`);
  out = out.replace(/:num\[([^\]]+)\]:/g, (_, value) => `<code class="ep-number">${value}</code>`);

  for (const [name, definition] of Object.entries(options.inlineRenderers || {})) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(name)) throw new Error(`Invalid inline extension name: ${name}`);
    const pattern = definition instanceof RegExp ? definition : definition?.pattern;
    const render = typeof definition === "function" ? definition : definition?.render;
    if (!(pattern instanceof RegExp) || typeof render !== "function") throw new Error(`Inline extension "${name}" needs a RegExp pattern and render function`);
    out = out.replace(pattern, (...args) => {
      const result = render(...args.slice(1, -2), args[0], { escapeHtml });
      if (result && typeof result.then === "function") throw new Error(`Inline extension must be synchronous: ${name}`);
      if (typeof result !== "string") throw new Error(`Inline extension must return a string: ${name}`);
      return result;
    });
  }

  // 3. 链接 [label](url)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const decodedHref = decodeEscapedInline(href);
    const safeHref = /^(?:https?:\/\/|\/|#|mailto:|tel:|\.\/|\.\.\/)/i.test(decodedHref) ? decodedHref : "#";
    const isExt = /^https?:\/\//i.test(safeHref);
    return `<a href="${escapeHtml(safeHref)}"${isExt ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>`;
  });

  // 4. 粗体 / 斜体 / 删除线
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  // 5. 还原行内代码
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, id) => codes[Number(id)]);
  return out;
}

function decodeEscapedInline(value) {
  return String(value).replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}

export function renderMarkdown(markdown, options = {}) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  const toc = [];
  const headingIds = options.headingIds instanceof Map ? options.headingIds : new Map();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 空行
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code blocks accept both CommonMark fence markers.
    const fenceOpen = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fenceOpen) {
      const start = i;
      const marker = fenceOpen[1][0];
      const width = fenceOpen[1].length;
      const lang = fenceOpen[2].trim();
      const buf = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s{0,3}${marker === "`" ? "`" : "~"}{${width},}\\s*$`).test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      if (i >= lines.length) throw new Error(`Unclosed Markdown code fence on line ${start + 1}`);
      i++;
      const langAttr = lang ? ` class="language-${escapeHtml(lang)}" data-lang="${escapeHtml(lang)}"` : "";
      const copyControl = options.copyCode === false ? "" : `<button type="button" class="ep-code-copy" data-copy-code aria-label="Copy code"><span class="ep-icon ti ti-copy" data-ep-icon="copy" aria-hidden="true"></span></button>`;
      const source = buf.join("\n");
      const highlighted = typeof options.highlight === "function" ? options.highlight(source, lang || "text", options.highlightContext || {}) : null;
      if (highlighted && typeof highlighted.then === "function") throw new Error("Markdown highlighter must be synchronous");
      const codeHtml = highlighted == null ? escapeHtml(source) : String(highlighted);
      html.push(
        `<div class="ep-code-block"><div class="ep-code-bar"><span class="ep-code-lang">${escapeHtml(lang || "text")}</span>${copyControl}</div><pre><code${langAttr}>${codeHtml}</code></pre></div>`
      );
      continue;
    }

    // Layout directives keep their content as ordinary Markdown while giving
    // themes a stable, responsive wrapper for common page compositions.
      const directive = parseMarkdownDirective(line.trim());
      const directiveClose = parseMarkdownDirectiveClose(line.trim());
      if (directiveClose) throw new Error(`Unexpected Markdown block close on line ${i + 1}`);
    if (directive) {
      const name = directive.name;
      const themeBlocks = options.themeBlocks || {};
      if (!markdownLayoutNames.has(name) && !Object.hasOwn(themeBlocks, name) && !Object.hasOwn(options.blockRenderers || {}, name)) throw new Error(`Unknown Markdown layout "${name}" on line ${i + 1}`);
      const start = i;
      const end = findMarkdownDirectiveEnd(lines, i, directive);
      if (end >= lines.length) throw new Error(`Markdown layout "${name}" opened on line ${start + 1} has no matching closing fence`);
      if (end < 0) throw new Error(`Markdown layout "${name}" opened on line ${start + 1} has no matching closing fence`);
      const source = lines.slice(start + 1, end).join("\n");
      const yaml = parseFrontmatter(source);
      const attrs = { ...yaml.data, ...directive.attrs };
      for (const [key, value] of Object.entries(attrs)) {
        if (!/^[a-z][a-z0-9_-]{0,47}$/i.test(key) || /^on/i.test(key) || !safeObjectKey(key)) throw new Error(`Unsafe Markdown block property: ${key}`);
        const validate = (item, depth = 0) => {
          if (depth > 6) throw new Error(`Markdown block property "${key}" exceeds six levels`);
          if (item === null || ["string", "number", "boolean"].includes(typeof item)) return;
          if (Array.isArray(item)) { for (const child of item) validate(child, depth + 1); return; }
          if (item && typeof item === "object") {
            for (const [childKey, child] of Object.entries(item)) {
              if (!/^[a-z][a-z0-9_-]{0,47}$/i.test(childKey) || /^on/i.test(childKey) || !safeObjectKey(childKey)) throw new Error(`Unsafe Markdown block property: ${childKey}`);
              if (/^(?:href|src|url|endpoint|apiBase)$/i.test(childKey) && child != null && !/^(?:https?:\/\/|\/|\.\/|\.\.\/|#|mailto:|tel:)/i.test(String(child))) throw new Error(`Unsafe URL in Markdown block property: ${childKey}`);
              validate(child, depth + 1);
            }
            return;
          }
          throw new Error(`Markdown block property "${key}" has an unsupported value`);
        };
        validate(value);
      }
      const contentSource = source.startsWith("---\n") && yaml.body !== source ? yaml.body : source;
      const renderPart = (value, layoutMode = "") => {
        const rendered = renderMarkdown(value, { ...options, headingIds, layoutMode });
        toc.push(...rendered.toc);
        return rendered.html;
      };
      const items = typeof options.resolveBlockItems === "function" ? options.resolveBlockItems(name, attrs, contentSource) : [];
      html.push(renderMarkdownLayout({ name, attrs, source: contentSource, renderPart, themeBlocks, items, blockRenderers: options.blockRenderers, renderBlock: options.renderBlock }));
      i = end + 1;
      continue;
    }

    // 标题 #..####
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingSource = headingMatch[2].trim();
      const explicitHeading = /^(.*?)\s+\{#([A-Za-z][A-Za-z0-9_-]{0,63})\}$/.exec(headingSource);
      const rawTitle = (explicitHeading ? explicitHeading[1] : headingSource).trim();
      const baseId = explicitHeading?.[2] || slugifyHeading(rawTitle);
      const occurrence = headingIds.get(baseId) || 0;
      headingIds.set(baseId, occurrence + 1);
      const id = occurrence ? `${baseId}-${occurrence + 1}` : baseId;
      if (level >= 2 && level <= 3) {
        toc.push({ level, id, text: rawTitle.replace(/[*`]/g, "") });
      }
      html.push(`<h${level} id="${id}">${renderInline(rawTitle, options)}</h${level}>`);
      i++;
      continue;
    }

    // 引用 >
    if (line.trim().startsWith("> ")) {
      const start = i;
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        buf.push(lines[i].trim().slice(2));
        i++;
      }
      const callout = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(buf[0] || "");
      if (callout) {
        const tone = callout[1].toLowerCase();
        const body = [callout[2], ...buf.slice(1)].filter(Boolean).join(" ");
        html.push(`<aside class="ep-callout ep-callout--${tone}" role="note"><p>${renderInline(body, options)}</p></aside>`);
      } else {
        html.push(`<blockquote><p>${renderInline(buf.join(" "), options)}</p></blockquote>`);
      }
      continue;
    }

    // Markdown 表格
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const start = i;
      const parseRow = (row) =>
        row
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2; // skip header & separator
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${renderInline(h, options)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c, options)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      const tableLayoutClass = options.layoutMode === "metrics" ? " ep-layout-table--metrics" : "";
      html.push(`<div class="ep-table-wrap"><table class="ep-table${tableLayoutClass}">${thead}${tbody}</table></div>`);
      continue;
    }

    // 无序列表 - / *
    if (/^\s*[-*]\s+/.test(line)) {
      const start = i;
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*[-*]\s+/, "");
        const task = /^\[([ xX])\]\s+(.*)$/.exec(content);
        if (task) {
          items.push(`<li class="ep-task-item${task[1].toLowerCase() === "x" ? " is-complete" : ""}"><span class="ep-task-box" aria-hidden="true">${task[1].toLowerCase() === "x" ? "✓" : ""}</span><span>${renderInline(task[2], options)}</span></li>`);
        } else {
          items.push(`<li>${renderInline(content, options)}</li>`);
        }
        i++;
      }
      const isTaskList = items.some((item) => item.includes("ep-task-item"));
      const cardLayout = options.layoutMode === "cards" || options.layoutMode === "bento" || options.layoutMode === "tiles";
      const listClass = isTaskList ? "ep-task-list" : cardLayout
        ? options.layoutMode === "bento" ? "ep-layout-list ep-layout-list--cards ep-layout-list--bento" : `ep-layout-list ep-layout-list--${options.layoutMode}`
        : options.layoutMode === "links" ? "ep-layout-list ep-layout-list--links" : "";
      const cardItems = !isTaskList && cardLayout
        ? items.map((item) => item.replace(/^<li>/, '<li class="ep-layout-card">'))
        : items;
      html.push(`<ul${listClass ? ` class="${listClass}"` : ""}>${cardItems.join("")}</ul>`);
      continue;
    }

    // 有序列表 1.
    if (/^\s*\d+\.\s+/.test(line)) {
      const start = i;
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""), options)}</li>`);
        i++;
      }
      const numberedLayout = options.layoutMode === "steps" || options.layoutMode === "timeline";
      const listClass = numberedLayout ? ` class="ep-layout-list ep-layout-list--${options.layoutMode}"` : "";
      const stepItems = numberedLayout ? items.map((item) => item.replace(/^<li>/, '<li class="ep-layout-step">')) : items;
      html.push(`<ol${listClass}>${stepItems.join("")}</ol>`);
      continue;
    }

    // 普通段落
    const start = i;
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s{0,3}(?:`{3,}|~{3,})/.test(lines[i]) &&
      !parseMarkdownDirective(lines[i].trim()) &&
      !parseMarkdownDirectiveClose(lines[i].trim()) &&
      !/^:{3,}\s*$/.test(lines[i].trim()) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith("> ") &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push({ text: lines[i].trim(), hardBreak: / {2,}$/.test(lines[i]) });
      i++;
    }
    const paragraphHtml = para.reduce((output, line, index) => {
      if (index) output += para[index - 1].hardBreak ? "" : " ";
      output += renderInline(line.text, options);
      if (index < para.length - 1 && line.hardBreak) output += "<br>";
      return output;
    }, "");
    html.push(`<p>${paragraphHtml}</p>`);
  }

  return { html: html.join("\n"), toc };
}

/** Split a Markdown page into layout slots declared by top-level @section markers. */
export function splitMarkdownSections(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const sections = {};
  let active = "body";
  let start = 0;
  const stack = [];
  let fence = "";
  let fenceWidth = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const code = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (code) {
      if (!fence) { fence = code[1][0]; fenceWidth = code[1].length; }
      else if (code[1][0] === fence && code[1].length >= fenceWidth) { fence = ""; fenceWidth = 0; }
      continue;
    }
    if (fence) continue;
    const marker = !stack.length && /^@section\s+([a-z][a-z0-9_-]{0,39})\s*$/.exec(line.trim());
    if (marker) {
      sections[active] = lines.slice(start, index).join("\n");
      active = marker[1];
      start = index + 1;
      continue;
    }
    const close = parseMarkdownDirectiveClose(line.trim());
    if (close || /^:{3,}\s*$/.test(line.trim())) { if (stack.length) stack.pop(); continue; }
    const open = parseMarkdownDirective(line.trim());
    if (open) stack.push(open.name);
  }
  sections[active] = lines.slice(start).join("\n");
  return Object.keys(sections).length === 1 && !Object.hasOwn(sections, "body") ? { body: "" } : sections;
}

export function minifyCss(css) {
  return String(css || "")
    .replace(/\/\*(?!\!)[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>~+])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}
