import { open, readFile, readdir } from "node:fs/promises";
import { basename, dirname, extname, resolve, sep } from "node:path";
import { escapeHtml } from "./html.js";

async function imageHeader(file) {
  const handle = await open(file, "r");
  try {
    const bytes = Buffer.allocUnsafe(65536);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    let dimensions = imageDimensions(bytes.subarray(0, bytesRead), extname(file).toLowerCase());
    if (!dimensions && bytesRead === bytes.length && bytes[0] === 255 && bytes[1] === 216) {
      dimensions = imageDimensions(await readFile(file), ".jpg");
    }
    return dimensions?.width > 0 && dimensions.height > 0 ? dimensions : null;
  } finally { await handle.close(); }
}

function imageDimensions(bytes, extension) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length >= 10 && (bytes.toString("ascii", 0, 6) === "GIF87a" || bytes.toString("ascii", 0, 6) === "GIF89a")) {
    return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
  }
  if (bytes.length >= 30 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    const kind = bytes.toString("ascii", 12, 16);
    if (kind === "VP8X") return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    if (kind === "VP8L" && bytes[20] === 0x2f) {
      return {
        width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8),
        height: 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10)
      };
    }
    if (kind === "VP8 " && bytes.length >= 30) {
      return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    }
  }
  if (extension === ".jpg" || extension === ".jpeg" || bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset++; continue; }
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
      if (offset + 2 > bytes.length) break;
      const size = bytes.readUInt16BE(offset);
      if (size < 2 || offset + size > bytes.length) break;
      if (size >= 7 && [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
      }
      offset += size;
    }
  }
  if (bytes.length >= 24 && bytes.toString("ascii").includes("ispe")) {
    const offset = bytes.indexOf("ispe");
    if (offset >= 0 && offset + 16 <= bytes.length) return { width: bytes.readUInt32BE(offset + 8), height: bytes.readUInt32BE(offset + 12) };
  }
  if (extension === ".svg" || bytes.toString("utf8", 0, 512).includes("<svg")) {
    const svg = bytes.toString("utf8");
    const tag = svg.match(/<svg\b[^>]*>/i)?.[0] || "";
    const read = (key) => Number(tag.match(new RegExp("\\b" + key + "=[\"']([0-9.]+)(?:px)?[\"']", "i"))?.[1]);
    let width = read("width"), height = read("height");
    if (!(width > 0 && height > 0)) {
      const viewBox = tag.match(/\bviewBox=["']\s*[-0-9.]+[ ,]+[-0-9.]+[ ,]+([0-9.]+)[ ,]+([0-9.]+)/i);
      if (viewBox) { width = Number(viewBox[1]); height = Number(viewBox[2]); }
    }
    if (width > 0 && height > 0) return { width: Math.round(width), height: Math.round(height) };
  }
  return null;
}

export function imageAttribute(tag, name) {
  const match = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

export function prioritizeMainContentImage(html) {
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main\s*>/i);
  if (!main) return html;
  let prioritized = false;
  let content = main[0].replace(/<img\b[^>]*>/gi, (tag) => {
    if (prioritized) return tag;
    if (/\sfetchpriority=["']high["']/i.test(tag)) { prioritized = true; return tag; }
    if (/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag)) return tag;
    const deferredSrc = imageAttribute(tag, "data-ep-media-src");
    const deferredSrcset = imageAttribute(tag, "data-ep-media-srcset");
    if (!imageAttribute(tag, "src") && !deferredSrc && !deferredSrcset) return tag;
    prioritized = true;
    const set = (name, value, source) => {
      const pattern = new RegExp("\\s" + name + "\\s*=\\s*(?:\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i");
      return pattern.test(source)
        ? source.replace(pattern, () => ` ${name}="${value}"`)
        : source.replace(/\s*\/?>(?=$)/, (close) => ` ${name}="${value}"${close}`);
    };
    let output = tag;
    if (!imageAttribute(output, "src") && deferredSrc) output = set("src", deferredSrc, output);
    if (!imageAttribute(output, "srcset") && deferredSrcset) output = set("srcset", deferredSrcset, output);
    output = output.replace(/\sdata-ep-media-src(?:set)?\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return set("fetchpriority", "high", set("loading", "eager", output));
  });
  // Both planes form a single illustration, including when scripts are disabled.
  content = content.replace(/(<div class="ep-planes"[^>]*><img\b[^>]*fetchpriority="high"[^>]*><img\b)(?![^>]*data-ep-essential)/i, "$1 data-ep-essential");
  return html.slice(0, main.index) + content + html.slice(main.index + main[0].length);
}

export function preloadPriorityImages(html) {
  const links = [];
  const seen = new Set([...html.matchAll(/<link\b[^>]*>/gi)]
    .filter((match) => /^preload$/i.test(imageAttribute(match[0], "rel") || "") && /^image$/i.test(imageAttribute(match[0], "as") || ""))
    .map((match) => imageAttribute(match[0], "href"))
    .filter(Boolean));
  for (const match of html.replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi, "").matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\bfetchpriority=["']high["']/i.test(tag)) continue;
    const src = imageAttribute(tag, "src")?.replaceAll("&amp;", "&");
    if (!src || seen.has(src) || /^(?:data:|blob:|https?:|\/\/)/i.test(src)) continue;
    seen.add(src);
    const srcset = imageAttribute(tag, "srcset")?.replaceAll("&amp;", "&");
    const sizes = imageAttribute(tag, "sizes");
    links.push(`<link rel="preload" as="image" href="${escapeHtml(src)}"${srcset ? ` imagesrcset="${escapeHtml(srcset)}"` : ""}${sizes ? ` imagesizes="${escapeHtml(sizes)}"` : ""} fetchpriority="high">`);
  }
  return links.length ? html.replace(/<\/head\s*>/i, () => links.join("\n") + "\n</head>") : html;
}

// Match only same-aspect, smaller siblings whose declared pixel width is real.
// Reuse directory and header reads across routes, including in concurrent builds.
export function createImagePipeline(outputDir, sizes = {}) {
  const root = resolve(outputDir);
  if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) throw new Error("build.imageSizes must map local images to sizes");
  for (const [key, rule] of Object.entries(sizes)) {
    if (!/^\/[^/?#\\]/.test(key) || typeof rule !== "string" || !rule.trim() || rule.length > 512 || /[<>{};"'\0-\x1f]/.test(rule)) {
      throw new Error("Invalid build.imageSizes rule for " + key);
    }
  }
  const cache = new Map();
  const once = (key, fn) => {
    if (!cache.has(key)) cache.set(key, fn());
    return cache.get(key);
  };
  const header = file => once(file, () => imageHeader(file).catch(error => {
    if (!["ENOENT", "EISDIR", "ENOTDIR"].includes(error.code)) throw error;
    return null;
  }));
  const siblings = (file, original) => once("variants:" + file, async () => {
    const dir = dirname(file);
    const ext = extname(file);
    const prefix = basename(file, ext) + "-";
    const files = await once("directory:" + dir, () => readdir(dir, { withFileTypes: true }));
    const found = [];
    for (const entry of files) {
      if (!entry.isFile() || !entry.name.startsWith(prefix) || !entry.name.endsWith(ext)) continue;
      const width = entry.name.slice(prefix.length, -ext.length);
      if (!/^[1-9]\d{1,4}$/.test(width) || Number(width) >= original.width) continue;
      const variant = await header(resolve(dir, entry.name));
      if (variant?.width === Number(width) && Math.abs(variant.height - original.height * variant.width / original.width) <= 1) {
        found.push(variant.width);
      }
    }
    return found.sort((a,b) => a - b);
  });

  async function optimize(tag, targetDir) {
    const deferred = imageAttribute(tag, "data-ep-media-src");
    const src = imageAttribute(tag, "src") || deferred;
    if (!src || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src)) return tag;
    let pathname;
    try { pathname = decodeURIComponent(src.split(/[?#]/, 1)[0]); } catch { return tag; }
    if (/[\0\\:]/.test(pathname)) return tag;
    const file = resolve(pathname.startsWith("/") ? root : targetDir, pathname.replace(/^\/+/, ""));
    if (!file.startsWith(root + sep)) return tag;
    const original = await header(file);
    if (!original) return tag;
    const attrs = [];
    const add = (name, value) => {
      if (imageAttribute(tag, name) == null) attrs.push(name + '="' + escapeHtml(value) + '"');
    };
    const width = Number(imageAttribute(tag, "width"));
    const height = Number(imageAttribute(tag, "height"));
    add("width", height > 0 ? Math.round(height * original.width / original.height) : original.width);
    add("height", width > 0 ? Math.round(width * original.height / original.width) : original.height);
    add("decoding", "async");
    const lazy = imageAttribute(tag, "loading") !== "eager" && !/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag);
    add("loading", lazy ? "lazy" : "eager");
    if (!/\s(?:data-ep-media-)?srcset\s*=/i.test(tag) && !/[?#,\s&]/.test(src) && /\.(?:webp|avif|png|jpe?g)$/i.test(src)) {
      const widths = await siblings(file, original);
      if (widths.length) {
        const variants = widths.map(w => src.replace(/\.[^.]+$/, ext => "-" + w + ext) + " " + w + "w");
        variants.push(src + " " + original.width + "w");
        add(deferred ? "data-ep-media-srcset" : "srcset", variants.join(", "));
        add("sizes", (lazy ? "auto, " : "") + (sizes[pathname] || "100vw"));
      }
    }
    return attrs.length ? tag.replace(/\s*\/?>$/, end => " " + attrs.join(" ") + end) : tag;
  }
  return async (html, directory) => {
    const pattern = /<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b(?:[^"'>]|"[^"]*"|'[^']*')*>/gi;
    const chunks = [];
    let offset = 0;
    for (const match of html.matchAll(pattern)) {
      if (!/^<img\b/i.test(match[0])) continue;
      chunks.push(html.slice(offset, match.index), await optimize(match[0], directory));
      offset = match.index + match[0].length;
    }
    chunks.push(html.slice(offset));
    return chunks.join("");
  };
}
