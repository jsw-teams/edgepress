import { parseMarkdownDirective, renderMarkdownLayout, markdownLayoutNames } from "./markdown-layouts.js";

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
  const data = {};
  let currentListKey = null;

  for (const line of yamlBlock.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (trimmed.startsWith("- ") && currentListKey) {
      data[currentListKey].push(stripQuotes(trimmed.slice(2).trim()));
      continue;
    }

    const colon = trimmed.indexOf(":");
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    const rawVal = trimmed.slice(colon + 1).trim();

    if (rawVal === "") {
      data[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      currentListKey = null;
      data[key] = rawVal
        .slice(1, -1)
        .split(",")
        .map((s) => stripQuotes(s.trim()))
        .filter(Boolean);
    } else if (rawVal === "true" || rawVal === "false") {
      currentListKey = null;
      data[key] = rawVal === "true";
    } else {
      currentListKey = null;
      data[key] = stripQuotes(rawVal);
    }
  }

  return { data, body };
}

function stripQuotes(s) {
  if (s.startsWith('"') && s.endsWith('"')) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return s;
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

function renderInline(text) {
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

    // 代码块 ```lang
    if (line.trim().startsWith("```")) {
      const start = i;
      const lang = line.trim().slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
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
    if (directive) {
      const name = directive.name;
      const themeBlocks = options.themeBlocks || {};
      if (!markdownLayoutNames.has(name) && !Object.hasOwn(themeBlocks, name)) throw new Error(`Unknown Markdown layout "${name}" on line ${i + 1}`);
      const start = i;
      let end = i + 1;
      let inFence = false;
      const nesting = [directive.fence.length];
      for (; end < lines.length; end++) {
        const candidate = lines[end].trim();
        if (candidate.startsWith("```")) { inFence = !inFence; continue; }
        if (inFence) continue;
        const closing = /^(:{3,})\s*$/.exec(candidate);
        if (closing) {
          const width = closing[1].length;
          if (width !== nesting.at(-1)) throw new Error(`Mismatched Markdown layout closing fence on line ${end + 1}`);
          nesting.pop();
          if (!nesting.length) break;
          continue;
        }
        const nested = parseMarkdownDirective(candidate);
        if (nested) {
          if (!markdownLayoutNames.has(nested.name) && !Object.hasOwn(themeBlocks, nested.name)) throw new Error(`Unknown Markdown layout "${nested.name}" on line ${end + 1}`);
          nesting.push(nested.fence.length);
          if (nesting.length > 3) throw new Error(`Markdown layout nesting exceeds 3 levels on line ${end + 1}`);
        }
      }
      if (end >= lines.length) throw new Error(`Markdown layout "${name}" opened on line ${start + 1} has no matching closing fence`);
      const source = lines.slice(start + 1, end).join("\n");
      const yaml = parseFrontmatter(source);
      const attrs = { ...yaml.data, ...directive.attrs };
      for (const [key, value] of Object.entries(attrs)) {
        if (!/^[a-z][a-z0-9_-]{0,47}$/i.test(key) || /^on/i.test(key)) throw new Error(`Unsafe Markdown block property: ${key}`);
        if (!(typeof value === "string" || typeof value === "number" || typeof value === "boolean" || Array.isArray(value) && value.every((item) => typeof item === "string"))) {
          throw new Error(`Markdown block property "${key}" must be a scalar or a list of strings`);
        }
      }
      const contentSource = source.startsWith("---\n") && yaml.body !== source ? yaml.body : source;
      const renderPart = (value, layoutMode = "") => {
        const rendered = renderMarkdown(value, { ...options, headingIds, layoutMode });
        toc.push(...rendered.toc);
        return rendered.html;
      };
      html.push(renderMarkdownLayout({ name, attrs, source: contentSource, renderPart, themeBlocks }));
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
      html.push(`<h${level} id="${id}">${renderInline(rawTitle)}</h${level}>`);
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
        html.push(`<aside class="ep-callout ep-callout--${tone}" role="note"><p>${renderInline(body)}</p></aside>`);
      } else {
        html.push(`<blockquote><p>${renderInline(buf.join(" "))}</p></blockquote>`);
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
      const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${renderInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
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
          items.push(`<li class="ep-task-item${task[1].toLowerCase() === "x" ? " is-complete" : ""}"><span class="ep-task-box" aria-hidden="true">${task[1].toLowerCase() === "x" ? "✓" : ""}</span><span>${renderInline(task[2])}</span></li>`);
        } else {
          items.push(`<li>${renderInline(content)}</li>`);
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
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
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
      !lines[i].trim().startsWith("```") &&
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
      output += renderInline(line.text);
      if (index < para.length - 1 && line.hardBreak) output += "<br>";
      return output;
    }, "");
    html.push(`<p>${paragraphHtml}</p>`);
  }

  return { html: html.join("\n"), toc };
}

export function minifyCss(css) {
  return String(css || "")
    .replace(/\/\*(?!\!)[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>~+])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}
