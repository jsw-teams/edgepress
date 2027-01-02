import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { copyFile, mkdir, open, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { escapeHtml } from "./html.js";

const VALID_CROP_POSITIONS = new Set([
  "attention", "entropy", "centre", "center",
  "north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest",
  "top", "right top", "right", "right bottom", "bottom", "left bottom", "left", "left top"
]);
const VALID_CROP_FORMATS = new Set(["webp", "avif", "jpeg", "png"]);
const VALID_CROP_FITS = new Set(["cover", "contain", "inside"]);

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

function setTagAttribute(tag, name, value) {
  const escaped = escapeHtml(String(value));
  const pattern = new RegExp("\\s" + name + "\\s*=\\s*(?:\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i");
  return pattern.test(tag)
    ? tag.replace(pattern, () => ` ${name}="${escaped}"`)
    : tag.replace(/\s*\/?>(?=$)/, (close) => ` ${name}="${escaped}"${close}`);
}

export function insertHeadEarly(html, fragment) {
  if (!fragment) return html;
  const viewport = /<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*>/i;
  if (viewport.test(html)) return html.replace(viewport, (tag) => `${tag}\n  ${fragment}`);
  const charset = /<meta\b[^>]*\bcharset\s*=[^>]*>/i;
  if (charset.test(html)) return html.replace(charset, (tag) => `${tag}\n  ${fragment}`);
  const headOpen = /<head\b[^>]*>/i;
  if (headOpen.test(html)) return html.replace(headOpen, (tag) => `${tag}\n  ${fragment}`);
  return html.replace(/<\/head\s*>/i, () => `${fragment}\n</head>`);
}

export function prioritizeMainContentImage(html, nonLcpPaths = null) {
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main\s*>/i);
  if (!main) return html;
  let prioritized = false;
  let content = main[0].replace(/<img\b[^>]*>/gi, (tag) => {
    if (prioritized) return tag;
    if (/\sfetchpriority=["']high["']/i.test(tag)) {
      prioritized = true;
      return setTagAttribute(tag, "decoding", "sync");
    }
    if (/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag)) return tag;
    if (/\sdata-ep-lcp=["']false["']/i.test(tag)) return tag;
    const rawSrc = imageAttribute(tag, "src");
    const deferredSrc = imageAttribute(tag, "data-ep-media-src");
    const deferredSrcset = imageAttribute(tag, "data-ep-media-srcset");
    const candidateSrc = rawSrc || deferredSrc;
    if (!candidateSrc && !deferredSrcset) return tag;
    if (nonLcpPaths && candidateSrc) {
      const cleanPath = candidateSrc.split(/[?#]/, 1)[0];
      if (nonLcpPaths.has(cleanPath)) return tag;
    }
    prioritized = true;
    let output = tag;
    if (!rawSrc && deferredSrc) output = setTagAttribute(output, "src", deferredSrc);
    if (!imageAttribute(output, "srcset") && deferredSrcset) output = setTagAttribute(output, "srcset", deferredSrcset);
    output = output.replace(/\sdata-ep-media-src(?:set)?\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return setTagAttribute(setTagAttribute(setTagAttribute(output, "loading", "eager"), "fetchpriority", "high"), "decoding", "sync");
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
    const sizes = imageAttribute(tag, "sizes")?.replace(/^\s*auto\s*,\s*/i, "");
    links.push(`<link rel="preload" as="image" href="${escapeHtml(src)}"${srcset ? ` imagesrcset="${escapeHtml(srcset)}"` : ""}${sizes ? ` imagesizes="${escapeHtml(sizes)}"` : ""} fetchpriority="high">`);
  }
  if (!links.length) {
    const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main\s*>/i)?.[0] || "";
    const videoMatch = main.match(/<video\b[^>]*>/i);
    const poster = videoMatch ? imageAttribute(videoMatch[0], "poster")?.replaceAll("&amp;", "&") : null;
    if (poster && !seen.has(poster) && !/^(?:data:|blob:|https?:|\/\/)/i.test(poster)) {
      seen.add(poster);
      links.push(`<link rel="preload" as="image" href="${escapeHtml(poster)}" fetchpriority="high">`);
    }
  }
  return links.length ? insertHeadEarly(html, links.join("\n  ")) : html;
}

function validateSizesString(rule, key) {
  if (typeof rule !== "string" || !rule.trim() || rule.length > 512 || /[<>{};"'\0-\x1f]/.test(rule)) {
    throw new Error("Invalid image sizes rule for " + key);
  }
  return rule.trim();
}

function parseAspect(value, key) {
  if (value == null) return null;
  if (Array.isArray(value) && value.length === 2) {
    const w = Number(value[0]);
    const h = Number(value[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && w / h >= 0.2 && w / h <= 5) {
      return { ratio: w / h, tag: `${Math.round(w * 100) / 100}x${Math.round(h * 100) / 100}`.replace(/[^0-9x.]/g, "") };
    }
    throw new Error("Invalid build.imageCrops aspect for " + key);
  }
  if (typeof value === "string") {
    const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/i.exec(value);
    if (m) return parseAspect([Number(m[1]), Number(m[2])], key);
    throw new Error("Invalid build.imageCrops aspect for " + key);
  }
  if (typeof value === "number" && Number.isFinite(value) && value >= 0.2 && value <= 5) {
    return { ratio: value, tag: `r${Math.round(value * 100)}` };
  }
  throw new Error("Invalid build.imageCrops aspect for " + key);
}

function normalizeCropRule(key, rule) {
  if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
    throw new Error("Invalid build.imageCrops rule for " + key);
  }
  if (!Array.isArray(rule.widths) || !rule.widths.length) {
    throw new Error("build.imageCrops." + key + " requires a non-empty widths array");
  }
  const widths = [...new Set(rule.widths.map((w) => {
    const n = Number(w);
    if (!Number.isInteger(n) || n < 32 || n > 2400) throw new Error("Invalid width in build.imageCrops for " + key);
    return n;
  }))].sort((a, b) => a - b);
  const aspect = parseAspect(rule.aspect, key);
  const position = rule.position ? String(rule.position).toLowerCase() : "attention";
  if (!VALID_CROP_POSITIONS.has(position)) throw new Error("Invalid position in build.imageCrops for " + key);
  const quality = rule.quality == null ? 80 : Number(rule.quality);
  if (!Number.isInteger(quality) || quality < 40 || quality > 95) throw new Error("Invalid quality in build.imageCrops for " + key);
  const format = rule.format ? String(rule.format).toLowerCase() : "webp";
  if (!VALID_CROP_FORMATS.has(format)) throw new Error("Invalid format in build.imageCrops for " + key);
  const fit = rule.fit ? String(rule.fit).toLowerCase() : (aspect ? "cover" : "inside");
  if (!VALID_CROP_FITS.has(fit)) throw new Error("Invalid fit in build.imageCrops for " + key);
  const sizes = rule.sizes != null ? validateSizesString(rule.sizes, key) : null;
  let routes = null;
  if (rule.routes !== undefined) {
    if (!Array.isArray(rule.routes) || rule.routes.some((r) => typeof r !== "string" || !r.startsWith("/"))) {
      throw new Error("Invalid routes in build.imageCrops for " + key);
    }
    routes = rule.routes.map((r) => r.trim());
  }
  const match = rule.match != null ? String(rule.match).trim() : null;
  const lcp = rule.lcp === false ? false : true;
  return { widths, aspect, position, quality, format, fit, sizes, routes, match, lcp };
}

function normalizeImageCrops(imageCrops) {
  if (imageCrops == null) return new Map();
  if (typeof imageCrops !== "object" || Array.isArray(imageCrops)) {
    throw new Error("build.imageCrops must map local images to crop rules");
  }
  const map = new Map();
  for (const [key, entry] of Object.entries(imageCrops)) {
    if (!/^\/[^/?#\\]/.test(key)) throw new Error("Invalid build.imageCrops key: " + key);
    const list = Array.isArray(entry) ? entry : [entry];
    map.set(key, list.map((rule) => normalizeCropRule(key, rule)));
  }
  return map;
}

function normalizeRouteKey(route) {
  const clean = String(route || "/").split(/[?#]/, 1)[0].replace(/\/{2,}/g, "/");
  return clean === "/" ? "/" : `${clean.replace(/\/+$/, "")}/`;
}

function routeMatches(route, pattern) {
  if (pattern.endsWith("*")) {
    const prefix = pattern.slice(0, -1);
    return normalizeRouteKey(route).startsWith(prefix);
  }
  return normalizeRouteKey(route) === normalizeRouteKey(pattern);
}

function selectCropRule(rules, route, tag) {
  if (!rules || !rules.length) return null;
  const isEssential = /\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag);
  const isPriority = /\sfetchpriority=["']high["']/i.test(tag);
  const classes = new Set(String(imageAttribute(tag, "class") || "").split(/\s+/).filter(Boolean));
  for (const rule of rules) {
    if (rule.routes && !rule.routes.some((pattern) => routeMatches(route, pattern))) continue;
    if (rule.match === "essential" && !isEssential) continue;
    if (rule.match === "content" && isEssential) continue;
    if (rule.match === "priority" && !isPriority) continue;
    if (rule.match && !["essential", "content", "priority"].includes(rule.match) && !classes.has(rule.match)) continue;
    return rule;
  }
  return null;
}

async function loadSharp(cwd, injectedSharp) {
  if (typeof injectedSharp === "function") return injectedSharp;
  if (cwd) {
    try {
      const req = createRequire(resolve(cwd, "package.json"));
      const mod = req("sharp");
      if (typeof (mod?.default || mod) === "function") return mod.default || mod;
    } catch {}
  }
  try {
    const mod = await import("sharp");
    if (typeof (mod?.default || mod) === "function") return mod.default || mod;
  } catch {}
  return null;
}

function formatExtension(format) {
  return format === "jpeg" ? ".jpg" : `.${format}`;
}

function targetDimensions(original, requestedWidth, aspect) {
  let width = Math.min(requestedWidth, original.width);
  let height;
  if (aspect) {
    height = Math.max(1, Math.round(width / aspect.ratio));
    if (height > original.height) {
      height = original.height;
      width = Math.max(1, Math.min(original.width, Math.round(height * aspect.ratio)));
    }
  } else {
    height = Math.max(1, Math.round(original.height * width / original.width));
  }
  return { width, height };
}

// Match only same-aspect, smaller siblings whose declared pixel width is real,
// and adaptively crop/resize page-tailored WebP variants when sharp is available.
export function createImagePipeline(outputDir, sizes = {}, options = {}) {
  const root = resolve(outputDir);
  if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) throw new Error("build.imageSizes must map local images to sizes");
  for (const [key, rule] of Object.entries(sizes)) {
    if (!/^\/[^/?#\\]/.test(key)) throw new Error("Invalid build.imageSizes rule for " + key);
    validateSizesString(rule, key);
  }
  const crops = normalizeImageCrops(options.imageCrops);
  const autoCrop = options.autoCrop !== false;
  const cacheRoot = options.cacheDir ? resolve(options.cacheDir, "image-cache") : null;
  const cache = new Map();
  const once = (key, fn) => {
    if (!cache.has(key)) cache.set(key, fn());
    return cache.get(key);
  };
  const sharpPromise = once("sharp", () => loadSharp(options.cwd, options.sharp));
  const header = (file) => once(file, () => imageHeader(file).catch((error) => {
    if (!["ENOENT", "EISDIR", "ENOTDIR"].includes(error.code)) throw error;
    return null;
  }));
  const fileStat = (file) => once("stat:" + file, () => stat(file).catch(() => null));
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
    return found.sort((a, b) => a - b);
  });

  async function ensureVariant(sharp, file, pathname, src, original, spec) {
    const dims = targetDimensions(original, spec.width, spec.aspect);
    const ext = formatExtension(spec.format);
    const aspectTag = spec.aspect ? `-c${spec.aspect.tag}` : "";
    const suffix = `${aspectTag}-${dims.width}${ext}`;
    const sourceExt = extname(file);
    const variantFile = file.slice(0, -sourceExt.length) + suffix;
    const variantUrl = src.replace(/\.[^.]+$/, () => suffix);
    await once("gen:" + variantFile, async () => {
      const info = await fileStat(file);
      const cacheKey = info
        ? createHash("sha256")
          .update(`w6s\0${pathname}\0${info.size}\0${Math.floor(info.mtimeMs)}\0${dims.width}x${dims.height}\0${spec.fit}\0${spec.position}\0${spec.format}\0${spec.quality}`)
          .digest("hex")
          .slice(0, 24)
        : null;
      const cachedFile = cacheRoot && cacheKey ? join(cacheRoot, `${cacheKey}${ext}`) : null;
      if (cachedFile) {
        try {
          await copyFile(cachedFile, variantFile);
          return;
        } catch {}
      }
      // Read into a Buffer so libvips never holds open OS file handles inside temporary staging directories on Windows.
      const sourceBytes = await once("bytes:" + file, () => readFile(file));
      let pipeline = sharp(sourceBytes).rotate().resize(dims.width, dims.height, {
        fit: spec.fit,
        position: spec.position,
        withoutEnlargement: true
      });
      if (spec.format === "webp") pipeline = pipeline.webp({ quality: spec.quality, effort: 6, smartSubsample: true });
      else if (spec.format === "avif") pipeline = pipeline.avif({ quality: spec.quality, effort: 4 });
      else if (spec.format === "jpeg") pipeline = pipeline.jpeg({ quality: spec.quality, mozjpeg: true });
      else if (spec.format === "png") pipeline = pipeline.png({ compressionLevel: 9 });
      const buffer = await pipeline.toBuffer();
      await writeFile(variantFile, buffer);
      if (cachedFile) {
        await mkdir(cacheRoot, { recursive: true });
        await writeFile(cachedFile, buffer).catch(() => {});
      }
    });
    return { url: variantUrl, width: dims.width, height: dims.height };
  }

  async function optimize(tag, targetDir, route = "/") {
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

    const isRaster = !/[?#,\s&]/.test(src) && /\.(?:webp|avif|png|jpe?g)$/i.test(src);
    const sharp = isRaster ? await sharpPromise : null;
    const cropRule = isRaster ? selectCropRule(crops.get(pathname), route, tag) : null;
    const isPriority = /\sfetchpriority=["']high["']/i.test(tag) && cropRule?.lcp !== false;
    const lazy = (cropRule?.lcp === false) || (imageAttribute(tag, "loading") !== "eager" && !/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag));

    if (sharp && cropRule && !/\s(?:data-ep-media-)?srcset\s*=/i.test(tag)) {
      const variants = [];
      const seenWidths = new Set();
      for (const requestedWidth of cropRule.widths) {
        const variant = await ensureVariant(sharp, file, pathname, src, original, {
          width: requestedWidth,
          aspect: cropRule.aspect,
          position: cropRule.position,
          quality: cropRule.quality,
          format: cropRule.format,
          fit: cropRule.fit
        });
        if (!seenWidths.has(variant.width)) {
          seenWidths.add(variant.width);
          variants.push(variant);
        }
      }
      variants.sort((a, b) => a.width - b.width);
      const largest = variants.at(-1);
      if (largest) {
        let output = tag;
        if (cropRule.lcp === false) {
          output = output.replace(/\sfetchpriority\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
        }
        output = setTagAttribute(output, deferred ? "data-ep-media-src" : "src", largest.url);
        output = setTagAttribute(output, "width", largest.width);
        output = setTagAttribute(output, "height", largest.height);
        if (isPriority) output = setTagAttribute(output, "decoding", "sync");
        else if (imageAttribute(output, "decoding") == null) output = setTagAttribute(output, "decoding", "async");
        if (imageAttribute(output, "loading") == null || cropRule.lcp === false) output = setTagAttribute(output, "loading", lazy ? "lazy" : "eager");
        if (variants.length > 1) {
          const srcset = variants.map((v) => `${v.url} ${v.width}w`).join(", ");
          output = setTagAttribute(output, deferred ? "data-ep-media-srcset" : "srcset", srcset);
          if (imageAttribute(output, "sizes") == null) {
            output = setTagAttribute(output, "sizes", (lazy ? "auto, " : "") + (cropRule.sizes || sizes[pathname] || "100vw"));
          }
        }
        return output;
      }
    }

    const attrs = [];
    const add = (name, value) => {
      if (imageAttribute(tag, name) == null) attrs.push(name + '="' + escapeHtml(value) + '"');
    };
    const width = Number(imageAttribute(tag, "width"));
    const height = Number(imageAttribute(tag, "height"));
    add("width", height > 0 ? Math.round(height * original.width / original.height) : original.width);
    add("height", width > 0 ? Math.round(width * original.height / original.width) : original.height);
    add("decoding", isPriority ? "sync" : "async");
    add("loading", lazy ? "lazy" : "eager");
    if (!/\s(?:data-ep-media-)?srcset\s*=/i.test(tag) && isRaster) {
      const widths = await siblings(file, original);
      if (widths.length) {
        const variants = widths.map((w) => src.replace(/\.[^.]+$/, (ext) => "-" + w + ext) + " " + w + "w");
        variants.push(src + " " + original.width + "w");
        add(deferred ? "data-ep-media-srcset" : "srcset", variants.join(", "));
        add("sizes", (lazy ? "auto, " : "") + (sizes[pathname] || "100vw"));
      } else if (sharp && autoCrop && original.width >= 960 && !/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag)) {
        const autoWidths = [480, 768, 1120].filter((w) => w < original.width * 0.88);
        if (autoWidths.length) {
          const generated = [];
          for (const w of autoWidths) {
            generated.push(await ensureVariant(sharp, file, pathname, src, original, {
              width: w, aspect: null, position: "attention", quality: 80, format: "webp", fit: "inside"
            }));
          }
          const variants = generated.map((v) => `${v.url} ${v.width}w`);
          variants.push(`${src} ${original.width}w`);
          add(deferred ? "data-ep-media-srcset" : "srcset", variants.join(", "));
          add("sizes", (lazy ? "auto, " : "") + (sizes[pathname] || "100vw"));
        }
      }
    }
    return attrs.length ? tag.replace(/\s*\/?>$/, (end) => " " + attrs.join(" ") + end) : tag;
  }

  return async (html, directory, route = "/") => {
    const pattern = /<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b(?:[^"'>]|"[^"]*"|'[^']*')*>/gi;
    const chunks = [];
    let offset = 0;
    for (const match of html.matchAll(pattern)) {
      if (!/^<img\b/i.test(match[0])) continue;
      chunks.push(html.slice(offset, match.index), await optimize(match[0], directory, route));
      offset = match.index + match[0].length;
    }
    chunks.push(html.slice(offset));
    return chunks.join("");
  };
}
