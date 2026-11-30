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
  const endIdx = text.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { data: {}, body: text };
  }

  const yamlBlock = text.slice(4, endIdx);
  const body = text.slice(endIdx + 5);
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

export const ELEMENTS_MARKER = "<!-- edgepress:elements -->";

/**
 * Build the shared document AST used by Markdown editing, block editing and
 * static rendering. Markdown remains source-preserving; the elements node
 * carries the validated visual layout from its JSON sidecar.
 */
export function createContentAst(markdown, elements = null) {
  const source = String(markdown || "").replace(/\r\n/g, "\n");
  const parts = source.split(ELEMENTS_MARKER);
  if (elements && parts.length > 2) throw new Error("A document can contain only one element insertion marker");
  const children = [];
  for (let index = 0; index < parts.length; index++) {
    if (parts[index]) children.push({ type: "markdown", source: parts[index] });
    if (index < parts.length - 1 && elements) children.push({ type: "elements", layout: elements });
  }
  if (elements && !children.some((node) => node.type === "elements")) {
    children.push({ type: "elements", layout: elements });
  }
  return { version: 1, type: "document", children };
}

export function serializeContentAst(ast) {
  const children = Array.isArray(ast?.children) ? ast.children : [];
  const output = [];
  let hasElements = false;
  for (const node of children) {
    if (node?.type === "markdown") output.push(String(node.source || ""));
    else if (node?.type === "elements" && !hasElements) {
      output.push(ELEMENTS_MARKER);
      hasElements = true;
    }
  }
  return output.join("");
}

export function renderContentAst(ast, renderMarkdownNode, renderElementsNode) {
  const html = [];
  const toc = [];
  const features = { interactions: false, animations: false, bindings: false, elements: 0 };
  for (const node of Array.isArray(ast?.children) ? ast.children : []) {
    if (node?.type === "markdown") {
      const rendered = renderMarkdownNode(String(node.source || ""));
      if (rendered.html) html.push(rendered.html);
      toc.push(...(rendered.toc || []));
    } else if (node?.type === "elements") {
      const rendered = renderElementsNode(node.layout);
      if (rendered.html) html.push(rendered.html);
      features.interactions ||= Boolean(rendered.usesInteractions);
      features.animations ||= Boolean(rendered.usesAnimations);
      features.bindings ||= Boolean(rendered.usesBindings);
      features.elements += Number(rendered.elementCount) || 0;
    }
  }
  return { html: html.join("\n"), toc, ...features };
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
  let i = 0;
  const editorAttrs = (line) => options.editorPrefix
    ? ` data-ep-id="${escapeHtml(`${options.editorPrefix}${line}`)}" data-ep-type="markdown"`
    : "";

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
      const copyControl = options.copyCode === false ? "" : `<button type="button" class="ep-code-copy" data-copy-code aria-label="Copy code"><svg class="ep-icon" aria-hidden="true" focusable="false"><use data-ep-icon="copy"></use></svg></button>`;
      html.push(
        `<div class="ep-code-block"${editorAttrs(start)}><div class="ep-code-bar"><span class="ep-code-lang">${escapeHtml(lang || "text")}</span>${copyControl}</div><pre><code${langAttr}>${escapeHtml(buf.join("\n"))}</code></pre></div>`
      );
      continue;
    }

    // 标题 #..####
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2].trim();
      const id = slugifyHeading(rawTitle);
      if (level >= 2 && level <= 3) {
        toc.push({ level, id, text: rawTitle.replace(/[*`]/g, "") });
      }
      html.push(`<h${level} id="${id}"${editorAttrs(i)}>${renderInline(rawTitle)}</h${level}>`);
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
      html.push(`<blockquote${editorAttrs(start)}><p>${renderInline(buf.join(" "))}</p></blockquote>`);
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
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      html.push(`<div class="ep-table-wrap"${editorAttrs(start)}><table class="ep-table">${thead}${tbody}</table></div>`);
      continue;
    }

    // 无序列表 - / *
    if (/^\s*[-*]\s+/.test(line)) {
      const start = i;
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i++;
      }
      html.push(`<ul${editorAttrs(start)}>${items.join("")}</ul>`);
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
      html.push(`<ol${editorAttrs(start)}>${items.join("")}</ol>`);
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
    html.push(`<p${editorAttrs(start)}>${paragraphHtml}</p>`);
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
