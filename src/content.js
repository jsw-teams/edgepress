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
export const NOTION_MARKER = "<!-- edgepress:notion -->";

/**
 * Build the shared document AST used by Markdown editing, block editing and
 * static rendering. Markdown remains source-preserving; the elements node
 * carries the validated visual layout from its JSON sidecar.
 */
export function createContentAst(markdown, elements = null) {
  const source = String(markdown || "").replace(/\r\n/g, "\n");
  const parts = source.split(/(<!-- edgepress:elements -->|<!-- edgepress:notion -->)/g);
  const children = [];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (part === ELEMENTS_MARKER) {
      if (elements && Array.isArray(elements.elements) && elements.elements.length && !children.some((node) => node.type === "elements")) {
        children.push({ type: "elements", layout: elements, children: elements.elements });
      }
    } else if (part === NOTION_MARKER) {
      const notionBlocks = elements?.notion?.blocks;
      if (!children.some((node) => node.type === "notion")) {
        const blocks = Array.isArray(notionBlocks) ? notionBlocks : [];
        children.push({ type: "notion", blocks, children: blocks });
      }
    } else if (part) children.push({ type: "markdown", source: part });
  }
  if (elements && Array.isArray(elements.elements) && elements.elements.length && !children.some((node) => node.type === "elements")) children.push({ type: "elements", layout: elements, children: elements.elements });
  if (Array.isArray(elements?.notion?.blocks) && !children.some((node) => node.type === "notion")) children.push({ type: "notion", blocks: elements.notion.blocks, children: elements.notion.blocks });
  return { version: 2, type: "document", children };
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
    } else if (node?.type === "notion" && !output.includes(NOTION_MARKER)) output.push(NOTION_MARKER);
  }
  return output.join("");
}

