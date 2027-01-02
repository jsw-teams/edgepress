(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const t = engine.messages({
    en: {
      load: "Open reader",
      unload: "Close",
      expand: "Immersive Zen mode (F)",
      restore: "Exit Zen mode (Esc)",
      loading: "Unpacking document…",
      failed: "Unable to parse this document inline. Use the source link in the corner.",
      deferred: "Paused in data-saver mode — click anywhere on the canvas to read.",
      external: "Direct browser rendering is unavailable for this format. Open or download the source file.",
      slideHint: "Click edges, drag rail, or press ← / → to step slides",
      pageHint: "Drag horizon rail or press ← / → to turn pages",
      filterPlaceholder: "Filter rows…",
      emptySheet: "Empty worksheet",
      outline: "Outline",
      sheetUnit: "sheets",
      slideUnit: "slides",
      pageUnit: "pages",
      chapterUnit: "chapters"
    },
    "zh-CN": {
      load: "展开阅读画布",
      unload: "收起",
      expand: "沉浸阅读（快捷键 F）",
      restore: "退出沉浸（Esc）",
      loading: "正在解析文档…",
      failed: "当前文档无法内联解析，请点击右上角打开或下载源文件。",
      deferred: "省流模式下暂未自动加载，轻点画布即可开始阅读。",
      external: "当前格式暂不支持浏览器内联解析，请打开或下载源文件。",
      slideHint: "轻点左右边缘、拖动进度标尺或按 ← / → 翻页",
      pageHint: "拖动底部进度标尺或按 ← / → 翻页",
      filterPlaceholder: "快速筛选行内容…",
      emptySheet: "空工作表",
      outline: "文档脉络",
      sheetUnit: "张工作表",
      slideUnit: "页幻灯片",
      pageUnit: "页",
      chapterUnit: "章"
    },
    "zh-TW": {
      load: "展開閱讀畫布",
      unload: "收合",
      expand: "沉浸閱讀（快捷鍵 F）",
      restore: "退出沉浸（Esc）",
      loading: "正在解析文件…",
      failed: "無法內嵌解析此文件，請點擊右上角開啟或下載原始檔案。",
      deferred: "省流模式下暫未自動載入，輕點畫布即可開始閱讀。",
      external: "目前格式不支援瀏覽器內嵌解析，請開啟或下載原始檔案。",
      slideHint: "輕點左右邊緣、拖曳進度尺或按 ← / → 翻頁",
      pageHint: "拖曳進度尺或按 ← / → 翻頁",
      filterPlaceholder: "快速篩選列內容…",
      emptySheet: "空白工作表",
      outline: "文件脈絡",
      sheetUnit: "張工作表",
      slideUnit: "頁投影片",
      pageUnit: "頁",
      chapterUnit: "章"
    },
    ja: {
      load: "リーダーを開く",
      unload: "閉じる",
      expand: "没入モード (F)",
      restore: "没入モード終了 (Esc)",
      loading: "ドキュメントを解析中…",
      failed: "インライン解析できませんでした。右上のリンクから開いてください。",
      deferred: "省データモードで待機中です。クリックして開きます。",
      external: "この形式はインライン表示に対応していません。",
      slideHint: "左右クリック、レール操作、または ← / → で移動",
      pageHint: "レール操作または ← / → でページ移動",
      filterPlaceholder: "行を絞り込み…",
      emptySheet: "空のシート",
      outline: "構成",
      sheetUnit: "シート",
      slideUnit: "スライド",
      pageUnit: "ページ",
      chapterUnit: "章"
    }
  });

  const isLowMode = () => document.documentElement.dataset.epDataSaver === "low";
  const td = new TextDecoder("utf-8", { fatal: false });
  const decodeUtf8 = (u8) => td.decode(u8);

  // Zero-dependency ZIP reader using native DecompressionStream("deflate-raw")
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("DecompressionStream unavailable");
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function parseZipDirectory(buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    const minPos = Math.max(0, u8.byteLength - 65557);
    for (let i = u8.byteLength - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("Not a valid ZIP archive");
    const totalEntries = dv.getUint16(eocd + 10, true);
    const cdOffset = dv.getUint32(eocd + 16, true);
    const entries = new Map();
    let ptr = cdOffset;
    for (let i = 0; i < totalEntries && ptr + 46 <= u8.byteLength; i++) {
      if (dv.getUint32(ptr, true) !== 0x02014b50) break;
      const method = dv.getUint16(ptr + 10, true);
      const compSize = dv.getUint32(ptr + 20, true);
      const uncompSize = dv.getUint32(ptr + 24, true);
      const nameLen = dv.getUint16(ptr + 28, true);
      const extraLen = dv.getUint16(ptr + 30, true);
      const commentLen = dv.getUint16(ptr + 32, true);
      const localOffset = dv.getUint32(ptr + 42, true);
      const name = decodeUtf8(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      entries.set(name, { name, method, compSize, uncompSize, localOffset });
      ptr += 46 + nameLen + extraLen + commentLen;
    }
    return {
      size: entries.size,
      names: () => [...entries.keys()],
      has: (name) => entries.has(name),
      async readBytes(name) {
        const meta = entries.get(name);
        if (!meta) return null;
        const lo = meta.localOffset;
        if (lo + 30 > u8.byteLength || dv.getUint32(lo, true) !== 0x04034b50) return null;
        const fnLen = dv.getUint16(lo + 26, true);
        const exLen = dv.getUint16(lo + 28, true);
        const start = lo + 30 + fnLen + exLen;
        const slice = u8.subarray(start, start + meta.compSize);
        if (meta.method === 0) return slice;
        if (meta.method === 8) return inflateRaw(slice);
        throw new Error("Unsupported ZIP compression method " + meta.method);
      },
      async readText(name) {
        const bytes = await this.readBytes(name);
        return bytes ? decodeUtf8(bytes) : "";
      }
    };
  }

  function parseXml(xmlText) {
    return new DOMParser().parseFromString(xmlText, "application/xml");
  }

  function elementsByLocalName(node, localName) {
    const out = [];
    const walk = (cur) => {
      if (!cur || !cur.childNodes) return;
      for (const child of cur.childNodes) {
        if (child.nodeType === 1) {
          if (child.localName === localName) out.push(child);
          walk(child);
        }
      }
    };
    walk(node);
    return out;
  }

  function directChildrenByLocalName(node, localName) {
    const out = [];
    if (!node || !node.childNodes) return out;
    for (const child of node.childNodes) {
      if (child.nodeType === 1 && child.localName === localName) out.push(child);
    }
    return out;
  }

  function attrLocal(node, localName) {
    if (!node || !node.attributes) return "";
    for (const a of node.attributes) {
      if (a.localName === localName) return a.value;
    }
    return "";
  }

  // 1. Word (.docx) Parser
  async function parseDocx(zip) {
    const xml = await zip.readText("word/document.xml");
    if (!xml) throw new Error("Missing word/document.xml");
    const doc = parseXml(xml);
    const body = elementsByLocalName(doc, "body")[0];
    if (!body) throw new Error("Invalid DOCX body");
    const blocks = [];
    for (const child of body.childNodes) {
      if (child.nodeType !== 1) continue;
      if (child.localName === "p") {
        const pPr = directChildrenByLocalName(child, "pPr")[0];
        const pStyle = pPr ? attrLocal(directChildrenByLocalName(pPr, "pStyle")[0], "val") : "";
        const isList = Boolean(pPr && directChildrenByLocalName(pPr, "numPr").length);
        const runs = [];
        for (const r of directChildrenByLocalName(child, "r")) {
          const rPr = directChildrenByLocalName(r, "rPr")[0];
          const bold = Boolean(rPr && directChildrenByLocalName(rPr, "b").length);
          const italic = Boolean(rPr && directChildrenByLocalName(rPr, "i").length);
          const text = elementsByLocalName(r, "t").map((n) => n.textContent || "").join("");
          if (text) runs.push({ text, bold, italic });
        }
        const plain = runs.map((r) => r.text).join("").trim();
        if (!plain) continue;
        const hMatch = /^(?:Heading|标题|標題)(\d)$/i.exec(pStyle || "");
        if (hMatch) {
          blocks.push({ type: "heading", level: Math.min(4, Math.max(1, Number(hMatch[1]))), text: plain });
        } else if (/^Title$/i.test(pStyle || "")) {
          blocks.push({ type: "heading", level: 1, text: plain });
        } else if (isList) {
          blocks.push({ type: "list-item", runs });
        } else {
          blocks.push({ type: "paragraph", runs });
        }
      } else if (child.localName === "tbl") {
        const rows = directChildrenByLocalName(child, "tr").map((tr) =>
          directChildrenByLocalName(tr, "tc").map((tc) =>
            elementsByLocalName(tc, "t").map((n) => n.textContent || "").join("").trim()
          )
        ).filter((r) => r.some(Boolean));
        if (rows.length) blocks.push({ type: "table", rows });
      }
    }
    return { kind: "document", blocks };
  }

  // 2. Excel (.xlsx) Parser
  function colRefToIndex(ref) {
    const letters = (ref || "").replace(/[0-9]+/g, "").toUpperCase();
    let idx = 0;
    for (let i = 0; i < letters.length; i++) idx = idx * 26 + (letters.charCodeAt(i) - 64);
    return Math.max(0, idx - 1);
  }
  function colIndexToLetters(idx) {
    let n = idx + 1, out = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  async function parseXlsx(zip) {
    const sharedStrings = [];
    if (zip.has("xl/sharedStrings.xml")) {
      const ssDoc = parseXml(await zip.readText("xl/sharedStrings.xml"));
      for (const si of elementsByLocalName(ssDoc, "si")) {
        sharedStrings.push(elementsByLocalName(si, "t").map((n) => n.textContent || "").join(""));
      }
    }
    const sheetMeta = [];
    if (zip.has("xl/workbook.xml")) {
      const wbDoc = parseXml(await zip.readText("xl/workbook.xml"));
      const sheets = elementsByLocalName(wbDoc, "sheet");
      sheets.forEach((s, i) => {
        const name = s.getAttribute("name") || `Sheet ${i + 1}`;
        sheetMeta.push({ name, path: `xl/worksheets/sheet${i + 1}.xml` });
      });
    }
    if (!sheetMeta.length) {
      zip.names()
        .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
        .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0))
        .forEach((p, i) => sheetMeta.push({ name: `Sheet ${i + 1}`, path: p }));
    }
    const sheets = [];
    for (const meta of sheetMeta) {
      const xml = await zip.readText(meta.path);
      if (!xml) continue;
      const wsDoc = parseXml(xml);
      const rows = [];
      let maxCols = 0;
      for (const rowNode of elementsByLocalName(wsDoc, "row")) {
        const row = [];
        let fallbackCol = 0;
        for (const c of directChildrenByLocalName(rowNode, "c")) {
          const ref = c.getAttribute("r");
          const colIdx = ref ? colRefToIndex(ref) : fallbackCol;
          fallbackCol = colIdx + 1;
          const cellType = c.getAttribute("t") || "";
          let val = "";
          if (cellType === "s") {
            const v = directChildrenByLocalName(c, "v")[0]?.textContent;
            val = sharedStrings[Number(v)] ?? "";
          } else if (cellType === "inlineStr") {
            val = elementsByLocalName(c, "t").map((n) => n.textContent || "").join("");
          } else if (cellType === "b") {
            val = directChildrenByLocalName(c, "v")[0]?.textContent === "1" ? "TRUE" : "FALSE";
          } else {
            val = directChildrenByLocalName(c, "v")[0]?.textContent ?? "";
          }
          row[colIdx] = String(val);
          if (colIdx + 1 > maxCols) maxCols = colIdx + 1;
        }
        if (row.some((v) => v && v.trim() !== "")) rows.push(row);
      }
      sheets.push({ name: meta.name, rows, maxCols });
    }
    return { kind: "spreadsheet", sheets };
  }

  // 3. PowerPoint (.pptx) Parser
  async function parsePptx(zip) {
    const slideNames = zip.names()
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
      .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));
    const slides = [];
    for (let i = 0; i < slideNames.length; i++) {
      const xml = await zip.readText(slideNames[i]);
      const doc = parseXml(xml);
      let title = "";
      let subtitle = "";
      const bullets = [];
      for (const sp of elementsByLocalName(doc, "sp")) {
        const ph = elementsByLocalName(sp, "ph")[0];
        const phType = ph ? (ph.getAttribute("type") || "") : "";
        const paras = elementsByLocalName(sp, "p").map((p) =>
          elementsByLocalName(p, "t").map((n) => n.textContent || "").join("").trim()
        ).filter(Boolean);
        if (!paras.length) continue;
        if (!title && (phType === "title" || phType === "ctrTitle")) {
          title = paras.join(" ");
        } else if (!subtitle && phType === "subTitle") {
          subtitle = paras.join(" ");
        } else {
          bullets.push(...paras);
        }
      }
      if (!title && bullets.length) title = bullets.shift();
      slides.push({ index: i + 1, title: title || `Slide ${i + 1}`, subtitle, bullets });
    }
    return { kind: "slides", slides };
  }

  // 4. OpenDocument (.odt / .ods / .odp) Parser
  async function parseOdf(zip, format) {
    const xml = await zip.readText("content.xml");
    if (!xml) throw new Error("Missing ODF content.xml");
    const doc = parseXml(xml);
    if (format === "ods") {
      const sheets = elementsByLocalName(doc, "table").map((tbl, idx) => {
        const name = attrLocal(tbl, "name") || `Sheet ${idx + 1}`;
        let maxCols = 0;
        const rows = directChildrenByLocalName(tbl, "table-row").map((tr) => {
          const row = [];
          for (const tc of directChildrenByLocalName(tr, "table-cell")) {
            const rep = Math.min(32, Number(attrLocal(tc, "number-columns-repeated")) || 1);
            const txt = elementsByLocalName(tc, "p").map((p) => p.textContent || "").join(" ").trim();
            if (!txt && rep > 4) continue;
            for (let r = 0; r < rep; r++) row.push(txt);
          }
          if (row.length > maxCols) maxCols = row.length;
          return row;
        }).filter((r) => r.some(Boolean));
        return { name, rows, maxCols };
      });
      return { kind: "spreadsheet", sheets };
    }
    if (format === "odp") {
      const slides = elementsByLocalName(doc, "page").map((pg, idx) => {
        const paras = elementsByLocalName(pg, "p").map((p) => (p.textContent || "").trim()).filter(Boolean);
        return { index: idx + 1, title: paras[0] || `Slide ${idx + 1}`, subtitle: "", bullets: paras.slice(1) };
      });
      return { kind: "slides", slides };
    }
    const blocks = [];
    const textRoot = elementsByLocalName(doc, "text")[0] || doc.documentElement;
    for (const child of textRoot.childNodes) {
      if (child.nodeType !== 1) continue;
      if (child.localName === "h") {
        const txt = (child.textContent || "").trim();
        if (txt) blocks.push({ type: "heading", level: Math.min(4, Number(attrLocal(child, "outline-level")) || 2), text: txt });
      } else if (child.localName === "p") {
        const txt = (child.textContent || "").trim();
        if (txt) blocks.push({ type: "paragraph", runs: [{ text: txt }] });
      } else if (child.localName === "list") {
        for (const li of elementsByLocalName(child, "p")) {
          const txt = (li.textContent || "").trim();
          if (txt) blocks.push({ type: "list-item", runs: [{ text: txt }] });
        }
      } else if (child.localName === "table") {
        const rows = directChildrenByLocalName(child, "table-row").map((tr) =>
          directChildrenByLocalName(tr, "table-cell").map((tc) => (tc.textContent || "").trim())
        ).filter((r) => r.some(Boolean));
        if (rows.length) blocks.push({ type: "table", rows });
      }
    }
    return { kind: "document", blocks };
  }

  // 5. EPUB Parser
  async function parseEpub(zip) {
    const containerXml = await zip.readText("META-INF/container.xml");
    const cDoc = parseXml(containerXml);
    const opfPath = elementsByLocalName(cDoc, "rootfile")[0]?.getAttribute("full-path") || "";
    const baseDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
    const opfXml = opfPath ? await zip.readText(opfPath) : "";
    const opfDoc = parseXml(opfXml);
    const manifestMap = new Map();
    for (const item of elementsByLocalName(opfDoc, "item")) {
      manifestMap.set(item.getAttribute("id"), item.getAttribute("href"));
    }
    const chapters = [];
    for (const ref of elementsByLocalName(opfDoc, "itemref")) {
      const href = manifestMap.get(ref.getAttribute("idref"));
      if (!href) continue;
      const htmlText = await zip.readText(baseDir + href);
      if (!htmlText) continue;
      const xDoc = new DOMParser().parseFromString(htmlText, "text/html");
      const title = xDoc.querySelector("h1,h2,title")?.textContent?.trim() || `Chapter ${chapters.length + 1}`;
      const blocks = [];
      for (const node of xDoc.body?.querySelectorAll("h1,h2,h3,p,li") || []) {
        const txt = (node.textContent || "").trim();
        if (!txt) continue;
        if (/^H[1-3]$/.test(node.tagName)) blocks.push({ type: "heading", level: Number(node.tagName[1]), text: txt });
        else if (node.tagName === "LI") blocks.push({ type: "list-item", runs: [{ text: txt }] });
        else blocks.push({ type: "paragraph", runs: [{ text: txt }] });
      }
      if (blocks.length) chapters.push({ title, blocks });
    }
    return { kind: "epub", chapters };
  }

  // 6. CSV / TSV & RTF & Markdown Parsers
  function parseDelimited(text, sep) {
    const rows = [];
    let row = [], cell = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === sep) {
        row.push(cell.trim()); cell = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell.trim());
        if (row.some(Boolean)) rows.push(row);
        row = []; cell = "";
      } else {
        cell += ch;
      }
    }
    if (cell || row.length) {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
    }
    const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
    return { kind: "spreadsheet", sheets: [{ name: sep === "\t" ? "TSV" : "CSV", rows, maxCols }] };
  }

  function parseRtf(rtf) {
    const stripped = rtf
      .replace(/\{\\\*[^}]*\}/g, "")
      .replace(/\\(?:fonttbl|colortbl|stylesheet|info)[^}]*\}/g, "")
      .replace(/\\u(-?\d+)\??/g, (_, n) => {
        const code = Number(n);
        return String.fromCharCode(code < 0 ? code + 65536 : code);
      })
      .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\par\b|\\line\b/g, "\n")
      .replace(/\\tab\b/g, "  ")
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "");
    const blocks = stripped.split(/\n+/).map((s) => s.trim()).filter(Boolean)
      .map((text) => ({ type: "paragraph", runs: [{ text }] }));
    return { kind: "document", blocks };
  }

  function parseMarkdownToBlocks(mdText) {
    const lines = mdText.replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let inFence = false, fenceBuf = [];
    for (const line of lines) {
      if (/^```/.test(line.trim())) {
        if (inFence) {
          blocks.push({ type: "code", text: fenceBuf.join("\n") });
          fenceBuf = [];
          inFence = false;
        } else {
          inFence = true;
        }
        continue;
      }
      if (inFence) { fenceBuf.push(line); continue; }
      const trimmed = line.trim();
      if (!trimmed || /^---+$/.test(trimmed)) continue;
      const hm = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (hm) { blocks.push({ type: "heading", level: hm[1].length, text: hm[2].replace(/\*\*|`/g, "") }); continue; }
      const lm = /^(?:[-*]|\d+\.)\s+(.+)$/.exec(trimmed);
      if (lm) { blocks.push({ type: "list-item", runs: [{ text: lm[1].replace(/\*\*/g, "") }] }); continue; }
      if (trimmed.startsWith(">")) { blocks.push({ type: "quote", text: trimmed.replace(/^>\s?/, "") }); continue; }
      blocks.push({ type: "paragraph", runs: [{ text: trimmed.replace(/\*\*/g, "") }] });
    }
    if (fenceBuf.length) blocks.push({ type: "code", text: fenceBuf.join("\n") });
    return blocks;
  }

  // Safe DOM Renderers (Zero innerHTML!)
  function renderDocumentBlocks(scope, blocks, container, outlineEl) {
    const { element, listen } = scope;
    container.replaceChildren();
    if (outlineEl) outlineEl.replaceChildren();
    let listEl = null;
    const flushList = () => { if (listEl) { container.append(listEl); listEl = null; } };
    let headingIdx = 0;
    for (const b of blocks) {
      if (b.type === "list-item") {
        if (!listEl) listEl = element("ul", "ep-doc-list");
        const li = element("li");
        for (const r of b.runs) {
          const span = r.bold ? element("strong", "", r.text) : r.italic ? element("em", "", r.text) : document.createTextNode(r.text);
          li.append(span);
        }
        listEl.append(li);
        continue;
      }
      flushList();
      if (b.type === "heading") {
        const tag = "h" + Math.min(4, Math.max(2, b.level + 1));
        const h = element(tag, `ep-doc-h ep-doc-h--${b.level}`, b.text);
        const hid = `ep-doc-sec-${++headingIdx}`;
        h.dataset.epDocSec = hid;
        container.append(h);
        if (outlineEl) {
          const jump = element("button", `ep-doc-outline-item ep-doc-outline--${b.level}`, b.text);
          jump.type = "button";
          listen(jump, "click", () => h.scrollIntoView({ behavior: "smooth", block: "nearest" }));
          outlineEl.append(jump);
        }
      } else if (b.type === "code") {
        const pre = element("pre", "ep-doc-code");
        pre.append(element("code", "", b.text));
        container.append(pre);
      } else if (b.type === "quote") {
        container.append(element("blockquote", "ep-doc-quote", b.text));
      } else if (b.type === "table") {
        const wrap = element("div", "ep-doc-table-wrap");
        const tbl = element("table", "ep-doc-grid");
        b.rows.forEach((row, rIdx) => {
          const tr = element("tr");
          row.forEach((cell) => tr.append(element(rIdx === 0 ? "th" : "td", "", cell)));
          tbl.append(tr);
        });
        wrap.append(tbl);
        container.append(wrap);
      } else if (b.type === "paragraph") {
        const p = element("p", "ep-doc-p");
        for (const r of b.runs) {
          const node = r.bold ? element("strong", "", r.text) : r.italic ? element("em", "", r.text) : document.createTextNode(r.text);
          p.append(node);
        }
        container.append(p);
      }
    }
    flushList();
  }

  function buildScrubberRail(scope, total, labels, onSelect) {
    const { element, listen } = scope;
    const wrap = element("div", "ep-doc-scrubber-wrap");
    const track = element("div", "ep-doc-scrubber");
    track.setAttribute("role", "slider");
    track.setAttribute("aria-valuemin", "1");
    track.setAttribute("aria-valuemax", String(total));
    track.setAttribute("aria-valuenow", "1");
    track.tabIndex = 0;
    const fill = element("span", "ep-doc-scrubber-fill");
    const thumb = element("span", "ep-doc-scrubber-thumb");
    track.append(fill, thumb);

    const metaRow = element("div", "ep-doc-scrubber-meta");
    const counter = element("span", "ep-doc-scrubber-count", `1 / ${total}`);
    const labelRail = element("div", "ep-doc-scrubber-labels");
    const labelButtons = [];
    if (labels && labels.length) {
      labels.forEach((item) => {
        const btn = element("button", "ep-doc-chapter-mark", item.title);
        btn.type = "button";
        btn.dataset.index = String(item.index);
        listen(btn, "click", () => onSelect(item.index));
        labelButtons.push(btn);
        labelRail.append(btn);
      });
    }
    metaRow.append(counter, labelRail);
    wrap.append(track, metaRow);

    let current = 0;
    function setIndex(idx) {
      current = Math.max(0, Math.min(total - 1, idx));
      const pct = total > 1 ? (current / (total - 1)) * 100 : 100;
      track.setAttribute("aria-valuenow", String(current + 1));
      fill.style.inlineSize = pct + "%";
      thumb.style.insetInlineStart = pct + "%";
      counter.textContent = `${current + 1} / ${total}`;
      labelButtons.forEach((b) => b.setAttribute("aria-current", Number(b.dataset.index) === current ? "true" : "false"));
    }

    const pickFromPointer = (e) => {
      const box = track.getBoundingClientRect();
      if (!box.width) return;
      const f = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
      const idx = Math.round(f * (total - 1));
      if (idx !== current) onSelect(idx);
    };
    let dragging = false;
    listen(track, "pointerdown", (e) => {
      dragging = true;
      track.setPointerCapture?.(e.pointerId);
      pickFromPointer(e);
    });
    listen(track, "pointermove", (e) => { if (dragging) pickFromPointer(e); });
    listen(track, "pointerup", () => { dragging = false; });
    listen(track, "keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); onSelect(Math.min(total - 1, current + 1)); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); onSelect(Math.max(0, current - 1)); }
      else if (e.key === "Home") { e.preventDefault(); onSelect(0); }
      else if (e.key === "End") { e.preventDefault(); onSelect(total - 1); }
    });
    setIndex(0);
    return { element: wrap, setIndex };
  }

  engine.register("docViewer", "[data-ep-doc-viewer]", (root, scope) => {
    const { element, listen, announce } = scope;
    const interactive = root.dataset.epDocInteractive !== "false";
    const previewable = root.dataset.epDocPreviewable === "true";
    const src = root.dataset.epDocSrc || "";
    const manifestUrl = root.dataset.epDocManifest || "";
    const chapters = (() => {
      try { return JSON.parse(root.dataset.epDocChapters || "[]"); } catch { return []; }
    })();
    const format = (root.dataset.epDocFormat || "file").toLowerCase();
    const title = root.dataset.epDocTitle || "Document";
    const deferExplicit = root.dataset.epDocDefer === "true";
    const actions = root.querySelector(".ep-doc-actions");
    const stage = root.querySelector(".ep-doc-stage");
    if ((!src && !manifestUrl) || !stage) return;

    let loaded = false;
    let expanded = false;
    let fetchScope = null;
    let activeBlobUrl = null;
    const revokeBlob = () => {
      if (activeBlobUrl) { URL.revokeObjectURL(activeBlobUrl); activeBlobUrl = null; }
    };

    const expandBtn = interactive && previewable ? element("button", "ep-doc-icon-link ep-doc-expand", "⤢") : null;
    if (expandBtn && actions) {
      expandBtn.type = "button";
      expandBtn.hidden = true;
      expandBtn.title = t.expand;
      expandBtn.setAttribute("aria-label", t.expand);
      actions.prepend(expandBtn);
    }

    function setExpanded(next) {
      expanded = Boolean(next && loaded);
      root.toggleAttribute("data-ep-doc-expanded", expanded);
      if (expandBtn) {
        expandBtn.textContent = expanded ? "✕" : "⤢";
        expandBtn.title = expanded ? t.restore : t.expand;
        expandBtn.setAttribute("aria-label", expanded ? t.restore : t.expand);
        expandBtn.setAttribute("aria-pressed", String(expanded));
      }
      document.documentElement.classList.toggle("ep-doc-lock", Boolean(document.querySelector("[data-ep-doc-expanded]")));
    }

    function showPlaceholder(message, clickable) {
      stage.replaceChildren();
      const box = element("div", "ep-doc-placeholder");
      box.append(element("p", "ep-doc-status", message));
      if (clickable && interactive && previewable) {
        box.dataset.clickable = "true";
        box.tabIndex = 0;
        box.setAttribute("role", "button");
        box.setAttribute("aria-label", `${t.load}: ${title}`);
        listen(box, "click", () => loadPreview(true));
        listen(box, "keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); loadPreview(true); } });
      }
      stage.append(box);
    }

    function mountTelemetry(text) {
      const strip = element("div", "ep-doc-telemetry", text);
      strip.setAttribute("aria-live", "polite");
      return strip;
    }

    function renderSpreadsheet(parsed, telemetryText) {
      const sheets = parsed.sheets || [];
      if (!sheets.length) { showPlaceholder(t.emptySheet, false); return; }
      const shell = element("div", "ep-doc-ledger-shell");
      const topStrip = element("div", "ep-doc-sheet-strip");
      const tabBar = element("div", "ep-doc-sheet-tabs");
      tabBar.setAttribute("role", "tablist");
      const filterInput = element("input", "ep-doc-filter");
      filterInput.type = "search";
      filterInput.placeholder = t.filterPlaceholder;
      filterInput.setAttribute("aria-label", t.filterPlaceholder);
      topStrip.append(tabBar, filterInput);

      const gridWrap = element("div", "ep-doc-table-wrap ep-doc-ledger-wrap");
      const telemetry = mountTelemetry(`${telemetryText} | ${sheets.length} ${t.sheetUnit}`);
      let activeIdx = 0;

      function drawSheet() {
        const sheet = sheets[activeIdx];
        const query = filterInput.value.trim().toLowerCase();
        gridWrap.replaceChildren();
        const tbl = element("table", "ep-doc-grid ep-doc-ledger");
        const thead = element("thead");
        const htr = element("tr");
        htr.append(element("th", "ep-doc-rownum", "#"));
        const colCount = Math.max(1, sheet.maxCols || 1);
        for (let c = 0; c < colCount; c++) htr.append(element("th", "", colIndexToLetters(c)));
        thead.append(htr);
        tbl.append(thead);
        const tbody = element("tbody");
        sheet.rows.forEach((row, rIdx) => {
          if (query && rIdx > 0 && !row.some((v) => String(v || "").toLowerCase().includes(query))) return;
          const tr = element("tr", rIdx === 0 ? "ep-doc-header-row" : "");
          tr.append(element("td", "ep-doc-rownum", String(rIdx + 1)));
          for (let c = 0; c < colCount; c++) {
            const val = row[c] ?? "";
            const isNum = val !== "" && /^-?\d+(?:[.,]\d+)?%?$/.test(val);
            tr.append(element("td", isNum ? "ep-doc-num" : "", val));
          }
          tbody.append(tr);
        });
        tbl.append(tbody);
        gridWrap.append(tbl);
      }

      sheets.forEach((s, idx) => {
        const tab = element("button", "ep-doc-sheet-tab", s.name);
        tab.type = "button";
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(idx === 0));
        listen(tab, "click", () => {
          activeIdx = idx;
          tabBar.querySelectorAll(".ep-doc-sheet-tab").forEach((n, j) => n.setAttribute("aria-selected", String(j === idx)));
          drawSheet();
        });
        tabBar.append(tab);
      });
      listen(filterInput, "input", drawSheet);
      shell.append(topStrip, gridWrap, telemetry);
      stage.replaceChildren(shell);
      drawSheet();
    }

    function renderSlides(parsed, telemetryText) {
      const slides = parsed.slides || [];
      if (!slides.length) { showPlaceholder(t.failed, false); return; }
      const shell = element("div", "ep-doc-theater");
      const frame = element("div", "ep-doc-slide-stage");
      frame.tabIndex = 0;
      frame.title = t.slideHint;
      const slideIdxBadge = element("span", "ep-doc-slide-index");
      const slideHeading = element("h3", "ep-doc-slide-title");
      const slideSub = element("p", "ep-doc-slide-sub");
      const slideList = element("ul", "ep-doc-slide-points");
      frame.append(slideIdxBadge, slideHeading, slideSub, slideList);

      let current = 0;
      const labels = slides.map((s, i) => ({ index: i, title: `${String(i + 1).padStart(2, "0")} ${s.title.slice(0, 18)}` }));
      const rail = buildScrubberRail(scope, slides.length, labels, (idx) => showSlide(idx));
      const telemetry = mountTelemetry(`${telemetryText} | ${slides.length} ${t.slideUnit}`);

      function showSlide(idx) {
        current = Math.max(0, Math.min(slides.length - 1, idx));
        const s = slides[current];
        slideIdxBadge.textContent = `${String(current + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
        slideHeading.textContent = s.title;
        slideSub.textContent = s.subtitle || "";
        slideSub.hidden = !s.subtitle;
        slideList.replaceChildren(...(s.bullets || []).map((b) => element("li", "", b)));
        rail.setIndex(current);
      }

      listen(frame, "click", (e) => {
        const box = frame.getBoundingClientRect();
        if (e.clientX - box.left < box.width * 0.35) showSlide(current - 1);
        else showSlide(current + 1);
      });
      listen(frame, "keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); showSlide(current + 1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); showSlide(current - 1); }
      });

      shell.append(frame, rail.element, telemetry);
      stage.replaceChildren(shell);
      showSlide(0);
    }

    function renderEditorialDoc(blocks, telemetryText) {
      const shell = element("div", "ep-doc-folio-shell");
      const outline = element("nav", "ep-doc-outline");
      outline.setAttribute("aria-label", t.outline);
      const prose = element("div", "ep-doc-prose");
      prose.tabIndex = 0;
      renderDocumentBlocks(scope, blocks, prose, outline);
      if (!outline.childElementCount) outline.hidden = true;
      const body = element("div", "ep-doc-folio-body");
      body.append(outline, prose);
      const telemetry = mountTelemetry(telemetryText);
      shell.append(body, telemetry);
      stage.replaceChildren(shell);
    }

    function renderEpub(parsed, telemetryText) {
      const chaps = parsed.chapters || [];
      if (!chaps.length) { showPlaceholder(t.failed, false); return; }
      const shell = element("div", "ep-doc-folio-shell");
      const prose = element("div", "ep-doc-prose");
      prose.tabIndex = 0;
      const labels = chaps.map((c, i) => ({ index: i, title: c.title.slice(0, 22) }));
      const rail = buildScrubberRail(scope, chaps.length, labels, (idx) => showChap(idx));
      const telemetry = mountTelemetry(`${telemetryText} | ${chaps.length} ${t.chapterUnit}`);
      function showChap(idx) {
        const c = chaps[Math.max(0, Math.min(chaps.length - 1, idx))];
        renderDocumentBlocks(scope, c.blocks, prose, null);
        prose.scrollTop = 0;
        rail.setIndex(idx);
      }
      shell.append(prose, rail.element, telemetry);
      stage.replaceChildren(shell);
      showChap(0);
    }

    async function renderBufferByFormat(u8, telemetryBase) {
      const zipFormats = new Set(["docx", "xlsx", "pptx", "odt", "ods", "odp", "epub"]);
      if (format === "pdf") {
        const blob = new Blob([u8], { type: "application/pdf" });
        activeBlobUrl = URL.createObjectURL(blob);
        const frame = element("iframe", "ep-doc-frame");
        frame.title = title;
        frame.src = activeBlobUrl;
        stage.replaceChildren(frame, mountTelemetry(telemetryBase));
        return;
      }
      if (zipFormats.has(format)) {
        const zip = parseZipDirectory(u8);
        const meta = `${telemetryBase} | ZIP (${zip.size} entries)`;
        if (format === "docx") { renderEditorialDoc((await parseDocx(zip)).blocks, meta); return; }
        if (format === "xlsx") { renderSpreadsheet(await parseXlsx(zip), meta); return; }
        if (format === "pptx") { renderSlides(await parsePptx(zip), meta); return; }
        if (format === "epub") { renderEpub(await parseEpub(zip), meta); return; }
        const odf = await parseOdf(zip, format);
        if (odf.kind === "spreadsheet") renderSpreadsheet(odf, meta);
        else if (odf.kind === "slides") renderSlides(odf, meta);
        else renderEditorialDoc(odf.blocks, meta);
        return;
      }
      const rawText = decodeUtf8(u8).slice(0, 800000);
      if (format === "csv" || format === "tsv") {
        renderSpreadsheet(parseDelimited(rawText, format === "tsv" ? "\t" : ","), telemetryBase);
        return;
      }
      if (format === "rtf") {
        renderEditorialDoc(parseRtf(rawText).blocks, telemetryBase);
        return;
      }
      if (format === "md") {
        renderEditorialDoc(parseMarkdownToBlocks(rawText), telemetryBase);
        return;
      }
      const pre = element("pre", "ep-doc-text");
      pre.tabIndex = 0;
      pre.textContent = format === "json" ? (() => { try { return JSON.stringify(JSON.parse(rawText), null, 2); } catch { return rawText; } })() : rawText;
      stage.replaceChildren(pre, mountTelemetry(telemetryBase));
    }

    async function loadPreview(manual = false) {
      if (!previewable) { showPlaceholder(t.external, false); return; }
      if (!manual && (deferExplicit || isLowMode())) { showPlaceholder(t.deferred, true); return; }
      if (loaded) return;
      fetchScope?.dispose();
      fetchScope = scope.child();
      revokeBlob();
      loaded = true;
      root.dataset.epMediaLoaded = "";
      if (expandBtn) expandBtn.hidden = false;
      stage.replaceChildren();

      const progressBox = element("div", "ep-doc-placeholder");
      const statusEl = element("p", "ep-doc-status", t.loading);
      const barTrack = element("div", "ep-doc-progress");
      const barFill = element("span", "ep-doc-progress-fill");
      barTrack.append(barFill);
      progressBox.append(statusEl, barTrack);
      stage.append(progressBox);

      try {
        if (manifestUrl && engine.fetchChunked) {
          const chunked = await engine.fetchChunked(manifestUrl, {
            signal: fetchScope.signal,
            onProgress({ loadedChunks, totalChunks, percent }) {
              statusEl.textContent = `${t.loading} ${loadedChunks}/${totalChunks} (${percent}%)`;
              barFill.style.inlineSize = percent + "%";
            }
          });
          if (fetchScope.signal.aborted) return;
          if (chunked.manifest.strategy === "pages") {
            const totalPages = chunked.manifest.totalPages || chunked.manifest.chunks.length;
            const shell = element("div", "ep-doc-folio-shell");
            const prose = element("div", "ep-doc-prose");
            prose.tabIndex = 0;
            const labels = chapters.length
              ? chapters.map((c) => ({ index: Math.max(0, Math.min(totalPages - 1, (Number(c.page) || 1) - 1)), title: c.title }))
              : Array.from({ length: totalPages }, (_, i) => ({ index: i, title: `${i + 1}` }));
            const rail = buildScrubberRail(scope, totalPages, labels, (idx) => renderPage(idx));
            const telemetry = mountTelemetry("");

            async function renderPage(idx) {
              rail.setIndex(idx);
              prose.replaceChildren(element("p", "ep-doc-status", t.loading));
              const rec = chunked.fetchChunkMeta
                ? await chunked.fetchChunkMeta(idx, fetchScope.signal)
                : { bytes: await chunked.fetchChunk(idx, fetchScope.signal), url: chunked.manifest.chunks[idx]?.url || "", status: 200, cacheHit: false, ms: 0 };
              if (fetchScope.signal.aborted) return;
              const pageText = decodeUtf8(rec.bytes);
              if (format === "md") renderDocumentBlocks(scope, parseMarkdownToBlocks(pageText), prose, null);
              else {
                const pre = element("pre", "ep-doc-text", pageText);
                prose.replaceChildren(pre);
              }
              prose.scrollTop = 0;
              const kb = (rec.bytes.byteLength / 1024).toFixed(2);
              telemetry.textContent = `GET ${rec.url} | HTTP ${rec.status} | ${kb} KiB | Cache API: ${rec.cacheHit ? "HIT" : "MISS"} | ${rec.ms} ms`;
            }

            shell.append(prose, rail.element, telemetry);
            stage.replaceChildren(shell);
            await renderPage(0);
            announce(title);
            return;
          }
          const ab = await chunked.arrayBuffer();
          if (fetchScope.signal.aborted) return;
          const st = chunked.stats;
          const kb = (ab.byteLength / 1024).toFixed(2);
          const meta = st
            ? `CDN ${st.totalChunks} chunks (${kb} KiB) | HTTP 200 | Cache API ${st.cacheHits}/${st.totalChunks} HIT | ${st.elapsedMs} ms`
            : `CDN (${kb} KiB)`;
          await renderBufferByFormat(new Uint8Array(ab), meta);
          announce(title);
          return;
        }

        if (format === "pdf") {
          const frame = element("iframe", "ep-doc-frame");
          frame.title = title;
          frame.src = src;
          frame.loading = "lazy";
          frame.referrerPolicy = "no-referrer";
          stage.replaceChildren(frame, mountTelemetry(`PDF ${src}`));
          announce(title);
          return;
        }

        const t0 = performance.now();
        const res = await fetch(src, { signal: fetchScope.signal, credentials: "same-origin" });
        if (!res.ok) throw new Error(String(res.status));
        const ab = await res.arrayBuffer();
        if (fetchScope.signal.aborted) return;
        const ms = Math.max(1, Math.round(performance.now() - t0));
        const kb = (ab.byteLength / 1024).toFixed(2);
        const pathOnly = new URL(src, location.href).pathname;
        await renderBufferByFormat(new Uint8Array(ab), `GET ${pathOnly} | HTTP ${res.status} | ${kb} KiB | ${ms} ms`);
        announce(title);
      } catch {
        if (fetchScope?.signal.aborted) return;
        loaded = false;
        if (expandBtn) expandBtn.hidden = true;
        showPlaceholder(t.failed, true);
      }
    }

    if (expandBtn) listen(expandBtn, "click", () => setExpanded(!expanded));
    listen(root, "keydown", (e) => {
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement?.tagName !== "INPUT") {
        if (loaded) { e.preventDefault(); setExpanded(!expanded); }
      }
    });
    listen(document, "keydown", (e) => {
      if (e.key === "Escape" && expanded) setExpanded(false);
    });
    scope.on("data-saver:change", (detail) => {
      if (detail?.mode === "low" && !loaded) showPlaceholder(t.deferred, true);
    });
    if (!interactive || !previewable) {
      showPlaceholder(previewable ? t.load : t.external, false);
    } else if (deferExplicit || isLowMode()) {
      showPlaceholder(t.deferred, true);
    } else {
      const stopWatch = scope.visibility(root, (visible) => {
        if (visible && !loaded) {
          stopWatch?.();
          loadPreview(false);
        }
      }, { rootMargin: "240px 0px" });
    }
    return () => {
      fetchScope?.dispose();
      revokeBlob();
      setExpanded(false);
      expandBtn?.remove();
    };
  });
})();