export function renderContentAst(ast, renderMarkdownNode, renderElementsNode, renderNotionNode = () => "") {
  const html = [];
  const toc = [];
  const features = { interactions: false, animations: false, bindings: false, elements: 0, extensions: new Map() };
  const markdownNodes = new Map();
  for (const node of Array.isArray(ast?.children) ? ast.children : []) {
    if (node?.type !== "markdown") continue;
    const rendered = renderMarkdownNode(String(node.source || ""));
    markdownNodes.set(node, rendered);
    toc.push(...(rendered.toc || []));
  }
  for (const node of Array.isArray(ast?.children) ? ast.children : []) {
    if (node?.type === "markdown") {
      const rendered = markdownNodes.get(node);
      if (rendered.html) html.push(rendered.html);
    } else if (node?.type === "elements") {
      const rendered = renderElementsNode(node.layout);
      if (rendered.html) html.push(rendered.html);
      features.interactions ||= Boolean(rendered.usesInteractions);
      features.animations ||= Boolean(rendered.usesAnimations);
      features.bindings ||= Boolean(rendered.usesBindings);
      features.elements += Number(rendered.elementCount) || 0;
      for (const extension of rendered.extensions || []) features.extensions.set(extension.id, extension);
    } else if (node?.type === "notion") {
      const rendered = renderNotionNode(node.blocks, { toc });
      if (rendered) html.push(rendered);
    }
  }
  return { html: html.join("\n"), toc, ...features, extensions: [...features.extensions.values()] };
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
  const headingIds = options.headingIds instanceof Map ? options.headingIds : new Map();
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
      const copyControl = options.copyCode === false ? "" : `<button type="button" class="ep-code-copy" data-copy-code aria-label="Copy code"><span class="ep-icon ti ti-copy" data-ep-icon="copy" aria-hidden="true"></span></button>`;
      const source = buf.join("\n");
      const highlighted = typeof options.highlight === "function" ? options.highlight(source, lang || "text", options.highlightContext || {}) : null;
      if (highlighted && typeof highlighted.then === "function") throw new Error("Markdown highlighter must be synchronous");
      const codeHtml = highlighted == null ? escapeHtml(source) : String(highlighted);
      html.push(
        `<div class="ep-code-block"${editorAttrs(start)}><div class="ep-code-bar"><span class="ep-code-lang">${escapeHtml(lang || "text")}</span>${copyControl}</div><pre><code${langAttr}>${codeHtml}</code></pre></div>`
      );
      continue;
    }

    // Layout directives keep their content as ordinary Markdown while giving
    // themes a stable, responsive wrapper for common page compositions.
    const directive = /^:::\s*([a-z][a-z-]*)(?:\s+#([A-Za-z][A-Za-z0-9_-]{0,63}))?\s*$/.exec(line.trim());
    if (directive) {
      const name = directive[1].toLowerCase();
      const supported = new Set(["hero", "cards", "steps", "split", "callout"]);
      if (!supported.has(name)) throw new Error(`Unknown Markdown layout "${name}" on line ${i + 1}`);
      const start = i;
      let end = i + 1;
      let inFence = false;
      for (; end < lines.length; end++) {
        const candidate = lines[end].trim();
        if (candidate.startsWith("```")) { inFence = !inFence; continue; }
        if (!inFence && /^:::\s*$/.test(candidate)) break;
        if (!inFence && /^:::\s*[a-z][a-z-]*\s*$/.test(candidate)) {
          throw new Error(`Nested Markdown layouts are not supported (line ${end + 1})`);
        }
      }
      if (end >= lines.length) throw new Error(`Markdown layout "${name}" opened on line ${start + 1} has no closing :::`);
      const source = lines.slice(start + 1, end).join("\n");
      const parts = splitLayoutSource(source);
      const renderPart = (value, layoutMode = "") => {
        const rendered = renderMarkdown(value, { ...options, editorPrefix: undefined, headingIds, layoutMode });
        toc.push(...rendered.toc);
        return rendered.html;
      };
      const wrapper = `${directive[2] ? ` id="${escapeHtml(directive[2])}"` : ""}${editorAttrs(start)}`;
      if (name === "hero") {
        const secondary = parts.length > 1 && parts[1].trim()
          ? `<div class="ep-layout__secondary">${renderPart(parts[1])}</div>`
          : "";
        html.push(`<div class="ep-layout ep-layout--hero"${wrapper}><div class="ep-layout__primary">${renderPart(parts[0])}</div>${secondary}</div>`);
      } else if (name === "split") {
        const secondary = parts.length > 1 ? `<div class="ep-layout__secondary">${renderPart(parts[1])}</div>` : "";
        html.push(`<div class="ep-layout ep-layout--split"${wrapper}><div class="ep-layout__primary">${renderPart(parts[0])}</div>${secondary}</div>`);
      } else if (name === "callout") {
        html.push(`<aside class="ep-layout ep-layout--callout" role="note"${wrapper}>${renderPart(source)}</aside>`);
      } else {
        html.push(`<div class="ep-layout ep-layout--${name}"${wrapper}>${renderPart(source, name)}</div>`);
      }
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
      const callout = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(buf[0] || "");
      if (callout) {
        const tone = callout[1].toLowerCase();
        const body = [callout[2], ...buf.slice(1)].filter(Boolean).join(" ");
        html.push(`<aside class="ep-callout ep-callout--${tone}" role="note"${editorAttrs(start)}><p>${renderInline(body)}</p></aside>`);
      } else {
        html.push(`<blockquote${editorAttrs(start)}><p>${renderInline(buf.join(" "))}</p></blockquote>`);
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
      html.push(`<div class="ep-table-wrap"${editorAttrs(start)}><table class="ep-table">${thead}${tbody}</table></div>`);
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
      const listClass = isTaskList ? "ep-task-list" : options.layoutMode === "cards" ? "ep-layout-list ep-layout-list--cards" : "";
      const cardItems = !isTaskList && options.layoutMode === "cards"
        ? items.map((item) => item.replace(/^<li>/, '<li class="ep-layout-card">'))
        : items;
      html.push(`<ul${listClass ? ` class="${listClass}"` : ""}${editorAttrs(start)}>${cardItems.join("")}</ul>`);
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
      const listClass = options.layoutMode === "steps" ? ' class="ep-layout-list ep-layout-list--steps"' : "";
      const stepItems = options.layoutMode === "steps" ? items.map((item) => item.replace(/^<li>/, '<li class="ep-layout-step">')) : items;
      html.push(`<ol${listClass}${editorAttrs(start)}>${stepItems.join("")}</ol>`);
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

function splitLayoutSource(source) {
  const lines = String(source || "").split("\n");
  let inFence = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (line.startsWith("```")) { inFence = !inFence; continue; }
    if (!inFence && line === "---") return [lines.slice(0, index).join("\n"), lines.slice(index + 1).join("\n")];
  }
  return [String(source || "")];
}

export function minifyCss(css) {
  return String(css || "")
    .replace(/\/\*(?!\!)[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>~+])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}
