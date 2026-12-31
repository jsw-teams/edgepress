/**
 * EdgePress v2 增量构建引擎
 * - 递归扫描 Markdown 页面与文章，可通过 build.pagesDir 将页面放在 pages/<slug>/<language>.md
 * - SHA-256 增量哈希缓存：未修改文章跳过 Markdown 解析
 * - 输出：静态 HTML、指纹化/压缩 CSS & JS、搜索/RSS、robots.txt 与 sitemap.xml
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile, rm, stat, lstat } from "node:fs/promises";
import { validateSiteConfig } from "./config.js";
import { resolve, join, basename, extname, dirname, relative, sep, isAbsolute } from "node:path";
import { mapPool, parseFrontmatter, parseYaml, renderMarkdown, minifyCss, escapeHtml } from "./content.js";
import { loadTheme } from "./theme-engine.js";
import { assertAccessibleHtml, validateDesignTokens } from "./accessibility.js";
import { createFaviconIco } from "./favicon.js";
import { createBuiltInComponents } from "./components/index.js";
import { loadSiteComponents } from "./components/site.js";
import { emitComponentAssets } from "./components/assets.js";
import { languageName } from "./components/i18n.js";
import { writeTablerIconAssets } from "./tabler-icons.js";
import { formatDocumentUrl } from "./permalinks.js";
import { localeFamily } from "./components/i18n.js";
import { minifyJavaScript } from "./javascript-minifier.js";
import { isSafeObjectKey, parseSafeJson } from "./html.js";
import { annotateMediaDurations, createMediaMetadataIndex } from "./media-metadata.js";

function compactScript(source, config, profile = "") {
  if (config.build?.minifyJs === false && !profile) return source;
  // Named runtime profiles strip feature blocks before lightweight compaction.
  let input = profile === "solid"
    ? source.toString().replace(/\/\* @full-start \*\/[\s\S]*?\/\* @full-end \*\//g, "")
    : source.toString();
  if (["planes","surfaces"].includes(profile)) {
    input = input.replace(/\/\* @model-start \*\/[\s\S]*?\/\* @model-end \*\//, "");
    if (profile==="surfaces") input = input.replace(/\/\* @illustration-start \*\/[\s\S]*?\/\* @illustration-end \*\//, "");
  }
  if (profile === "host") input = input.replace(/\/\* @orbit-start \*\/[\s\S]*?\/\* @orbit-end \*\//g, "");
  if (profile) {
    input = `(() => { const EP_PLANES_ONLY = ${profile === "planes"}; const EP_SURFACES_ONLY = ${profile === "surfaces"}; const EP_MASCOT_ONLY = ${profile === "host"}; const EP_SOLID_ONLY = ${profile === "solid"};\n${input}\n})();`;
  }
  return config.build?.minifyJs === false ? input : minifyJavaScript(input);
}

function sha256(str) {
  return createHash("sha256").update(str).digest("hex").slice(0, 12);
}

function normalizeSiteBaseUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (![
      "http:", "https:"
    ].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash || url.pathname !== "/") return "";
    return url.origin;
  } catch { return ""; }
}

function ensureSkipLink(html, language) {
  if (/<a\b[^>]*\bhref\s*=\s*["']#main-content["'][^>]*>/i.test(html)) return html;
  const locale = String(language || "en").toLowerCase();
  const label = locale.startsWith("ja")
    ? "本文へ移動"
    : locale.startsWith("zh")
      ? (/-(?:tw|hk|mo)(?:-|$)/i.test(locale) ? "跳至主要內容" : "跳至主要内容")
      : "Skip to main content";
  const link = `<a class="ep-skip-link" href="#main-content">${label}</a>`;
  return html.replace(/<body\b[^>]*>/i, (body) => `${body}\n${link}`);
}

function normalizeVisibleText(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

function stripRedundantPageIntro(html, page = {}) {
  let output = String(html || "");
  const title = normalizeVisibleText(page.heading || page.title);
  const firstHeading = /<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/i.exec(output);
  if (title && firstHeading && normalizeVisibleText(firstHeading[3]) === title) {
    const id = firstHeading[2].match(/\bid\s*=\s*(["'])(.*?)\1/i)?.[2];
    const anchor = id ? `<span id="${escapeHtml(id)}" class="ep-anchor-target" aria-hidden="true"></span>` : "";
    output = output.slice(0, firstHeading.index) + anchor + output.slice(firstHeading.index + firstHeading[0].length);
  }

  const description = normalizeVisibleText(Object.hasOwn(page, "authoredDescription") ? page.authoredDescription : page.description || page.summary);
  if (description) {
    const paragraphs = [...output.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
    const duplicate = paragraphs.find((match) => normalizeVisibleText(match[1]) === description);
    if (duplicate) output = output.slice(0, duplicate.index) + output.slice(duplicate.index + duplicate[0].length);
  }
  return output;
}

function normalizeExplicitCanonical(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) return "";
    return url.href;
  } catch { return ""; }
}

function canonicalUrl(path, siteBaseUrl, explicitCanonical = "") {
  const explicit = normalizeExplicitCanonical(explicitCanonical);
  if (explicit) return explicit;
  if (!siteBaseUrl) return "";
  try { return new URL(path, `${siteBaseUrl}/`).href; } catch { return ""; }
}

function absoluteAssetUrl(value, siteBaseUrl) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim(), siteBaseUrl ? `${siteBaseUrl}/` : undefined);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch { return ""; }
}

function graphLocale(language) {
  try {
    const { language: code, region } = new Intl.Locale(language).maximize();
    return region ? `${code}_${region}` : "";
  } catch { return ""; }
}

function pageSeo(page, site, canonical, siteBaseUrl, translations) {
  const title = String(page.title || site.title || "");
  const description = String(page.description || page.summary || site.description || "");
  const locale = graphLocale(page.lang || site.language);
  const alternates = new Set(translations.map(doc => graphLocale(doc.lang)).filter(value => value && value !== locale));
  const [image, alt] = [
    [page.ogImage, page.ogImageAlt],
    [page.image, page.imageAlt],
    [page.cover, page.coverAlt],
    [site.ogImage, site.ogImageAlt]
  ].map(([src, label]) => [absoluteAssetUrl(src, siteBaseUrl), label]).find(([url]) => url) || [];
  const type = page.kind === "post" ? "article" : "website";
  const tags = [
    `<meta property="og:site_name" content="${escapeHtml(site.title || "")}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    description ? `<meta property="og:description" content="${escapeHtml(description)}">` : "",
    canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : "",
    locale ? `<meta property="og:locale" content="${escapeHtml(locale)}">` : "",
    ...Array.from(alternates, value => `<meta property="og:locale:alternate" content="${escapeHtml(value)}">`),
    image ? `<meta property="og:image" content="${escapeHtml(image)}">` : "",
    image && alt ? `<meta property="og:image:alt" content="${escapeHtml(alt)}">` : "",
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    description ? `<meta name="twitter:description" content="${escapeHtml(description)}">` : "",
    image ? `<meta name="twitter:image" content="${escapeHtml(image)}">` : "",
    image && alt ? `<meta name="twitter:image:alt" content="${escapeHtml(alt)}">` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`
  ].filter(Boolean).join("\n");
  const schema = {
    "@context": "https://schema.org",
    "@type": page.kind === "post" ? "BlogPosting" : "WebPage",
    name: title,
    headline: title,
    description,
    inLanguage: page.lang || site.language || "en",
    ...(canonical ? { url: canonical } : {}),
    ...(image ? { image: [image] } : {}),
    ...(page.kind === "post" && page.date ? { datePublished: String(page.date) } : {}),
    ...(page.kind === "post" && (page.author || site.author) ? { author: { "@type": "Person", name: String(page.author || site.author) } } : {}),
    ...(siteBaseUrl ? { isPartOf: { "@type": "WebSite", name: String(site.title || ""), url: siteBaseUrl } } : {})
  };
  const json = JSON.stringify(schema).replace(/[<>&\u2028\u2029]/g, (char) => ({ "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" })[char]);
  return { openGraphHtml: tags, jsonLdHtml: `<script type="application/ld+json">${json}</script>` };
}

async function renderEngineStamp() {
  const digest = createHash("sha256");
  for (const source of ["./build.js", "./config.js", "./content.js", "./html.js", "./markdown-parser.js", "./markdown.js", "./permalinks.js", "./theme-engine.js", "./design-system.js", "./media-metadata.js", "./accessibility.js", "./tabler-icons.js", "./runtime/core.js", "./runtime/language-detect.js", "./color-system.js", "./javascript-minifier.js", "./components/motion/motion.js", "./components/motion/experience.js", "./components/spatial/config.js", "./components/spatial/component.js", "./components/spatial/manager.css", "./components/spatial/manager.js", "./components/spatial/mascot.js", "./components/spatial/glb.js", "./components/spatial/layers.js", "./components/spatial/horizon.css", "./components/spatial/horizon.html"]) {
    digest.update(await readFile(new URL(source, import.meta.url)));
  }
  return digest.digest("hex").slice(0, 16);
}

async function listMarkdownFiles(dir) {
  return (await listFilesRecursively(dir)).filter((file) => extname(file).toLowerCase() === ".md");
}

async function listFilesRecursively(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listFilesRecursively(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

function documentSourceRoot(kind, contentDir, pagesDir) {
  return kind === "post" ? join(contentDir, "posts") : pagesDir;
}

function documentSlug(file, kind, language) {
  const stem = basename(file, ".md");
  if (kind === "page" && stem.toLowerCase() === String(language || "").toLowerCase()) {
    return basename(dirname(file));
  }
  return stem;
}

async function loadSiteData(contentDir) {
  const result = { default: {}, languages: {} };
  const root = join(contentDir, "data");
  for (const file of await listFilesRecursively(root)) {
    const ext = extname(file).toLowerCase();
    if (![".json", ".yml", ".yaml"].includes(ext)) continue;
    const relativePath = relative(root, file).replace(/\\/g, "/");
    const segments = relativePath.split("/");
    let target = result.default;
    if (segments.length > 1 && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(segments[0])) {
      if (!isSafeObjectKey(segments[0])) throw new Error(`Unsafe EdgePress data language: ${segments[0]}`);
      const language = segments.shift().toLowerCase();
      target = result.languages[language] ||= {};
    }
    const leaf = segments.pop().replace(/\.(?:json|ya?ml)$/i, "");
    const keyPath = [...segments, leaf];
    const source = await readFile(file, "utf8");
    if (!keyPath.every(isSafeObjectKey)) throw new Error(`Unsafe EdgePress data path: ${relativePath}`);
    const value = ext === ".json" ? parseSafeJson(source, `site data ${relativePath}`) : parseYaml(source);
    let cursor = target;
    for (const part of keyPath.slice(0, -1)) cursor = cursor[part] ||= {};
    cursor[keyPath.at(-1)] = value;
  }
  return result;
}

async function copyDirectory(source, destination) {
  let entries;
  try {
    entries = await readdir(source, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  await mkdir(destination, { recursive: true });
  await Promise.all(entries.map(async (entry) => {
    const from = join(source, entry.name);
    const to = join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to);
    else if (entry.isFile()) await copyFile(from, to);
  }));
}

async function listHtmlFiles(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listHtmlFiles(path) : entry.isFile() && /\.html?$/i.test(entry.name) ? [path] : [];
  }));
  return nested.flat(Infinity);
}

async function emptyBuildDirectory(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  for (const entry of entries) {
    const target = join(directory, entry.name);
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      await emptyBuildDirectory(target);
      try {
        await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
      } catch (error) {
        if (!["EBUSY", "EPERM"].includes(error.code)) throw error;
        const remaining = await readdir(target, { withFileTypes: true });
        if (remaining.some((item) => !item.isDirectory())) throw error;
      }
    } else {
      await rm(target, { force: true, maxRetries: 8, retryDelay: 100 });
    }
  }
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
      const size = bytes.readUInt16BE(offset);
      if (size < 2 || offset + size > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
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

function imageAttribute(tag, name) {
  const match = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

async function addImageDimensions(html, outputDir, targetDir, cache) {
  const root = resolve(outputDir);
  const images = [...html.matchAll(/<img\b[^>]*>/gi)];
  for (const match of images) {
    let tag = match[0];
    const width = imageAttribute(tag, "width");
    const height = imageAttribute(tag, "height");
    if (Number(width) > 0 && Number(height) > 0) continue;
    const source = imageAttribute(tag, "src") || imageAttribute(tag, "data-ep-media-src");
    if (!source || /^(?:data:|blob:|https?:|\/\/|#)/i.test(source)) continue;
    let pathname;
    try { pathname = decodeURIComponent(source.split(/[?#]/, 1)[0]); } catch { continue; }
    const file = resolve(pathname.startsWith("/") ? root : targetDir, pathname.replace(/^\/+/, ""));
    if (file !== root && !file.startsWith(root + sep)) continue;
    let dimensions = cache.get(file);
    if (dimensions === undefined) {
      try { dimensions = imageDimensions(await readFile(file), extname(file).toLowerCase()) || null; }
      catch (error) { if (error.code !== "ENOENT") throw error; dimensions = null; }
      cache.set(file, dimensions);
    }
    if (!dimensions) continue;
    const additions = [
      width === null ? `width="${dimensions.width}"` : "",
      height === null ? `height="${dimensions.height}"` : "",
      imageAttribute(tag, "decoding") === null ? 'decoding="async"' : "",
      imageAttribute(tag, "loading") === null
        ? (/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag) ? 'loading="eager"' : 'loading="lazy"')
        : ""
    ].filter(Boolean).join(" ");
    const updated = tag.replace(/\s*\/?>$/, (close) => " " + additions + close);
    html = html.replace(tag, updated);
  }
  return html;
}

function prioritizeMainContentImage(html) {
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main\s*>/i);
  if (!main) return html;
  let prioritized = false;
  let content = main[0].replace(/<img\b[^>]*>/gi, (tag) => {
    if (prioritized || /\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag)) return tag;
    const deferredSrc = imageAttribute(tag, "data-ep-media-src");
    const deferredSrcset = imageAttribute(tag, "data-ep-media-srcset");
    if (!imageAttribute(tag, "src") && !deferredSrc && !deferredSrcset) return tag;
    prioritized = true;
    const set = (name, value, source) => {
      const pattern = new RegExp("\\s" + name + "\\s*=\\s*(?:\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i");
      return pattern.test(source)
        ? source.replace(pattern, ` ${name}="${value}"`)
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

function localStylesheetUrl(reference, baseHref = "/") {
  try {
    const base = new URL(baseHref, "https://edgepress.local/");
    const url = new URL(reference, base);
    if (url.origin !== "https://edgepress.local" || !url.pathname.startsWith("/")) return null;
    return { href: `${url.pathname}${url.search}${url.hash}`, pathname: decodeURIComponent(url.pathname) };
  } catch { return null; }
}

async function inlineStylesheetImports(css, href, outputDir, stack = new Set()) {
  const imports = [...css.matchAll(/@import\s+(?:url\(\s*(['"]?)(.*?)\1\s*\)|(['"])(.*?)\3)\s*([^;]*);/gi)];
  if (!imports.length) return rewriteStylesheetUrls(css, href);
  let result = "";
  let offset = 0;
  for (const match of imports) {
    result += css.slice(offset, match.index);
    offset = match.index + match[0].length;
    const reference = String(match[2] ?? match[4] ?? "").trim();
    const media = String(match[5] || "").trim();
    const resolved = localStylesheetUrl(reference, href);
    if (!resolved) return null;
    const file = resolve(outputDir, resolved.pathname.replace(/^\/+/, ""));
    if (!file.startsWith(`${resolve(outputDir)}${sep}`) || stack.has(file)) return null;
    let child;
    try { child = await readFile(file, "utf8"); }
    catch { return null; }
    const nextStack = new Set(stack);
    nextStack.add(file);
    const expanded = await inlineStylesheetImports(child, resolved.href, outputDir, nextStack);
    if (expanded === null) return null;
    result += media ? `@media ${media}{${expanded}}` : expanded;
  }
  result += css.slice(offset);
  return rewriteStylesheetUrls(result, href);
}

function rewriteStylesheetUrls(css, href) {
  return css.replace(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi, (token, quote, quoted, unquoted) => {
    const reference = String(quoted ?? unquoted ?? "").trim();
    if (!reference || /^(?:data:|blob:|https?:|\/\/|#)/i.test(reference)) return token;
    const resolved = localStylesheetUrl(reference, href);
    return resolved ? `url("${resolved.href.replace(/"/g, "%22")}")` : token;
  });
}

async function bundleRenderBlockingStylesheets(html, outputDir, assetsOutDir, bundleCache = new Map()) {
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i);
  if (!head) return html;
  const links = [...head[0].matchAll(/<link\b[^>]*>/gi)].filter((match) => /^stylesheet$/i.test(imageAttribute(match[0], "rel") || ""));
  if (links.length < 2) return html;
  const replacements = new Map();
  let group = [];
  let previousEnd = 0;
  const flush = async () => {
    const entries = group;
    group = [];
    if (entries.length < 2 || entries.some(({ tag }) => /\s(?:media|disabled|integrity|crossorigin)\b/i.test(tag))) return;
    const hrefs = entries.map((entry) => imageAttribute(entry.tag, "href"));
    if (hrefs.some((href) => !href || !href.startsWith("/") || href.startsWith("//"))) return;
    const cacheKey = hrefs.join("\0");
    let filename = bundleCache.get(cacheKey);
    if (filename === undefined) {
      const chunks = [];
      for (const href of hrefs) {
        const resolved = localStylesheetUrl(href);
        if (!resolved) { bundleCache.set(cacheKey, null); return; }
        const file = resolve(outputDir, resolved.pathname.replace(/^\/+/, ""));
        if (!file.startsWith(`${resolve(outputDir)}${sep}`)) { bundleCache.set(cacheKey, null); return; }
        let source;
        try { source = await readFile(file, "utf8"); }
        catch { bundleCache.set(cacheKey, null); return; }
        const expanded = await inlineStylesheetImports(source, resolved.href, outputDir, new Set([file]));
        if (expanded === null) { bundleCache.set(cacheKey, null); return; }
        chunks.push(expanded);
      }
      const bundle = chunks.join("\n");
      filename = `ep-site.${sha256(bundle)}.css`;
      await mkdir(assetsOutDir, { recursive: true });
      await writeFile(join(assetsOutDir, filename), bundle, "utf8");
      bundleCache.set(cacheKey, filename);
    }
    if (!filename) return;
    replacements.set(entries[0].index, `<link rel="stylesheet" href="/assets/${filename}">`);
    for (const entry of entries.slice(1)) replacements.set(entry.index, "");
  };
  for (const link of links) {
    if (/<style\b/i.test(head[0].slice(previousEnd, link.index))) await flush();
    group.push({ index: link.index, tag: link[0] });
    previousEnd = link.index + link[0].length;
  }
  await flush();
  if (!replacements.size) return html;
  const bundledHead = head[0].replace(/<link\b[^>]*>/gi, (tag, index) => replacements.has(index) ? replacements.get(index) : tag);
  return html.slice(0, head.index) + bundledHead + html.slice(head.index + head[0].length);
}

function preloadPriorityImages(html) {
  const links = [];
  const seen = new Set([...html.matchAll(/<link\b[^>]*>/gi)]
    .filter((match) => /^preload$/i.test(imageAttribute(match[0], "rel") || "") && /^image$/i.test(imageAttribute(match[0], "as") || ""))
    .map((match) => imageAttribute(match[0], "href"))
    .filter(Boolean));
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\bfetchpriority=["']high["']/i.test(tag)) continue;
    const src = imageAttribute(tag, "src");
    if (!src || seen.has(src) || /^(?:data:|blob:|https?:|\/\/)/i.test(src)) continue;
    seen.add(src);
    const srcset = imageAttribute(tag, "srcset");
    const sizes = imageAttribute(tag, "sizes");
    links.push(`<link rel="preload" as="image" href="${escapeHtml(src)}"${srcset ? ` imagesrcset="${escapeHtml(srcset)}"` : ""}${sizes ? ` imagesizes="${escapeHtml(sizes)}"` : ""} fetchpriority="high">`);
  }
  return links.length ? html.replace(/<\/head\s*>/i, links.join("\n") + "\n</head>") : html;
}

function estimateReadMinutes(text) {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/\S+/g) || []).length;
  return Math.max(1, Math.ceil((cjk + words) / 350));
}

function buildNavHtml(navItems, currentPath) {
  const routeOrigin = "https://edgepress.invalid";
  const normalizeRoute = (value) => {
    try {
      const url = new URL(String(value || ""), routeOrigin);
      if (url.origin !== routeOrigin || url.hash) return null;
      const path = url.pathname.replace(/\/{2,}/g, "/");
      return path === "/" ? "/" : `${path.replace(/\/+$/, "")}/`;
    } catch { return null; }
  };
  const current = normalizeRoute(currentPath);
  const items = (navItems || []).map((item) => ({ item, path: normalizeRoute(item?.url) }));
  let currentIndex = -1;
  let currentPathLength = -1;
  if (current) for (const [index, candidate] of items.entries()) {
    if (!candidate.path || candidate.path === "/") {
      if (candidate.path === current && currentPathLength < 1) { currentIndex = index; currentPathLength = 1; }
      continue;
    }
    if ((candidate.path === current || current.startsWith(candidate.path)) && candidate.path.length > currentPathLength) {
      currentIndex = index;
      currentPathLength = candidate.path.length;
    }
  }
  return items
    .map(({ item }, index) => {
      const isCurrent = index === currentIndex;
      const aria = isCurrent ? ' aria-current="page"' : "";
      const isExt = /^https?:\/\//i.test(String(item.url || ""));
      const ext = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
      return `<a class="ep-nav-link" href="${escapeHtml(item.url)}"${aria}${ext}>${escapeHtml(item.label)}</a>`;
    })
    .join("");
}

function buildFooterLinkItems(links) {
  return (Array.isArray(links) ? links : []).map((item) => {
    if (!item || typeof item.label !== "string" || typeof item.url !== "string") return "";
    const external = /^https?:\/\//i.test(item.url);
    const rel = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a href="${escapeHtml(item.url)}"${rel}>${escapeHtml(item.label)}</a>`;
  }).filter(Boolean);
}

const UI_STRINGS = {
  en: { latest:"Latest updates", readMinutes:"min read", contents:"On this page", archive:"Archive", archiveCountPrefix:"Browse", archiveCountSuffix:"published posts", search:"Search", openSearch:"Open site search", searchLabel:"Search this site", searchPlaceholder:"Title, tag, or keyword", close:"Close", navigation:"Primary navigation", skipToContent:"Skip to content", menu:"Menu", menuOpen:"Open navigation", menuClose:"Close navigation", resources:"Site resources", rss:"RSS feed", sitemap:"Sitemap", privacy:"Privacy settings", themeLabel:"Appearance", themeLight:"Switch to light theme", themeDark:"Switch to dark theme", error404Title:"Page not found", error404Message:"This address does not point to a published page.", error403Title:"Access denied", error403Message:"You do not have permission to view this page.", error5xxTitle:"Service unavailable", error5xxMessage:"The site could not complete this request. Please try again later.", errorHome:"Return home" },
  "zh-CN": { latest:"近期动态", readMinutes:"分钟阅读", contents:"本页目录", archive:"文章归档", archiveCountPrefix:"共收录", archiveCountSuffix:"篇文章", search:"搜索", openSearch:"打开站内搜索", searchLabel:"搜索关键词", searchPlaceholder:"输入标题、标签或关键词", close:"关闭", navigation:"主导航", skipToContent:"跳转到正文", menu:"菜单", menuOpen:"展开导航", menuClose:"收起导航", resources:"站点资源", rss:"RSS 订阅", sitemap:"站点地图", privacy:"隐私设置", themeLabel:"外观", themeLight:"切换为浅色主题", themeDark:"切换为深色主题", error404Title:"页面不存在", error404Message:"这个地址没有对应的已发布页面。", error403Title:"无权访问", error403Message:"你没有权限查看此页面。", error5xxTitle:"服务暂不可用", error5xxMessage:"网站暂时无法完成此请求，请稍后重试。", errorHome:"返回首页" },
  "zh-TW": { latest:"近期動態", readMinutes:"分鐘閱讀", contents:"本頁目錄", archive:"文章歸檔", archiveCountPrefix:"共收錄", archiveCountSuffix:"篇文章", search:"搜尋", openSearch:"開啟站內搜尋", searchLabel:"搜尋關鍵字", searchPlaceholder:"輸入標題、標籤或關鍵字", close:"關閉", navigation:"主導覽", skipToContent:"跳至正文", menu:"選單", menuOpen:"展開導覽", menuClose:"收合導覽", resources:"網站資源", rss:"RSS 訂閱", sitemap:"網站地圖", privacy:"隱私設定", themeLabel:"外觀", themeLight:"切換為淺色主題", themeDark:"切換為深色主題", error404Title:"找不到頁面", error404Message:"這個網址沒有對應的已發布頁面。", error403Title:"無權存取", error403Message:"你沒有權限查看此頁面。", error5xxTitle:"服務暫時無法使用", error5xxMessage:"網站暫時無法完成此請求，請稍後再試。", errorHome:"返回首頁" },
  ja: { latest:"最近の更新", readMinutes:"分で読めます", contents:"目次", archive:"記事一覧", archiveCountPrefix:"公開記事", archiveCountSuffix:"件", search:"検索", openSearch:"サイト内検索を開く", searchLabel:"サイト内を検索", searchPlaceholder:"タイトル、タグ、キーワード", close:"閉じる", navigation:"メインナビゲーション", skipToContent:"本文へ移動", menu:"メニュー", menuOpen:"ナビゲーションを開く", menuClose:"ナビゲーションを閉じる", resources:"サイト情報", rss:"RSS", sitemap:"サイトマップ", privacy:"プライバシー設定", themeLabel:"外観", themeLight:"ライトテーマに切り替え", themeDark:"ダークテーマに切り替え", error404Title:"ページが見つかりません", error404Message:"このアドレスに公開済みのページはありません。", error403Title:"アクセスできません", error403Message:"このページを表示する権限がありません。", error5xxTitle:"サービスを利用できません", error5xxMessage:"リクエストを完了できませんでした。しばらくしてからもう一度お試しください。", errorHome:"ホームに戻る" }
};

function selectLocaleValue(value, locale, fallback = []) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "object") return value;
  const tag = String(locale || "en");
  return value[tag] || value[tag.toLowerCase()] || value[tag.split("-")[0]] || value.default || fallback;
}

function projectTitleMap(projects) {
  return new Map((Array.isArray(projects) ? projects : [])
    .filter((project) => project && typeof (project.slug || project.id) === "string" && typeof project.title === "string")
    .map((project) => [project.slug || project.id, project.title]));
}

function categoryLabelFor(category, projectTitles, labels, language, hiddenCategories = []) {
  const key = String(Array.isArray(category) ? category[0] || "" : category || "").trim();
  if (Array.isArray(hiddenCategories) && hiddenCategories.some((value) => String(value).trim().toLocaleLowerCase() === key.toLocaleLowerCase())) return "";
  return selectLocaleValue(labels?.[key], language, projectTitles.get(key) || key);
}

function renderPostNavigation(post, posts, language, defaultLanguage) {
  if (!post?.url || posts.length < 2) return "";
  const index = posts.findIndex((item) => item.url === post.url);
  if (index < 0) return "";
  const family = localeFamily(language);
  const labels = family === "zh-CN"
    ? { nav: "文章阅读导航", newer: "较新的文章", older: "较早的文章", archive: "返回归档" }
    : family === "zh-TW"
      ? { nav: "文章閱讀導覽", newer: "較新的文章", older: "較早的文章", archive: "返回彙整" }
      : family === "zh-SG"
        ? { nav: "文章阅读导航", newer: "较新的文章", older: "较早的文章", archive: "返回归档" }
        : { nav: "Article navigation", newer: "Newer essay", older: "Older essay", archive: "All essays" };
  const normalizedLanguage = String(language || "en").toLowerCase();
  const normalizedDefault = String(defaultLanguage || "en").toLowerCase();
  const archiveUrl = normalizedLanguage === normalizedDefault ? "/archives/" : `/${normalizedLanguage}/archives/`;
  const link = (target, label, relation) => target
    ? `<a class="ep-post-navigation__link ep-post-navigation__link--${relation}" rel="${relation}" href="${escapeHtml(target.url)}"><span class="ep-post-navigation__direction">${labels[label]}</span><span class="ep-post-navigation__title">${escapeHtml(target.title)}</span></a>`
    : "";
  return `<nav class="ep-post-navigation" aria-label="${labels.nav}"><div class="ep-post-navigation__items">${link(posts[index - 1], "newer", "prev")}${link(posts[index + 1], "older", "next")}</div><a class="ep-post-navigation__archive" href="${archiveUrl}">${labels.archive}</a></nav>`;
}

function uniquePostsByRoute(posts) {
  const seen = new Set();
  return posts.filter((post) => {
    const route = String(post.url || post.canonical || "")
      .split(/[?#]/, 1)[0]
      .replace(/\/+$/, "");
    const key = route || JSON.stringify([post.date || "", post.title || "", post.category || ""]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildRecentPostGroups(posts, options, language, projects = []) {
  const groupBy = options?.groupBy;
  if (groupBy === "year") {
    const requestedLimit = Number(options.perGroup);
    const perGroup = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 20) : 6;
    const grouped = new Map();
    for (const post of posts) {
      const year = String(post.date || "").slice(0, 4);
      if (!/^\d{4}$/.test(year)) continue;
      if (!grouped.has(year)) grouped.set(year, []);
      const entries = grouped.get(year);
      if (entries.length < perGroup) entries.push(post);
    }
    return [...grouped.entries()].map(([year, entries]) => ({
      groupId: `home-feed-year-${year}`,
      title: year,
      posts: entries
    }));
  }
  if (groupBy !== "category") return [];
  const requestedLimit = Number(options.perGroup);
  const perGroup = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 20) : 3;
  const grouped = new Map();
  for (const post of posts) {
    const category = Array.isArray(post.categories) ? post.categories[0] : post.category;
    const key = String(category || "").trim();
    if (!key) continue;
    if (!grouped.has(key)) grouped.set(key, []);
    const entries = grouped.get(key);
    if (entries.length < perGroup) entries.push(post);
  }

  const projectTitles = projectTitleMap(projects);
  return [...grouped.entries()].map(([key, entries], index) => {
    const words = key.replace(/[-_]+/g, " ");
    const fallback = projectTitles.get(key) || words.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
    const title = selectLocaleValue(options.labels?.[key], language, fallback);
    const id = key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group-" + sha256(key);
    return { groupId: "home-feed-" + id, title: String(title || fallback), posts: entries };
  });
}

const APPEARANCE_STRINGS = {
  en: { system: "System", light: "Light", dark: "Dark" },
  "zh-CN": { system: "跟随系统", light: "浅色", dark: "深色" },
  "zh-TW": { system: "跟隨系統", light: "淺色", dark: "深色" },
  ja: { system: "システム", light: "ライト", dark: "ダーク" }
};

function uiFor(locale) {
  const tag = String(locale || "en");
  const normalized = tag.toLowerCase();
  if (UI_STRINGS[tag]) return UI_STRINGS[tag];
  if (normalized.startsWith("zh-tw") || normalized.startsWith("zh-hk") || normalized.startsWith("zh-hant")) return UI_STRINGS["zh-TW"];
  if (normalized.startsWith("zh")) return UI_STRINGS["zh-CN"];
  if (normalized.startsWith("ja")) return UI_STRINGS.ja;
  return UI_STRINGS.en;
}

function formatDate(value, locale) {
  try {
    const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return String(value || "");
    return new Intl.DateTimeFormat(locale || "en", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  } catch { return String(value || ""); }
}

function normalizeSitemapDate(value) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const source = String(value).trim();
  if (!source) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(source)) {
    const date = new Date(`${source}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === source ? source : "";
  }
  const date = new Date(source);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function pageDirection(language, configured) {
  if (configured === "rtl" || configured === "ltr") return configured;
  return /^(?:ar|fa|he|ur|ps|ku|sd)(?:-|$)/i.test(String(language || "")) ? "rtl" : "ltr";
}

function deferPageMedia(html, manualLabel = "Open media") {
  const attrPattern = (name) => new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
  const decodeAttribute = (value) => value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
  const getAttr = (tag, name) => {
    const match = tag.match(attrPattern(name));
    return match ? decodeAttribute(match[1] ?? match[2] ?? match[3] ?? "") : null;
  };
  const removeAttr = (tag, name) => tag.replace(attrPattern(name), "");
  const eligible = (value) => value !== null && value !== "" && !/^(?:data:|blob:|#)/i.test(value);
  const safeManualUrl = (value) => {
    const candidate = String(value || "");
    if (!candidate || candidate.includes("\\") || /[\u0000-\u001f]/.test(candidate)) return "";
    const isAbsoluteWebUrl = /^https?:\/\//i.test(candidate);
    try {
      const url = new URL(candidate, "https://edgepress.invalid/");
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
      if (url.origin === "https://edgepress.invalid" && !candidate.startsWith("//")) return candidate;
      return isAbsoluteWebUrl ? url.href : "";
    } catch { return ""; }
  };
  return html.replace(/<(?:img|source|video|audio|iframe)\b[^>]*>/gi, (tag) => {
    if (/\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag) || /\sfetchpriority\s*=\s*(?:"high"|'high'|high)(?:\s|\/?>)/i.test(tag)) return tag;
    const name = tag.match(/^<\s*([a-z]+)/i)?.[1]?.toLowerCase();
    const attrs = name === "img" || name === "source" ? ["src", "srcset"] : name === "video" ? ["src", "poster"] : ["src"];
    const saved = attrs.map((attr) => [attr, getAttr(tag, attr)]).filter(([, value]) => eligible(value));
    if (!saved.length || /\sdata-ep-media-(?:src|srcset|poster)=/i.test(tag)) return tag;
    let output = tag;
    for (const [attr] of saved) output = removeAttr(output, attr);
    if (name === "img") {
      const currentClass = getAttr(output, "class");
      const classes = new Set(String(currentClass || "").split(/\s+/).filter(Boolean));
      classes.add("ep-media-deferred");
      if (currentClass === null) output = output.replace(/(\s*\/?>)$/, ` class="ep-media-deferred"$1`);
      else output = output.replace(attrPattern("class"), ` class="${escapeHtml([...classes].join(" "))}"`);
    }
    if ((name === "img" || name === "iframe") && getAttr(output, "loading") === null) output = output.replace(/(\s*\/?>)$/, ' loading="lazy"$1');
    if ((name === "video" || name === "audio") && getAttr(output, "preload") === null) output = output.replace(/(\s*\/?>)$/, ' preload="none"$1');
    const mediaAttrs = saved.map(([attr, value]) => ' data-ep-media-' + attr + '="' + escapeHtml(value) + '"').join("");
    output = output.replace(/(\s*\/?>)$/, mediaAttrs + "$1");
    const direct = saved.find(([attr]) => attr === "src") || saved.find(([attr]) => attr === "poster") || saved.find(([attr]) => attr === "srcset");
    const target = safeManualUrl(direct?.[1]?.split(",")[0]?.trim().split(/\s+/)[0]);
    if (!target) return output;
    const alt = getAttr(tag, "alt");
    const text = alt ? `${manualLabel}: ${alt}` : manualLabel;
    return `${output}<noscript><a class="ep-media-manual-link" href="${escapeHtml(target)}">${escapeHtml(text)}</a></noscript>`;
  });
}
function routeAssetTags(entries, kind, route) {
  if (entries === undefined) return "";
  const field = kind === "module" ? "src" : "href";
  const configName = kind === "module" ? "clientModules" : "stylesheets";
  if (!Array.isArray(entries)) throw new Error(`site.${configName} must be an array`);
  const tags = [];
  const validRoute = (path) => typeof path === "string" && (path === "/" || (
    path.startsWith("/") && path.endsWith("/") && !path.includes("..") &&
    !path.includes("?") && !path.includes("#") && !path.includes("\\") && !/\s/.test(path)
  ));
  for (const entry of entries) {
    const url = String(typeof entry === "string" ? entry : entry?.[field] || "").trim();
    const routes = typeof entry === "object" && entry !== null ? entry.routes : null;
    if (!url.startsWith("/") || url.startsWith("//") || /[\\?#\s"'<>\u0000-\u001f]/.test(url) || url.split("/").includes("..")) {
      throw new Error(`Invalid trusted site ${kind} URL: ${url || "(empty)"}`);
    }
    const invalidRoutes = routes !== null && routes !== undefined && (
      !Array.isArray(routes) || routes.some((path) => !validRoute(path))
    );
    if (invalidRoutes) {
      throw new Error(`Invalid routes for trusted site ${kind}: ${url}`);
    }
    if (routes && !routes.includes(route)) continue;
    const tag = kind === "module"
      ? `<script type="module" src="${escapeHtml(url)}"></script>`
      : `<link rel="stylesheet" href="${escapeHtml(url)}">`;
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags.join("\n");
}

async function fingerprintTrustedSiteAssets(config, cwd, outputDir) {
  const roots = [config.build?.staticDir, config.build?.assetsDir]
    .filter((directory) => typeof directory === "string" && directory.trim())
    .map((directory) => resolve(cwd, directory));
  const fingerprintedUrls = new Set();
  const mapEntries = async (entries, kind) => {
    if (!Array.isArray(entries)) return entries;
    const field = kind === "module" ? "src" : "href";
    const mapped = [];
    for (const entry of entries) {
      const url = String(typeof entry === "string" ? entry : entry?.[field] || "").trim();
      const extension = extname(url).toLowerCase();
      if (!url.startsWith("/") || url.startsWith("//") || ![".css", ".js", ".mjs"].includes(extension) || /[?#\\\s"'<>\u0000-\u001f]/.test(url)) {
        mapped.push(entry);
        continue;
      }

      let relativePath;
      try { relativePath = decodeURIComponent(url.slice(1)); }
      catch { mapped.push(entry); continue; }
      if (!relativePath || relativePath.includes("\\") || relativePath.split("/").some((part) => !part || part === "." || part === "..")) {
        mapped.push(entry);
        continue;
      }

      let sourcePath = "";
      for (const root of roots) {
        const candidate = resolve(root, relativePath);
        if (!candidate.startsWith(`${root}${sep}`)) continue;
        try {
          if ((await stat(candidate)).isFile()) { sourcePath = candidate; break; }
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
      if (!sourcePath) { mapped.push(entry); continue; }

      const raw = await readFile(sourcePath);
      const bytes = kind === "module" ? compactScript(raw, config) : raw;
      const sourceExtension = extname(relativePath);
      const outputName = `${basename(relativePath, sourceExtension)}.${sha256(bytes)}${sourceExtension}`;
      const outputRelativePath = join(dirname(relativePath), outputName);
      const outputPath = resolve(outputDir, outputRelativePath);
      if (!outputPath.startsWith(`${resolve(outputDir)}${sep}`)) {
        mapped.push(entry);
        continue;
      }
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, bytes);
      const fingerprintedUrl = `/${outputRelativePath.split(sep).join("/")}`;
      fingerprintedUrls.add(fingerprintedUrl);
      mapped.push(typeof entry === "string" ? fingerprintedUrl : { ...entry, [field]: fingerprintedUrl });
    }
    return mapped;
  };

  if (!config.site || typeof config.site !== "object") return { stylesheets: undefined, clientModules: undefined };
  const stylesheets = await mapEntries(config.site.stylesheets, "stylesheet");
  const clientModules = await mapEntries(config.site.clientModules, "module");
  if (fingerprintedUrls.size) {
    const headersPath = join(outputDir, "_headers");
    try {
      const headers = await readFile(headersPath, "utf8");
      const rules = [...fingerprintedUrls]
        .map((url) => `${url}\n  Cache-Control: public, max-age=31536000, immutable`)
        .join("\n\n");
      await writeFile(headersPath, `${headers.trimEnd()}\n\n${rules}\n`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return { stylesheets, clientModules };
}

export async function buildSite(config, cwd = process.cwd(), options = {}) {
  const t0 = performance.now();
  validateSiteConfig(config);
  const rawSettings = await readFile(join(cwd, "components.json"), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return "{}";
  });
  const settings = parseSafeJson(rawSettings.replace(/^\uFEFF/, ""), "components.json");
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid components.json root object");
  if (settings.consentFile) {
    if (typeof settings.consentFile !== "string" || !isSafeObjectKey(settings.consentFile) || !/^[a-z0-9_-]+\.json$/i.test(settings.consentFile)) throw new Error("Invalid consent file name");
    const consentSource = await readFile(join(cwd, settings.consentFile), "utf8");
    settings.consent = parseSafeJson(consentSource.replace(/^\uFEFF/, ""), "consent settings");
    delete settings.consentFile;
  }
  const merged = { ...config.components };
  for (const [name, value] of Object.entries(settings)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid component settings: " + name);
    merged[name] = { ...merged[name], ...value };
  }
  config = { ...config, components: merged };
  const engineStamp = await renderEngineStamp();
  const siteBaseUrl = normalizeSiteBaseUrl(config.site?.url);
  const contentDir = resolve(cwd, config.build?.contentDir || "content");
  const pagesDir = resolve(cwd, config.build?.pagesDir || join(contentDir, "pages"));
  const siteDataFiles = await loadSiteData(contentDir);
  const themesDir = resolve(cwd, config.build?.themesDir || "themes");
  const projectRoot = resolve(cwd);
  const outputDir = resolve(projectRoot, config.build?.outputDir || "dist");
  const projectFromOutput = relative(outputDir, projectRoot);
  const outputContainsProject = !projectFromOutput || (!isAbsolute(projectFromOutput) && projectFromOutput !== ".." && !projectFromOutput.startsWith(`..${sep}`));
  if (outputContainsProject) {
    throw new Error(`Build output directory must not contain the project root: ${outputDir}`);
  }
  const cacheDir = resolve(cwd, config.build?.cacheDir || ".edgepress");
  const inputDirectories = [contentDir, pagesDir, themesDir, cacheDir,
    ...[config.build?.staticDir, config.build?.assetsDir].filter(Boolean).map((path) => resolve(cwd, path))];
  const overlapsInput = inputDirectories.some((inputDir) => {
    const outputFromInput = relative(inputDir, outputDir);
    const inputFromOutput = relative(outputDir, inputDir);
    const isInside = (path) => !isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`);
    return !outputFromInput || isInside(outputFromInput) || !inputFromOutput || isInside(inputFromOutput);
  });
  if (overlapsInput) {
    throw new Error(`Build output directory overlaps a source or cache directory: ${outputDir}`);
  }
  try {
    const outputInfo = await lstat(outputDir);
    if (outputInfo.isSymbolicLink() || !outputInfo.isDirectory()) {
      throw new Error(`Build output path must be a real directory: ${outputDir}`);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const builtIns = createBuiltInComponents(config);
  const searchPlugin = builtIns.search;
  const consentPlugin = builtIns.consent;
  const rssPlugin = builtIns.rss;
  const robotsPlugin = builtIns.robots;
  const sitemapPlugin = builtIns.sitemap;
  const tocPlugin = builtIns.toc;
  const dataSaverPlugin = builtIns.dataSaver;
  const spatialPlugin = builtIns.spatial;
  const consentEnabled = consentPlugin.enabled;
  const rssEnabled = rssPlugin.enabled;
  const robotsEnabled = robotsPlugin.enabled;
  const sitemapEnabled = sitemapPlugin.enabled;
  const llmsEnabled = config.components?.llms?.enabled !== false;
  const rssLinkEnabled = rssEnabled && rssPlugin.showLink;
  const sitemapLinkEnabled = sitemapEnabled && sitemapPlugin.showLink;
  const dataSaverSource = config.components?.dataSaver ?? null;
  const dataSaverEnabled = dataSaverPlugin.enabled;
  const postNavigationEnabled = config.components?.postNavigation?.enabled === true;
  const siteSearchEnabled = searchPlugin.enabled;
  const concurrency = config.build?.concurrency || 8;
  const generatedHtmlPaths = new Set();
  const copiedHtmlPaths = new Set();

  await mkdir(outputDir, { recursive: true });
  await emptyBuildDirectory(outputDir);
  await mkdir(cacheDir, { recursive: true });
  for (const directory of [config.build?.staticDir, config.build?.assetsDir].filter(Boolean)) {
    const source = resolve(cwd, directory);
    await copyDirectory(source, outputDir);
    for (const file of await listHtmlFiles(source)) {
      copiedHtmlPaths.add(relative(source, file).split(sep).join("/"));
    }
  }
  const mediaMetadata = await createMediaMetadataIndex([config.build?.staticDir, config.build?.assetsDir], cwd);
  await writeFile(join(outputDir, "media-metadata.json"), JSON.stringify(mediaMetadata), "utf8");
  let hasCustomFavicon = false;
  for (const sourceDir of [config.build?.staticDir, config.build?.assetsDir].filter(Boolean)) {
    try {
      hasCustomFavicon ||= (await stat(resolve(cwd, sourceDir, "favicon.ico"))).isFile();
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (!hasCustomFavicon) {
    await writeFile(join(outputDir, "favicon.ico"), createFaviconIco(config.site, config.theme?.tokens));
  }

  // 1. 加载增量解析缓存
  const cacheFile = join(cacheDir, "render-cache.json");
  let renderCache = {};
  if (config.build?.incremental !== false) {
    try {
      renderCache = parseSafeJson(await readFile(cacheFile, "utf8"), "render cache");
    } catch {
      renderCache = {};
    }
  }
  const nextCache = {};

  // 2. 加载主题（含 extends 继承链、Token 覆盖与 Hooks）
  const theme = await loadTheme(
    themesDir,
    config.theme?.name || "canvas",
    config.theme?.tokens,
    config.theme?.darkTokens,
    {
      ...(config.theme?.config || {}),
      ...(config.theme?.palette ? { palette: config.theme.palette } : {}),
      ...(config.theme?.primaryColor ? { primaryColor: config.theme.primaryColor } : {}),
      ...(config.theme?.design ? { design: config.theme.design } : {}),
      ...(config.theme?.spatial ? { spatial: config.theme.spatial } : {})
    }
  );
  const siteComponents = await loadSiteComponents(config, cwd, theme);
  validateDesignTokens(theme.tokens, String(config.site?.title || config.site?.url || "site"));
  if (Object.keys(theme.darkTokens || {}).length) validateDesignTokens({ ...theme.tokens, ...theme.darkTokens }, `${String(config.site?.title || config.site?.url || "site")} (dark)`);
  await theme.runHook("beforeBuild", { config, cwd, outputDir, contentDir, pagesDir, startedAt: t0 });
  await siteComponents.run("beforeBuild", config, { cwd, outputDir, contentDir, pagesDir, theme });

  // 3. 处理并写入主题静态资源（CSS 自动压缩）
  const assetMap = await theme.collectThemeAssets();
  const assetsOutDir = join(outputDir, "assets");
  await mkdir(assetsOutDir, { recursive: true });

  const themeAssetManifestFile = join(cacheDir, "theme-assets.json");
  try {
    const previous = parseSafeJson(await readFile(themeAssetManifestFile, "utf8"), "theme asset manifest");
    for (const name of Array.isArray(previous) ? previous : []) {
      if (typeof name === "string" && !name.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
        const stale = resolve(assetsOutDir, name);
        if (stale.startsWith(`${resolve(assetsOutDir)}${sep}`)) await rm(stale, { force: true });
      }
    }
  } catch {}

  const siteAssets = await fingerprintTrustedSiteAssets(config, cwd, outputDir);
  siteAssets.stylesheets ||= [];
  siteAssets.clientModules ||= [];
  const componentAssets = await emitComponentAssets(siteComponents.assets, cwd, assetsOutDir);

  const stylesheets = [];
  const scripts = [];
  const themeAssetNames = [];

  for (const [name, fullPath] of assetMap.entries()) {
    const ext = extname(name).toLowerCase();
    const bytes = await readFile(fullPath);
    const raw = ext === ".js" ? compactScript(bytes, config) : bytes;
    let outputName;
    if (ext === ".css") {
      const text = config.build?.minifyCss !== false ? minifyCss(raw.toString("utf8")) : raw.toString("utf8");
      outputName = join(dirname(name), `${basename(name, ext)}.${sha256(text)}${ext}`);
      const outputPath = join(assetsOutDir, outputName);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, text, "utf8");
      stylesheets.push(`/assets/${outputName.split(sep).join("/")}`);
    } else {
      outputName = join(dirname(name), `${basename(name, ext)}.${sha256(raw)}${ext}`);
      const outputPath = join(assetsOutDir, outputName);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, raw);
      if (ext === ".js") scripts.push(`/assets/${outputName.split(sep).join("/")}`);
    }
    themeAssetNames.push(outputName);
  }
  const layoutsSource = await readFile(new URL("./runtime/layouts.css", import.meta.url), "utf8");
  const layoutsText = config.build?.minifyCss !== false ? minifyCss(layoutsSource) : layoutsSource;
  const layoutsName = `ep-layouts.${sha256(layoutsText)}.css`;
  await writeFile(join(assetsOutDir, layoutsName), layoutsText, "utf8");
  stylesheets.push(`/assets/${layoutsName}`);
  themeAssetNames.push(layoutsName);
  const accessibilityCss = await readFile(new URL("./runtime/accessibility.css", import.meta.url));
  const accessibilityText = config.build?.minifyCss !== false ? minifyCss(accessibilityCss.toString("utf8")) : accessibilityCss.toString("utf8");
  const accessibilityName = `ep-accessibility.${sha256(accessibilityText)}.css`;
  await writeFile(join(assetsOutDir, accessibilityName), accessibilityText, "utf8");
  stylesheets.push(`/assets/${accessibilityName}`);
  themeAssetNames.push(accessibilityName);
  await writeFile(themeAssetManifestFile, JSON.stringify(themeAssetNames), "utf8");

  // Keep the optional CSS foundation below the theme tokens and theme overrides.
  stylesheets.sort((a, b) => {
    const rank = (s) => {
      const basename = s.slice(s.lastIndexOf("/") + 1);
      if (/^tokens(?:\.[a-f0-9]+)?\.css$/i.test(basename)) return 1;
      if (/^theme(?:\.[a-f0-9]+)?\.css$/i.test(basename)) return 2;
      if (/^ep-layouts(?:\.[a-f0-9]+)?\.css$/i.test(basename)) return 2.5;
      if (/^ep-accessibility(?:\.[a-f0-9]+)?\.css$/i.test(basename)) return 4;
      return 3;
    };
    return rank(a) - rank(b);
  });

  for (const [name, configuredOptions] of [["external", merged.externalLinks], ["music", merged.music], ["toolbar", merged.toolbar]]) {
    const options = name === "music" && configuredOptions?.tracks
      ? { ...configuredOptions, tracks: Object.fromEntries(Object.entries(configuredOptions.tracks).map(([key, track]) => [key, {
        ...track,
        ...(mediaMetadata[track.src] ? { durationSeconds: mediaMetadata[track.src].durationSeconds, durationLabel: mediaMetadata[track.src].durationLabel } : {})
      }])) }
      : configuredOptions;
    if (!options?.enabled) continue;
    for (const ext of ["css", "js"]) {
      let source = await readFile(new URL("./runtime/" + name + "." + ext, import.meta.url), "utf8");
      if (ext === "js") source = "(() => { const settings = " + JSON.stringify(options) + ";\n" + source + "\n})();";
      if (ext === "js") source = compactScript(source, config);
      else if (config.build?.minifyCss !== false) source = minifyCss(source);
      const filename = "ep-" + name + "." + sha256(source) + "." + ext;
      await writeFile(join(assetsOutDir, filename), source);
      (ext === "css" ? stylesheets : scripts).push("/assets/" + filename);
    }
  }
  const coreRuntimeSource = await readFile(new URL("./runtime/core.js", import.meta.url), "utf8");
  const coreRuntimeScript = compactScript(coreRuntimeSource, config);
  const coreRuntimeName = `ep-core.${sha256(coreRuntimeScript)}.js`;
  await writeFile(join(assetsOutDir, coreRuntimeName), coreRuntimeScript);
  scripts.unshift(`/assets/${coreRuntimeName}`);
  themeAssetNames.push(coreRuntimeName);
  const themeInitIndex = scripts.findIndex((src) => /^\/assets\/theme-init\.[a-f0-9]+\.js$/.test(src));
  const themeInitSrc = themeInitIndex === -1 ? "" : scripts.splice(themeInitIndex, 1)[0];
  const themeInitTag = themeInitSrc ? `<script src="${themeInitSrc}"></script>` : "";
  const stylesheetTags = [themeInitTag, ...stylesheets.map((href) => `<link rel="stylesheet" href="${href}">`)].filter(Boolean).join("\n  ");
  if (config.i18n?.autoDetect === true || config.i18n?.languageSelector === true) {
    const detectionSource = `document.documentElement.dataset.epDetectLanguage = "${config.i18n.autoDetect === true}";\n` + await readFile(new URL("./runtime/language-detect.js", import.meta.url), "utf8");
    const detectionScript = compactScript(detectionSource, config);
    const detectionName = `ep-language-detect.${sha256(detectionScript)}.js`;
    await writeFile(join(assetsOutDir, detectionName), detectionScript);
    scripts.push(`/assets/${detectionName}`);
  }
  const scriptTags = scripts.map((src) => `<script defer src="${src}"></script>`).join("\n  ");
  const imageDimensionCache = new Map();

  // 4. 并发解析所有文章与独立页面（支持增量哈希命中）
  const postFiles = await listMarkdownFiles(join(contentDir, "posts"));
  const overrides = options.overrides || new Map();
  const getOverride = (file) => overrides instanceof Map
    ? overrides.get(resolve(file))
    : overrides[resolve(file)];
  const pageFiles = await listMarkdownFiles(pagesDir);
  const rawDocs = new Map();
  const docIndex = [];
  for (const [kind, files] of [["post", postFiles], ["page", pageFiles]]) {
    for (const file of files) {
      const raw = await readFile(file, "utf8");
      const parsed = parseFrontmatter(raw);
      rawDocs.set(resolve(file), { raw, ...parsed });
      const language = String(parsed.data.lang || config.site.language || "en");
      const slug = documentSlug(file, kind, language);
      const sourceRoot = documentSourceRoot(kind, contentDir, pagesDir);
      const sourcePath = relative(sourceRoot, file).replace(/\\/g, "/").replace(/\.md$/i, "");
      const date = parsed.data.date || "2026-01-01";
      const url = formatDocumentUrl({ explicit: parsed.data.url || parsed.data.permalink, pattern: config.permalinks?.[kind], kind, slug, data: { ...parsed.data, date, sourcePath, permalinkDefaults: config.permalink_defaults || config.permalinks?.defaults, default_category: config.default_category }, language });
      const plain = parsed.body.replace(/[#*`>\[\]()_-]/g, " ").replace(/\s+/g, " ").trim();
      docIndex.push({ kind: `${kind}s`, slug, sourcePath, url, title: parsed.data.title || slug, summary: parsed.data.summary || parsed.data.description || plain.slice(0, 140), description: parsed.data.description || parsed.data.summary || "", lang: language, tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [], category: parsed.data.category || "", date, draft: Boolean(parsed.data.draft), ...parsed.data });
    }
  }
  const dataDigest = sha256(JSON.stringify(siteDataFiles));
  const docIndexDigest = sha256(JSON.stringify(docIndex));
  const renderConfigDigest = sha256(JSON.stringify({
    site: config.site,
    i18n: config.i18n,
    navigation: config.navigation,
    homeFeed: config.homeFeed,
    archive: config.archive,
    categoryPages: config.build?.categoryPages,
    blogExports: config.build?.blogExports,
  }));
  const resolveBlockItems = (name, attrs, source, language) => {
    const from = String(attrs.from || "");
    let items = [];
    if (from.startsWith("data:")) {
      const path = from.slice(5).split(".");
      let value = { ...siteDataFiles.default, ...(siteDataFiles.languages[String(language || config.site.language || "en").toLowerCase()] || {}) };
      for (const part of path) {
        if (!value || typeof value !== "object" || !Object.hasOwn(value, part)) throw new Error(`Unknown EdgePress data collection: ${from}`);
        value = value[part];
      }
      if (value == null) throw new Error(`Unknown EdgePress data collection: ${from}`);
      if (Array.isArray(value)) items = value;
      else if (value && typeof value === "object") items = Object.entries(value).map(([key, item]) => ({ key, ...(item && typeof item === "object" && !Array.isArray(item) ? item : { value: item }) }));
      if (attrs.track) items = items.filter((item) => String(item.track || "").toLowerCase() === String(attrs.track).toLowerCase());
    } else if (["pages", "posts", "all"].includes(from) || /^(pages|posts):/.test(from)) {
      const [collection, directory] = from.split(":", 2);
      items = docIndex.filter((item) => collection === "all" || item.kind === (collection === "pages" ? "pages" : "posts"));
      if (directory) items = items.filter((item) => String(item.sourcePath || item.url || "").includes(directory));
      if (attrs.tag) items = items.filter((item) => item.tags.includes(attrs.tag));
      if (attrs.lang || language) items = items.filter((item) => String(item.lang).toLowerCase() === String(attrs.lang || language).toLowerCase());
      if (attrs.category) items = items.filter((item) => String(item.category).toLowerCase() === String(attrs.category).toLowerCase());
      items = items.filter((item) => !item.draft);
    }
    if (attrs.order) {
      const locale = String(language || config.site.language || "en");
      const direction = attrs.order === "desc" ? -1 : 1;
      items = [...items].sort((left, right) => {
        const key = (item) => String(item?.date ?? item?.title ?? item?.name ?? item?.key ?? "");
        return key(left).localeCompare(key(right), locale, { numeric: true, sensitivity: "base" }) * direction;
      });
    }
    if (attrs.limit != null) items = items.slice(0, Math.max(0, Math.min(500, Math.floor(Number(attrs.limit) || 0))));
    return items;
  };
  const parseDoc = async (file, kind) => {
    const override = getOverride(file);
    const raw = override?.raw ?? rawDocs.get(resolve(file))?.raw ?? await readFile(file, "utf8");
    const { data, body: sourceBody } = parseFrontmatter(raw);
    const categoryPageOptions = config.build?.categoryPages;
    const categoryDirectory = String(categoryPageOptions?.directory || "categories").replace(/^\/+|\/+$/g, "");
    const relativePagePath = relative(pagesDir, file).replace(/\\/g, "/");
    const isConfiguredCategoryPage = Boolean(categoryPageOptions?.enabled !== false
      && kind === "page"
      && categoryDirectory
      && relativePagePath.startsWith(`${categoryDirectory}/`)
      && typeof data.category === "string"
      && data.category.trim());
    let body = sourceBody;
    if (isConfiguredCategoryPage) {
      const heading = String(categoryPageOptions.heading || "## 相关文章");
      const marker = body.lastIndexOf(heading);
      if (marker < 0) throw new Error(`Category page ${file} is missing its configured section heading: ${heading}`);
      let prefix = body.slice(0, marker).trimEnd();
      const opener = '{% collection id="category-articles" layout="list" as="nav" %}';
      while (prefix.endsWith(opener)) prefix = prefix.slice(0, -opener.length).trimEnd();
      const language = String(data.lang || config.site.language || "en").toLowerCase();
      const category = data.category.trim().toLocaleLowerCase();
      const categoryPosts = docIndex
        .filter((item) => item.kind === "posts"
          && !item.draft
          && String(item.category || "").trim().toLocaleLowerCase() === category
          && String(item.lang || "").toLowerCase() === language)
        .sort((left, right) => String(right.date || "").localeCompare(String(left.date || ""))
          || String(left.title || "").localeCompare(String(right.title || ""), language));
      const markdownText = (value) => String(value || "")
        .replace(/[\\\r\n\0]/g, " ")
        .replace(/([`*_{}\[\]])/g, "\\$1")
        .trim();
      const markdownUrl = (value) => String(value || "").replace(/[()\s]/g, (character) => encodeURIComponent(character));
      const archiveLink = String(categoryPageOptions.archiveLink || "[查看文章归档](/archives/)");
      const presentation = String(categoryPageOptions.presentation || "").toLowerCase();
      const galleryMode = ["gallery", "exhibition", "monograph", "atlas", "plates", "typographic", "kinetic-river", "editorial-lead", "typographic-atlas"].includes(presentation);
      if (galleryMode) {
        const pool = Array.isArray(categoryPageOptions.coverPool) ? categoryPageOptions.coverPool.filter((u) => typeof u === "string" && u.trim()) : [];
        const plates = categoryPosts.map((post, idx) => {
          if (typeof post.url !== "string" || !post.url.startsWith("/") || post.url.startsWith("//") || /[\\\r\n\0\s<>]/.test(post.url)) {
            throw new Error(`Invalid internal URL in category ${data.category}: ${post.url}`);
          }
          const title = markdownText(post.title);
          const cover = post.cover || post.image || (pool.length ? pool[idx % pool.length] : "");
          const img = cover ? `![](${markdownUrl(cover)})\n\n` : "";
          return `{% section class="ep-exhibit ep-exhibit--category" %}\n${img}### [${title}](${markdownUrl(post.url)})\n{% /section %}`;
        });
        const inner = plates.length ? plates.join("\n\n") : String(categoryPageOptions.emptyMessage || "暂无文章");
        body = `${prefix}\n\n${heading}\n\n{% section class="ep-exhibition ep-exhibition--${presentation}" %}\n${inner}\n{% /section %}\n\n${archiveLink}`;
      } else {
        const entries = categoryPosts.map((post) => {
          if (typeof post.url !== "string" || !post.url.startsWith("/") || post.url.startsWith("//") || /[\\\r\n\0\s<>]/.test(post.url)) {
            throw new Error(`Invalid internal URL in category ${data.category}: ${post.url}`);
          }
          const title = markdownText(post.title);
          const date = markdownText(post.date);
          const summary = markdownText(post.summary || post.description);
          return `- **[${title}](${markdownUrl(post.url)})**${date ? `（${date}）` : ""}${summary ? `：${summary}` : ""}`;
        });
        if (!entries.length) entries.push(`- ${String(categoryPageOptions.emptyMessage || "这个分类暂时没有已发布的文章。")}`);
        body = `${prefix}\n\n${opener}\n${heading}\n\n${entries.join("\n")}\n{% /collection %}\n\n${archiveLink}`;
      }
    }
    const cacheLanguage = String(data.lang || config.site.language || "en");
    const hash = sha256(`${engineStamp}\0${theme.stamp}\0${siteComponents.stamp}\0${dataDigest}\0${renderConfigDigest}\0${kind}\0${cacheLanguage}\0${isConfiguredCategoryPage ? docIndexDigest : ""}\0${config.build?.minifyCss !== false}\0${raw}`);
    let parsed = renderCache[hash];
    if (!parsed || (parsed.docIndexDigest && parsed.docIndexDigest !== docIndexDigest)) {
      let usesDocumentIndex = false;
      const markdownSource = await siteComponents.run("beforeRender", body, { kind, file, data });
      const source = typeof markdownSource === "string" ? markdownSource : body;
      const renderOptions = {
        themeBlocks: theme.markdownBlocks,
        renderBlock: (name, context) => theme.renderMarkdownBlock(name, { ...context, language: data.lang || config.site.language || "en" }),
        blockRenderers: siteComponents.blocks,
        resolveBlockItems: (name, attrs) => {
          if (/^(?:all$|(?:pages|posts)(?::|$))/.test(String(attrs.from || ""))) usesDocumentIndex = true;
          return resolveBlockItems(name, attrs, source, data.lang || config.site.language);
        },
        source,
        file,
        language: data.lang || config.site.language || "en",
        data: siteDataFiles,
        ...(theme.highlightCode ? { highlight: theme.highlightCode, highlightContext: { site: config.site, page: data, file } } : {})
      };
      const rendered = renderMarkdown(source, renderOptions);
      const plain = source.replace(/{%\s*\/?[a-z][^%]*%}/gi, " ").replace(/[#*`>\[\]()_-]/g, " ").replace(/\s+/g, " ").trim();
      parsed = {
        data,
        body,
        html: rendered.html,
        toc: rendered.toc,
        templateSlots: rendered.slots,
        hasCompletePostIndex: rendered.hasCompletePostIndex,
        ...(usesDocumentIndex ? { docIndexDigest } : {}),
        readMinutes: estimateReadMinutes(plain),
        excerpt: data.summary || data.description || plain.slice(0, 140)
      };
      const renderedHtml = await siteComponents.run("afterRenderHtml", parsed.html, { kind, file, data, parsed });
      if (typeof renderedHtml === "string") parsed.html = renderedHtml;
      const parsedResult = await siteComponents.run("afterParse", parsed, { kind, file, data });
      if (parsedResult && typeof parsedResult === "object") parsed = parsedResult;
    }
    nextCache[hash] = parsed;
    const tags = Array.isArray(parsed.data.tags) ? parsed.data.tags : [];
    const categoryKey = String(parsed.data.category || "").trim().toLocaleLowerCase();
    const seenTagKeys = new Set(categoryKey ? [categoryKey] : []);
    const displayTags = tags.filter((tag) => {
      const key = String(tag).trim().toLocaleLowerCase();
      if (!key || seenTagKeys.has(key)) return false;
      seenTagKeys.add(key);
      return true;
    });
    const language = String(parsed.data.lang || config.site.language || "en");
    const date = parsed.data.date || "2026-01-01";
    const slug = documentSlug(file, kind, language);
    const sourceRoot = documentSourceRoot(kind, contentDir, pagesDir);
    const sourcePath = relative(sourceRoot, file).replace(/\\/g, "/").replace(/\.md$/i, "");
    const url = formatDocumentUrl({
      explicit: parsed.data.url || parsed.data.permalink,
      pattern: config.permalinks?.[kind],
      kind, slug, data: {
        ...parsed.data,
        date,
        sourcePath,
        permalinkDefaults: config.permalink_defaults || config.permalinks?.defaults,
        default_category: config.default_category
      }, language
    });
    const canonical = canonicalUrl(url, siteBaseUrl, parsed.data.canonical);
    return {
      kind,
      slug,
      url,
      title: parsed.data.title || slug,
      date,
      dateLabel: formatDate(date, language),
      category: parsed.data.category || "General",
      status: parsed.data.status || "Published",
      tags,
      tagsHtml: displayTags.map((t) => `<span class="ep-badge ep-badge--neutral">${escapeHtml(t)}</span>`).join(""),
      summary: parsed.excerpt,
      ogImage: parsed.data.ogImage,
      ogImageAlt: parsed.data.ogImageAlt,
      image: parsed.data.image,
      imageAlt: parsed.data.imageAlt,
      cover: parsed.data.cover,
      coverAlt: parsed.data.coverAlt,
      authoredDescription: [parsed.data.summary, parsed.data.description].find((value) => typeof value === "string" && value.trim()) || "",
      lang: language,
      canonical,
      explicitCanonical: parsed.data.canonical || "",
      translationKey: String(parsed.data.translationKey || parsed.data.translation || ""),
      lastmod: parsed.data.lastmod || parsed.data.lastModified || parsed.data.dateModified || parsed.data.modified || parsed.data.updated || (parsed.data.date ? String(parsed.data.date) : ""),
      homepage: Boolean(parsed.data.homepage),
      design: parsed.data.design,
      archive: Boolean(parsed.data.archive) || /\/archives\/?$/.test(url.split(/[?#]/, 1)[0]),
      readMinutes: parsed.readMinutes,
      html: parsed.html,
      body: parsed.body,
      toc: parsed.toc,
      templateSlots: parsed.templateSlots || {},
      hasCompletePostIndex: parsed.hasCompletePostIndex === true,
      tocEnabled: kind === "post" ? parsed.data.toc !== false : parsed.data.toc === true,
      draft: Boolean(parsed.data.draft),
      layout: parsed.data.layout || (kind === "post" ? "post" : "page"),
      layoutSpecified: Boolean(parsed.data.layout)
    };
  };

  const posts = (await mapPool(postFiles, concurrency, (f) => parseDoc(f, "post")))
    .filter((p) => !p.draft)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const pages = (await mapPool(pageFiles, concurrency, (f) => parseDoc(f, "page"))).filter((p) => !p.draft);
  const translationGroups = new Map();
  for (const doc of [...posts, ...pages]) {
    if (!doc.translationKey) continue;
    const group = translationGroups.get(doc.translationKey) || [];
    group.push(doc);
    translationGroups.set(doc.translationKey, group);
  }
  const usesTabs = [...posts, ...pages].some((doc) => doc.html.includes("data-ep-tabs="));
  const usesMotion = [...posts, ...pages].some((doc) => /data-ep-motion=/.test(doc.html));
  const usesExperience = [...posts, ...pages].some((doc) => doc.html.includes("data-ep-experience=") || /data-ep-layout="(?:orbital|knowledge-network)"/.test(doc.html) || doc.html.includes("ep-generative-field"));
  const usesInfiniteCanvas = [...posts, ...pages].some((doc) => doc.html.includes('data-ep-layout="infinite-canvas"'));
  const usesCustomMedia = [...posts, ...pages].some((doc) => /data-ep-player-mode="(?:custom|minimal)"/.test(doc.html));
  const spatialMarker = /data-ep-(?:scene|layer3d|object3d|flipcard|carousel3d|cube3d|tilt|motion|depth|parallax)=/;
  const glbMarker = /data-ep-src="[^"]+\.glb(?:[?#][^"]*)?"/i;
  const mascotMarker = /data-ep-shape="custom:(?:panda|bear)-host"/;
  const spatialByPage = config.build?.spatialByPage ?? (theme.name === "canvas");
  const usesSpatial = Boolean(spatialPlugin?.enabled) && ((spatialPlugin.autoUpgradeTheme && theme.chain.includes("canvas")) || [...posts, ...pages].some((doc) => spatialMarker.test(doc.html)));
  const hasCodeBlocks = [...posts, ...pages].some((doc) => doc.html.includes("ep-code-bar"));
  const hasElementIcons = [...posts, ...pages].some((doc) => doc.html.includes("data-ep-icon="));
  const configuredIcons = Array.isArray(config.theme?.icons) ? config.theme.icons : [];
  const languageIconEnabled = config.i18n?.languageSelector === true && new Set([config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en", ...posts.map(({ lang }) => lang), ...pages.map(({ lang }) => lang)]).size > 1;
  const usesIcons = hasCodeBlocks || hasElementIcons || siteSearchEnabled || languageIconEnabled || configuredIcons.length > 0;
  const hasTocPages = [...posts, ...pages].some((page) => tocPlugin.isEnabledForPage(page));
  const runtimeOut = assetsOutDir;
  const runtimeManifestFile = join(cacheDir, "runtime-assets.json");
  try {
    const previous = parseSafeJson(await readFile(runtimeManifestFile, "utf8"), "runtime asset manifest");
    for (const name of Array.isArray(previous) ? previous : []) {
      if (typeof name === "string" && basename(name) === name) await rm(join(runtimeOut, name), { force: true });
    }
  } catch {}
  const runtimeAssets = [];
  const writeRuntime = async (name, sourceUrl, contentType = "js") => {
    let content = await readFile(sourceUrl);
    if (contentType === "js") content = compactScript(content, config, ["host", "surfaces", "planes", "solid"].includes(name) ? name : "");
    if (contentType === "css" && ["surfaces", "mascot", "solid"].includes(name)) {
      content = content.toString().replace(/\/\* @start-(scene|widgets) \*\/[\s\S]*?\/\* @end-\1 \*\//g,
        (section, group) => name === "surfaces" || group === "widgets" ? "" : section);
    }
    if (contentType === "css" && config.build?.minifyCss !== false) content = Buffer.from(minifyCss(content.toString("utf8")), "utf8");
    const ext = contentType === "css" ? ".css" : ".js";
    const file = `ep-${name}.${sha256(content)}${ext}`;
    await writeFile(join(runtimeOut, file), content);
    runtimeAssets.push(file);
    return `/assets/${file}`;
  };
  if (usesTabs || usesSpatial || usesMotion || usesExperience || usesInfiniteCanvas || usesCustomMedia || consentEnabled || siteSearchEnabled || dataSaverEnabled || hasTocPages || usesIcons) await mkdir(runtimeOut, { recursive: true });
  const runtimeUrls = {};
  if (usesIcons) {
    const requestedIcons = new Set([
      ...[...posts, ...pages].flatMap((doc) => [...doc.html.matchAll(/data-ep-icon="([a-z0-9-]+)"/gi)].map((match) => match[1].toLowerCase())),
      ...configuredIcons
    ]);
    if (hasCodeBlocks) for (const icon of ["code", "copy", "check", "alert-circle"]) requestedIcons.add(icon);
    if (languageIconEnabled) requestedIcons.add("world");
    if (siteSearchEnabled) { requestedIcons.add("search"); requestedIcons.add("x"); }
    const emitted = await writeTablerIconAssets(requestedIcons, runtimeOut);
    runtimeUrls.icons = emitted.href;
    runtimeAssets.push(...emitted.assets);
    const license = "ep-tabler-icons.LICENSE";
    await writeFile(join(runtimeOut, license), await readFile(new URL("./icons/TablerIcons.LICENSE", import.meta.url)));
    runtimeAssets.push(license);
  }
  if (usesTabs) runtimeUrls.primitives = await writeRuntime("primitives", new URL("./runtime/primitives.js", import.meta.url));
  let horizon = "";
  if (usesSpatial) {
    runtimeUrls.layers = await writeRuntime("layers", new URL("./components/spatial/layers.js", import.meta.url));
    if (theme.chain.includes("canvas") && spatialPlugin.resolveConfig(theme.spatial).ambient) {
      horizon = await readFile(new URL("./components/spatial/horizon.html",import.meta.url),"utf8");
      // Keep decorative vectors external and cache each plane across pages.
      const tones = [
        ["#bed6c2","#605372"],["#8abbb0","#443f63"],["#42898a","#263951"],
        ["#1f595e","#122333"],["#f5e2be","#1b303a"],["#fdf9f0","#101b27"]
      ];
      const tokens=["far","mid","ink","dark","sand","paper"];
      const colors = mode=>tokens.map((key,i)=>"--coast-"+key+":"+tones[i][mode]).join(";");
      for (const [markup,cls] of horizon.matchAll(/<svg\b[^>]*class="(ep-[\w-]+)"[^>]*>[\s\S]*?<\/svg>/g)) {
        const svg = markup.replace(/<svg[^>]+>/,tag=>tag+`<style>:root{${colors(0)};color:#fff9eb99}@media(prefers-color-scheme:dark){:root{${colors(1)};color:#fffaec42}}</style>`);
        const file = cls+"."+sha256(svg)+".svg";
        await writeFile(join(runtimeOut,file),svg);
        runtimeAssets.push(file);
        horizon = horizon.replace(markup,`<img class="${cls}" src="/assets/${file}" alt="" decoding="async">`);
      }
      runtimeUrls.horizon = await writeRuntime("horizon", new URL("./components/spatial/horizon.css", import.meta.url),"css");
    }
    if (spatialByPage) {
      if (Array.isArray(config.build?.solidScenes) && config.build.solidScenes.length) {
        runtimeUrls.solid = await writeRuntime("solid", spatialPlugin.runtimeScript);
        runtimeUrls.solidCss = await writeRuntime("solid", spatialPlugin.runtimeStylesheet, "css");
      }
      runtimeUrls.planes = await writeRuntime("planes", spatialPlugin.runtimeScript);
      runtimeUrls.surfaces = await writeRuntime("surfaces", spatialPlugin.runtimeScript);
      runtimeUrls.surfacesCss = await writeRuntime("surfaces", spatialPlugin.runtimeStylesheet, "css");
    }
    if ([...posts, ...pages].some(doc => mascotMarker.test(doc.html))) {
      if (spatialByPage) runtimeUrls.host = await writeRuntime("host", spatialPlugin.runtimeScript);
      runtimeUrls.mascot = await writeRuntime("mascot", new URL("./components/spatial/mascot.js", import.meta.url));
      runtimeUrls.mascotCss = await writeRuntime("mascot", spatialPlugin.runtimeStylesheet, "css");
    }
    if ([...posts, ...pages].some(doc => glbMarker.test(doc.html))) {
      runtimeUrls.glb = await writeRuntime("glb", new URL("./components/spatial/glb.js", import.meta.url));
    }
    runtimeUrls.spatial = await writeRuntime("spatial", spatialPlugin.runtimeScript);
    runtimeUrls.spatialCss = await writeRuntime("spatial", spatialPlugin.runtimeStylesheet, "css");
    if (usesMotion) runtimeUrls.motion = await writeRuntime("motion", new URL("./components/motion/motion.js", import.meta.url));
  }
  if (usesMotion && !runtimeUrls.motion) runtimeUrls.motion = await writeRuntime("motion", new URL("./components/motion/motion.js", import.meta.url));
  if (usesExperience || usesInfiniteCanvas) runtimeUrls.experience = await writeRuntime("experience", new URL("./components/motion/experience.js", import.meta.url));
  if (usesCustomMedia) {
    runtimeUrls.media = await writeRuntime("media", new URL("./components/media-player.js", import.meta.url));
    runtimeUrls.mediaCss = await writeRuntime("media", new URL("./components/media-player.css", import.meta.url), "css");
  }
  if (consentEnabled) {
    runtimeUrls.consent = await writeRuntime("consent", consentPlugin.runtimeScript);
    runtimeUrls.consentCss = await writeRuntime("consent", consentPlugin.runtimeStylesheet, "css");
  }
  if (siteSearchEnabled) {
    runtimeUrls.search = await writeRuntime("search", searchPlugin.runtimeScript);
    runtimeUrls.searchCss = await writeRuntime("search", searchPlugin.runtimeStylesheet, "css");
  }
  if (hasTocPages) {
    runtimeUrls.toc = await writeRuntime("toc", tocPlugin.runtimeScript);
    runtimeUrls.tocCss = await writeRuntime("toc", tocPlugin.runtimeStylesheet, "css");
  }
  if (dataSaverEnabled) {
    runtimeUrls.dataSaver = await writeRuntime("data-saver", dataSaverPlugin.runtimeScript);
    runtimeUrls.dataSaverBootstrap = await writeRuntime("data-saver-bootstrap", dataSaverPlugin.bootstrapScript);
    runtimeUrls.dataSaverCss = await writeRuntime("data-saver", dataSaverPlugin.runtimeStylesheet, "css");
  }
  const activeRuntimeAssets = new Set(runtimeAssets);
  const builtInComponentAsset = /^(?:ep-icons\.[a-f0-9]{12}\.svg|ep-(?:tabler-icons\.[a-f0-9]{64}|search|consent|toc|sound|data-saver|data-saver-bootstrap|primitives|spatial|motion|experience|media)\.[a-f0-9]{12,64}\.(?:js|css))$/;
  try {
    for (const entry of await readdir(runtimeOut, { withFileTypes: true })) {
      if (entry.isFile() && builtInComponentAsset.test(entry.name) && !activeRuntimeAssets.has(entry.name)) {
        await rm(join(runtimeOut, entry.name), { force: true });
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await writeFile(runtimeManifestFile, JSON.stringify(runtimeAssets), "utf8");
  const homepageLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en";
  const homePages = pages.filter((page) => page.homepage);
  const homePage = homePages.find((page) => page.lang === homepageLanguage) || homePages[0];
  const localizedHomePages = homePages.filter((page) => page !== homePage);
  const archiveSources = pages.filter((page) => page.archive);
  const regularPages = pages.filter((page) => !page.homepage && !page.archive);

  // 5. 构建页面公共上下文
  const siteBase = {
    ...config.site,
    language: config.site.language || "en",
    defaultLanguage: config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en",
    direction: pageDirection(config.site.language, config.site.direction),
    brandMark: config.site.brandMark || String(config.site.title || "E").slice(0, 1),
    footerHtml: config.site.footerHtml || "",
    search: { enabled: siteSearchEnabled },
    consent: { enabled: consentEnabled, data: "", cssTag: "", scriptTag: "" },
    dataSaver: { enabled: dataSaverEnabled, data: "", labels: {} },
    themeName: theme.name,
    themeChain: theme.chain.join(" -> "),
    postCount: posts.length,
    pageCount: regularPages.length,
    data: { ...siteDataFiles.default, ...(siteDataFiles.languages[(config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en").toLowerCase()] || {}) },
    dataByLanguage: siteDataFiles.languages,
    stylesheetTags,
    scriptTags
  };
  const defaultLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || siteBase.language;
  const outputLanguages = [...new Set([...posts, ...pages].map((doc) => doc.lang))];
  const archiveLanguages = [...new Set([defaultLanguage, ...outputLanguages])];
  const archivePages = archiveLanguages.map((language) => {
    const home = homePages.find((page) => page.lang === language);
    const source = archiveSources.find((page) => page.lang === language);
    const prefix = language === defaultLanguage ? "" : (home?.url && home.url !== "/" ? home.url.replace(/\/+$/, "") : `/${language.toLowerCase()}`);
    const url = source?.url || `${prefix}/archives/`;
    return {
      ...(source || {}),
      lang: language,
      url,
      title: source?.title || uiFor(language).archive,
      heading: source?.title || uiFor(language).archive,
      description: source?.summary || "",
      html: source?.html || "",
      translationKey: source?.translationKey || "__edgepress_archives__",
      canonical: source?.canonical || canonicalUrl(url, siteBaseUrl),
      isArchive: true
    };
  });

  function languageDocuments(pageData) {
    const docs = pageData.isArchive
      ? archivePages
      : pageData.homepage
        ? homePages
        : translationGroups.get(pageData.translationKey) || [];
    return docs.map((doc) => ({ ...doc, canonical: doc.canonical || canonicalUrl(doc.url, siteBaseUrl) }));
  }

  function localizedHomeUrl(language) {
    if (language === defaultLanguage) return "/";
    const home = homePages.find((page) => page.lang === language);
    return home?.url || `/${language.toLowerCase()}/`;
  }

  function languageSelectorLabel(language) {
    const label = { en: "Language", "zh-CN": "语言", "zh-TW": "語言", ja: "言語" }[localeFamily(language)] || "Language";
    return selectLocaleValue(config.i18n?.languageSelectorLabel, language, label) || label;
  }

  function displayLanguage(language) {
    return languageName(language, selectLocaleValue(config.i18n?.languageNames, language, ""));
  }

  function buildLanguageSelectorHtml(language, docs) {
    if (config.i18n?.languageSelector !== true || archiveLanguages.length < 2) return "";
    const selectorLabel = languageSelectorLabel(language);
    const links = archiveLanguages.map((targetLanguage) => {
      const doc = docs.find((entry) => entry.lang === targetLanguage);
      const href = doc?.url || localizedHomeUrl(targetLanguage);
      const label = displayLanguage(targetLanguage);
      const current = targetLanguage === language ? ' aria-current="page"' : "";
      return `<a class="ep-language-switch-link" href="${escapeHtml(href)}" hreflang="${escapeHtml(targetLanguage)}" lang="${escapeHtml(targetLanguage)}"${current}>${escapeHtml(label)}</a>`;
    }).join("");
    return `<div class="ep-language-switch" role="group" aria-label="${escapeHtml(selectorLabel)}">${links}</div>`;
  }

  async function emitPage(relUrl, layoutName, pageData) {
    const clean = relUrl.replace(/^\/+|\/+$/g, "");
    const targetDir = clean ? join(outputDir, clean) : outputDir;
    await mkdir(targetDir, { recursive: true });

    const language = String(pageData.lang || siteBase.language);
    const languageDocs = languageDocuments(pageData);
    const canonicalDocs = languageDocs.filter((doc) => doc.canonical);
    const hreflangHtml = languageDocs.length > 1 && canonicalDocs.length === languageDocs.length
      ? canonicalDocs.map((doc) => `<link rel="alternate" hreflang="${escapeHtml(doc.lang)}" href="${escapeHtml(doc.canonical)}">`).join("") +
        `<link rel="alternate" hreflang="x-default" href="${escapeHtml((canonicalDocs.find((doc) => doc.lang === defaultLanguage) || canonicalDocs[0]).canonical)}">`
      : "";
    const canonical = pageData.canonical || canonicalUrl(relUrl, siteBaseUrl);
    const seo = pageSeo(pageData, config.site || {}, canonical, siteBaseUrl, canonicalDocs);
    const routeStylesheets = routeAssetTags(siteAssets.stylesheets, "stylesheet", relUrl);
    const routeModules = routeAssetTags(siteAssets.clientModules, "module", relUrl);
    const localizedSiteData = { ...siteDataFiles.default, ...(siteDataFiles.languages[language.toLowerCase()] || {}) };
    const projectTitles = projectTitleMap(localizedSiteData.projects);
    const localPosts = uniquePostsByRoute(posts
      .filter((post) => post.lang === language))
      .map((post) => ({ ...post, categoryLabel: categoryLabelFor(post.category, projectTitles, config.homeFeed?.labels, language, config.homeFeed?.hiddenCategories) }));
    const localPages = regularPages.filter((page) => page.lang === language);
    const homeFeedEnabled = config.homeFeed?.enabled !== false;
    const feedPresentation = String(config.homeFeed?.presentation || "list").toLowerCase();
    const feedGalleryMode = ["exhibition", "monograph", "atlas", "gallery", "plates", "kinetic-river", "editorial-lead", "typographic-atlas"].includes(feedPresentation);
    const feedShowKicker = config.homeFeed?.kicker !== false;
    const feedShowHeading = config.homeFeed?.showHeading !== false;
    const feedLimit = Number.isInteger(config.homeFeed?.limit) && config.homeFeed.limit > 0 ? config.homeFeed.limit : 6;
    const feedCoverPool = Array.isArray(config.homeFeed?.coverPool) ? config.homeFeed.coverPool.filter((u) => typeof u === "string" && u.trim()) : [];
    const archivePresentation = String(config.archive?.presentation || "list").toLowerCase();
    const archiveGalleryMode = ["exhibition", "monograph", "atlas", "gallery", "plates", "kinetic-river", "editorial-lead", "typographic-atlas"].includes(archivePresentation);
    const archiveShowKicker = config.archive?.kicker !== false;
    const archiveCoverPool = Array.isArray(config.archive?.coverPool)
      ? config.archive.coverPool.filter((u) => typeof u === "string" && u.trim())
      : feedCoverPool;
    const withCovers = (list, pool) => list.map((post, idx) => ({
      ...post,
      displayCover: post.cover || post.image || (pool.length ? pool[idx % pool.length] : "")
    }));
    const localPostsWithCovers = withCovers(localPosts, archiveCoverPool);
    const recentPosts = !homeFeedEnabled ? [] : withCovers(localPosts.slice(0, feedLimit), feedCoverPool);
    const recentPostGroups = pageData.homepage && homeFeedEnabled && !feedGalleryMode
      ? buildRecentPostGroups(localPosts, config.homeFeed, language, localizedSiteData.projects)
      : [];
    const languageHasRss = language === defaultLanguage || (/^[A-Za-z0-9-]{1,64}$/.test(language) && outputLanguages.includes(language));
    const hasRss = Boolean(rssLinkEnabled && siteBaseUrl && languageHasRss);
    const hasSitemap = Boolean(sitemapLinkEnabled && siteBaseUrl);
    const rssHref = language === defaultLanguage ? "/rss.xml" : "/rss/" + language + ".xml";
    const dataSaverLabels = { ...dataSaverPlugin.pageConfig(language, config.site.url || config.site.title), ...(selectLocaleValue(dataSaverSource?.labels, language, {}) || {}) };
    const footerLinks = buildFooterLinkItems(selectLocaleValue(config.site.footerLinks, language, []));
    const ui = uiFor(language);
    const homeFeedHeading = selectLocaleValue(config.homeFeed?.heading, language, ui.latest) || ui.latest;
    const footerText = selectLocaleValue(config.site.footer, language, "");
    const footerHtml = selectLocaleValue(config.site.footerHtml, language, "");
    const resourceLinks = [
      ...footerLinks,
      ...(hasRss ? [`<a href="${escapeHtml(rssHref)}">${escapeHtml(uiFor(language).rss)}</a>`] : []),
      ...(hasSitemap ? [`<a href="/sitemap.xml">${escapeHtml(uiFor(language).sitemap)}</a>`] : [])
    ];
    const footerContentHtml = [
      footerText ? `<span>${escapeHtml(String(footerText))}</span>` : "",
      typeof footerHtml === "string" ? footerHtml : ""
    ].filter(Boolean).join("\n");
    const pageDataSaver = dataSaverEnabled
      ? { ...siteBase.dataSaver, data: Buffer.from(JSON.stringify(dataSaverLabels), "utf8").toString("base64"), labels: dataSaverLabels }
      : siteBase.dataSaver;
    const sourcePageHtml = pageData.homepage ? String(pageData.html || "") : stripRedundantPageIntro(pageData.html, pageData);
    const pageHtml = pageData.homepage
      ? sourcePageHtml
      : sourcePageHtml.replace(/<\/?h1\b/gi, (tag) => tag.replace(/h1/i, "h2"));
    const tocHtml = tocPlugin.isEnabledForPage(pageData) ? tocPlugin.render(pageData.toc, language, pageHtml) : "";
    const pageDesign = pageData.design ? theme.resolveDesign(pageData.design) : theme.design;
    const templateSlots = { ...(pageData.templateSlots || {}) };
    if (postNavigationEnabled && pageData.isPost) {
      const nav = renderPostNavigation(pageData, localPosts, language, defaultLanguage);
      if (nav) templateSlots.afterContent = `${templateSlots.afterContent || ""}${nav}`;
    }
    let html = await theme.render(layoutName, {
      site: {
        ...siteBase,
        language,
        defaultLanguage,
        headerLabel: selectLocaleValue(config.site.headerLabel, language, config.site.title),
        footer: footerText,
        footerContentHtml,
        hasFooter: Boolean(footerContentHtml || resourceLinks.length),
        direction: pageDirection(language, config.i18n?.directions?.[language] || config.site.direction),
        ui: { ...ui, appearance: APPEARANCE_STRINGS[localeFamily(language)] },
        homeFeedHeading,
        languageSelectorLabel: languageSelectorLabel(language),
        languageSelectorHtml: buildLanguageSelectorHtml(language, languageDocs),
        dataSaver: pageDataSaver,
        postCount: localPosts.length,
        pageCount: localPages.length,
        data: localizedSiteData,
        navHtml: buildNavHtml(selectLocaleValue(config.navigation, language, []), relUrl),
        rssHref,
        hasRss,
        hasSitemap,
        resourcesHtml: resourceLinks.length
          ? '<nav aria-label="' + escapeHtml(uiFor(language).resources) + '">' + resourceLinks.join("") + '</nav>'
          : "",
        stylesheetTags: [stylesheetTags, routeStylesheets].filter(Boolean).join("\n"),
        scriptTags: [scriptTags, routeModules].filter(Boolean).join("\n")
      },
      page: {
        ...pageData,
        categoryLabel: categoryLabelFor(pageData.category, projectTitles, config.homeFeed?.labels, language),
        html: pageHtml,
        ...seo,
        canonical,
        hreflangHtml
      },
      templateSlots,
      posts: localPostsWithCovers,
      recentPosts: recentPostGroups.length ? [] : recentPosts,
      showCanvasRecentFeed: homeFeedEnabled && !(config.homeFeed == null && pageData.hasCompletePostIndex),
      recentPostGroups,
      feedGalleryMode,
      feedPresentation,
      feedShowKicker,
      feedShowHeading,
      archiveGalleryMode,
      archivePresentation,
      archiveShowKicker,
      showPostKicker: config.site?.postKicker !== false
    });
    const designAttributes = [
      ["design", pageDesign.preset], ["design-composition", pageDesign.composition], ["design-surface", pageDesign.surface],
      ["design-motion", pageDesign.motion], ["design-navigation", pageDesign.navigation], ["design-density", pageDesign.density], ["design-layout", pageDesign.layout],
      ...(pageDesign.atmosphere && pageDesign.atmosphere !== "none" ? [["design-atmosphere", pageDesign.atmosphere]] : [])
    ].map(([key, value]) => ` data-ep-${key}="${escapeHtml(value)}"`).join("");
    html = html.replace(/<html\b/i, `<html${designAttributes}`);
    const pageLayoutClass = `ep-page-layout--${pageDesign.layout}`;
    html = html.replace(/(<div\b(?=[^>]*\bclass="[^"]*\bep-article-layout\b)[^>]*\bclass=")([^"]*)(")/i, (_match, before, classes, after) => `${before}${classes} ${pageLayoutClass}${after}`);
    html = html.replace(/(<main\b[^>]*\bclass=")([^"]*)(")/i, (_match, before, classes, after) => `${before}${classes} ep-page-layout--${pageDesign.layout}${after}`);
    if (pageData.design) {
      html = html.replace(/<\/head\s*>/i, `<style id="ep-page-design">${theme.designStyle(pageDesign)}</style>\n</head>`);
    }
    html = annotateMediaDurations(html, mediaMetadata);
    html = ensureSkipLink(html, language);
    html = await addImageDimensions(html, outputDir, targetDir, imageDimensionCache);
    html = prioritizeMainContentImage(html);
    if (pageData.homepage) {
      if (![...html.matchAll(/<h1\b/gi)].length) {
        const heading = escapeHtml(pageData.heading || config.site?.title || "Home");
        const homeArticle = html.match(/<article\b(?=[^>]*\bclass="[^"]*\bep-home-content\b[^"]*")[^>]*>/i)?.[0];
        html = homeArticle
          ? html.replace(homeArticle, `${homeArticle}<h1 class="ep-home-title">${heading}</h1>`)
          : html.replace(/<main\b[^>]*>/i, (main) => `${main}<h1 class="ep-home-title">${heading}</h1>`);
      }
    }
    if (dataSaverEnabled) {
      html = deferPageMedia(html, dataSaverLabels.dataSaverManualLoad);
    }
    for (const injection of siteComponents.injections) {
      if (Array.isArray(injection.options.routes) && !injection.options.routes.includes(relUrl)) continue;
      if (typeof injection.options.when === "function" && !(await injection.options.when({ page: pageData, route: relUrl, site: siteBase }))) continue;
      const fragment = await injection.fn({ page: pageData, route: relUrl, site: siteBase, data: siteDataFiles.default });
      if (typeof fragment !== "string") continue;
      const close = injection.slot === "head_end" ? /<\/head\s*>/i : /<\/body\s*>/i;
      html = html.replace(close, `${fragment}\n${injection.slot === "head_end" ? "</head>" : "</body>"}`);
    }
    const componentHeadTags = [];
    const componentRuntimeTags = [];
    const emittedComponentTags = new Set();
    if (spatialByPage && !/ep-layout--(?:masthead|workbench|lead-rail|directory)\b/.test(html)) {
      html = html.replace(`<link rel="stylesheet" href="/assets/${layoutsName}">`, "");
    }
    if (spatialByPage && !/data-ep-shape="custom:(?:office-bear|kinetic-portal)"/.test(html)) {
      html = html.replace(/<script defer src="\/assets\/office-bear-3d\.[a-f0-9]+\.js"><\/script>/g, "");
    }
    const mountedComponents = new Set(Array.from(html.matchAll(/\sdata-ep-component="([a-z0-9-]+)"/g), (match) => match[1]));
    for (const asset of componentAssets) {
      if (asset.component && !mountedComponents.has(asset.component)) continue;
      if (Array.isArray(asset.routes) && !asset.routes.includes(relUrl)) continue;
      const tag = asset.type === "css" ? `<link rel="stylesheet" href="${asset.url}">` : `<script type="module" src="${asset.url}"></script>`;
      if (emittedComponentTags.has(tag)) continue;
      emittedComponentTags.add(tag);
      if (asset.type === "css") componentHeadTags.push(tag);
      else componentRuntimeTags.push(tag);
    }
    if (runtimeUrls.icons) componentHeadTags.push(`<link rel="stylesheet" href="${escapeHtml(runtimeUrls.icons)}">`);
    const pageUsesSpatial = usesSpatial && (spatialByPage
      ? spatialMarker.test(html)
      : ((spatialPlugin.autoUpgradeTheme && theme.chain.includes("canvas")) || spatialMarker.test(html)));
    if (pageUsesSpatial) {
      const spatialPageConfig = spatialPlugin.pageConfig(language, theme.spatial);
      html = html.replace(/<html\b/i, `<html data-ep-spatial="true" data-ep-depth-mode="2.5d" data-ep-nav-3d="${spatialPageConfig.nav3d ? "true" : "false"}" data-ep-footer-3d="${spatialPageConfig.footer3d ? "true" : "false"}" data-ep-scroll-3d="${spatialPageConfig.scroll3d ? "true" : "false"}"`);
      if (html.includes("data-ep-object3d=")) spatialPageConfig.layers = runtimeUrls.layers;
      if (horizon && spatialPageConfig.ambient) {
        const hero = /<section\b[^>]*class="[^"]*\bep-spatial-hero\b[^"]*"[^>]*data-ep-scene="true"[^>]*>/i;
        if (hero.test(html)) {
          html = html.replace(hero, tag => tag + horizon);
          html = html.replace(/<html\b/i, '<html data-ep-horizon="true"');
          componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.horizon}">`);
        } else if (spatialPageConfig.horizon === true) {
          html = html.replace(/<footer\b[^>]*class="ep-footer"[^>]*>/i, tag => tag + horizon.replaceAll("<img ", '<img loading="lazy" '));
          html = html.replace(/<html\b/i, '<html data-ep-horizon="true"');
          componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.horizon}">`);
        }
      }
      const spatialData = Buffer.from(JSON.stringify(spatialPageConfig), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-spatial-config" content="${spatialData}">`);
      const lightweight = runtimeUrls.surfaces && !spatialMarker.test(html) && !html.includes("data-ep-behavior=");
      const objects = html.match(/<figure\b[^>]*data-ep-object3d="true"[^>]*>/gi) || [];
      const planes = runtimeUrls.planes && !lightweight && !/data-ep-(?:flipcard|behavior)=/.test(html) &&
        objects.length === (html.match(/data-ep-object3d=/g) || []).length &&
        objects.every(tag=>tag.includes('data-ep-renderer="layers"') && tag.includes('data-ep-poster="') && !tag.includes('data-ep-src='));
      const mascot = runtimeUrls.mascot && mascotMarker.test(html);
      const hostOnly = mascot && runtimeUrls.host && (html.match(/data-ep-object3d=/g) || []).length === 1 &&
        !/data-ep-(?:flipcard|carousel3d|cube3d|behavior|motion|hud)=/.test(html);
      const shapes = Array.from(html.matchAll(/data-ep-shape="custom:([^"]+)"/g), m => m[1]);
      const compact = runtimeUrls.solid && !mascot && !spatialPageConfig.ambient && shapes.length &&
        shapes.length === (html.match(/data-ep-object3d=/g) || []).length &&
        shapes.every(name => config.build.solidScenes.includes(name)) &&
        !/data-ep-(?:flipcard|carousel3d|cube3d|behavior|hud|wireframe|src|animate|motion|layer3d|scroll3d)=/.test(html);
      const css = compact ? runtimeUrls.solidCss : lightweight ? runtimeUrls.surfacesCss :
        mascot && !/data-ep-(?:flipcard|carousel3d|cube3d)=/.test(html) ? runtimeUrls.mascotCss : runtimeUrls.spatialCss;
      componentHeadTags.push(`<link rel="stylesheet" href="${css}">`);
      if (runtimeUrls.glb && glbMarker.test(html)) componentRuntimeTags.push(`<script defer src="${runtimeUrls.glb}"></script>`);
      if (mascot) componentRuntimeTags.push(`<script defer src="${runtimeUrls.mascot}"></script>`);
      componentRuntimeTags.push(`<script defer src="${compact ? runtimeUrls.solid : planes ? runtimeUrls.planes : lightweight ? runtimeUrls.surfaces : hostOnly ? runtimeUrls.host : runtimeUrls.spatial}"></script>`);
    }
    if (usesMotion && /data-ep-motion=/.test(html)) componentRuntimeTags.push(`<script defer src="${runtimeUrls.motion}"></script>`);
    if ((usesExperience && (html.includes("data-ep-experience=") || /data-ep-layout="(?:orbital|knowledge-network)"/.test(html) || html.includes("ep-generative-field"))) || (usesInfiniteCanvas && html.includes('data-ep-layout="infinite-canvas"'))) componentRuntimeTags.push(`<script defer src="${runtimeUrls.experience}"></script>`);
    if (usesCustomMedia && /data-ep-player-mode="(?:custom|minimal)"/.test(html)) {
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.mediaCss}">`);
      componentRuntimeTags.push(`<script defer src="${runtimeUrls.media}"></script>`);
    }
    if (siteSearchEnabled) {
      const searchPageConfig = searchPlugin.pageConfig(language, defaultLanguage);
      const searchData = Buffer.from(JSON.stringify(searchPageConfig), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-search-config" content="${searchData}">`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.searchCss}">`);
      componentRuntimeTags.push(`<script defer src="${runtimeUrls.search}"></script>`);
    }
    if (consentEnabled) {
      const consentPageConfig = consentPlugin.pageConfig(language);
      if (config.i18n?.languageSelector === true && archiveLanguages.length > 1) {
        consentPageConfig.displayLanguage = displayLanguage(language);
      }
      const consentData = Buffer.from(JSON.stringify(consentPageConfig), "utf8").toString("base64");
      const consentMeta = `<meta name="ep-consent-config" content="${consentData}">`;
      if (consentPageConfig.rememberAppearance) {
        html = html.replace(/<head(?:\s[^>]*)?>(?:\s*<meta\s+charset=[^>]+>)?/i, head => head + consentMeta);
      } else componentHeadTags.push(consentMeta);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.consentCss}">`);
      componentRuntimeTags.push(`<script defer src="${runtimeUrls.consent}"></script>`);
      componentRuntimeTags.push(`<noscript><aside class="ep-consent-noscript" role="status">${escapeHtml(consentPlugin.noScriptMessage(language))}</aside></noscript>`);
    }
    if (tocHtml) {
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.tocCss}">`);
      componentRuntimeTags.push(tocHtml, `<script defer src="${runtimeUrls.toc}"></script>`);
    }
    if (dataSaverEnabled) {
      const { loadingFallbackTitle, loadingFallbackMessage, tryDataSaver, loadFullVersion } = dataSaverLabels;
      const choice = `<dialog class="ep-data-saver-fallback" data-ep-loading-choice aria-label="${escapeHtml(loadingFallbackTitle)}" aria-describedby="ep-loading-description"><div><h2 id="ep-loading-title">${escapeHtml(loadingFallbackTitle)}</h2><p id="ep-loading-description">${escapeHtml(loadingFallbackMessage)}</p></div><div class="ep-loading-actions"><button type="button" data-ep-load-full autofocus>${escapeHtml(loadFullVersion)}</button><button type="button" data-ep-load-low>${escapeHtml(tryDataSaver)}</button></div></dialog>`;
      html = html.replace(/<body(?:\s[^>]*)?>/i, (body) => body + choice);
      html = html.replace(/<head(?:\s[^>]*)?>(?:\s*<meta\s+charset=[^>]+>)?/i, (head) => head +
        `<meta name="ep-data-saver-config" content="${pageDataSaver.data}"><script async src="${runtimeUrls.dataSaverBootstrap}"></script>`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.dataSaverCss}">`);
      componentRuntimeTags.push(`<script defer src="${runtimeUrls.dataSaver}"></script>`);
    }
    if (componentHeadTags.length) html = html.replace(/<\/head\s*>/i, `${componentHeadTags.join("\n")}\n</head>`);
    const runtimeTags = [
      pageData.html?.includes("data-ep-tabs=") ? `<script defer src="${runtimeUrls.primitives}"></script>` : "",
      ...componentRuntimeTags
    ].filter(Boolean).join("\n");
    if (runtimeTags) html = html.replace(/<\/body\s*>/i, `${runtimeTags}\n</body>`);
    html = html.replace(/\sdata-ep-icon="[a-z0-9-]+"/gi, "");
    assertAccessibleHtml(html, relUrl || "/");
    await writeFile(join(targetDir, "index.html"), html, "utf8");
    generatedHtmlPaths.add(relative(outputDir, join(targetDir, "index.html")).split(sep).join("/"));
  }

  // 6. 并发渲染全部 HTML 页面（首页 / 归档 / 每篇文章 / 每个独立页）
  const generatedPages = await siteComponents.runGenerators({ config, cwd, site: siteBase, data: siteBase.data, dataByLanguage: siteDataFiles.languages, posts, pages, writeArtifact: async (path, content) => {
    if (typeof path !== "string" || path.startsWith("/") || path.split(/[\\/]/).some((part) => !part || part === "." || part === "..") || typeof content !== "string" && !Buffer.isBuffer(content)) throw new Error(`Generator returned an unsafe artifact path: ${path}`);
    const target = resolve(outputDir, path);
    if (!target.startsWith(`${resolve(outputDir)}${sep}`)) throw new Error(`Generator artifact must stay inside the output directory: ${path}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
    if (/\.html?$/i.test(path)) generatedHtmlPaths.add(relative(outputDir, target).split(sep).join("/"));
  } });
  const tasks = [
    () =>
      emitPage("/", homePage?.layoutSpecified ? homePage.layout : "home", {
        ...(homePage || {}),
        title: homePage?.title || config.site.title,
        heading: homePage?.title || config.site.title,
        description: homePage?.summary || config.site.description,
      canonical: canonicalUrl("/", siteBaseUrl, homePage?.explicitCanonical),
        url: "/",
        hasToc: Boolean(homePage?.toc?.length),
      }),
    ...localizedHomePages.map((page) => () => emitPage(page.url, page.layoutSpecified ? page.layout : "home", {
      ...page,
      title: page.title || config.site.title,
      heading: page.title || config.site.title,
      description: page.summary || config.site.description,
      url: page.url,
      hasToc: Boolean(page.toc?.length),
    })),
    ...archivePages.map((archive) => () => {
      const ui = uiFor(archive.lang);
      return emitPage(archive.url, "archive", {
        ...archive,
        title: archive.title || ui.archive,
        heading: archive.heading || archive.title || ui.archive,
        url: archive.url,
        hasToc: Boolean(archive.toc?.length),
      });
    }),
    ...posts.map((post) => () =>
      emitPage(post.url, post.layout, {
        ...post,
        isPost: true,
        title: post.title,
        heading: post.title,
        description: post.summary,
        hasToc: tocPlugin.enabled && post.tocEnabled && post.toc.length > 0,
        hasAside: Boolean(post.templateSlots?.sidebar)
      })
    ),
    ...regularPages.map((page) => () =>
      emitPage(page.url, page.layout, {
        ...page,
        isPost: false,
        title: page.title,
        heading: page.title,
        description: page.summary,
        hasToc: tocPlugin.enabled && page.tocEnabled && page.toc.length > 0,
        hasAside: Boolean(page.templateSlots?.sidebar)
      })
    )
    ,
    ...generatedPages.map((page) => () => {
      if (!/^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(page.url) || page.url.includes("..")) throw new Error(`Generator returned an unsafe URL: ${page.url}`);
      return emitPage(page.url, page.layout, { lang: config.site.language || defaultLanguage, ...page, kind: page.kind || "page", title: page.title || "", heading: page.title || "", description: page.description || page.summary || "", authoredDescription: page.authoredDescription ?? (page.description || page.summary || ""), summary: page.summary || page.description || "", html: page.html || "", toc: [], hasToc: false });
    })
  ];

  await mapPool(tasks, concurrency, (fn) => fn());

  const configuredErrors = config.site?.errors && typeof config.site.errors === "object" ? config.site.errors : {};
  const errorPageSpecs = [
    { filename: "404.html", key: "404", code: "404", title: "error404Title", message: "error404Message" },
    { filename: "403.html", key: "403", code: "403", title: "error403Title", message: "error403Message" },
    { filename: "5xx.html", key: "5xx", code: "5xx", title: "error5xxTitle", message: "error5xxMessage" },
    ...[500, 502, 503, 504].map((code) => ({ filename: `${code}.html`, key: "5xx", code: String(code), title: "error5xxTitle", message: "error5xxMessage" }))
  ];
  const defaultErrorLanguage = siteBase.language || defaultLanguage;
  const errorUi = uiFor(defaultErrorLanguage);
  const localizeErrorValue = (value, fallback) => {
    if (typeof value === "string") return value;
    if (value && typeof value === "object") {
      const localized = selectLocaleValue(value, defaultErrorLanguage, fallback);
      return typeof localized === "string" ? localized : fallback;
    }
    return fallback;
  };
  for (const spec of errorPageSpecs) {
    const configured = configuredErrors[spec.key];
    const errorSettings = typeof configured === "string" ? { message: configured } : configured && typeof configured === "object" ? configured : {};
    const title = localizeErrorValue(errorSettings.title, errorUi[spec.title]);
    const message = localizeErrorValue(errorSettings.message, errorUi[spec.message]);
    const homeLabel = localizeErrorValue(errorSettings.homeLabel, errorUi.errorHome);
    const content = localizeErrorValue(errorSettings.content, "");
    const contentHtml = content ? renderMarkdown(content, { copyCode: false }).html : "";
    const pageHtml = `<section class="ep-error-page" aria-labelledby="ep-error-code"><p class="ep-error-code" id="ep-error-code">${escapeHtml(spec.code)}</p>${contentHtml}<p class="ep-error-home"><a class="ep-error-home-link" href="/">${escapeHtml(homeLabel)}</a></p></section>`;
    const hasRss = Boolean(rssLinkEnabled && siteBaseUrl);
    const hasSitemap = Boolean(sitemapLinkEnabled && siteBaseUrl);
    const errorFooterLinks = buildFooterLinkItems(selectLocaleValue(config.site.footerLinks, defaultErrorLanguage, []));
    const errorResourceLinks = [
      ...errorFooterLinks,
      ...(hasRss ? ['<a href="/rss.xml">' + escapeHtml(errorUi.rss) + '</a>'] : []),
      ...(hasSitemap ? ['<a href="/sitemap.xml">' + escapeHtml(errorUi.sitemap) + '</a>'] : [])
    ];
    let html = await theme.render("page", {
      site: {
        ...siteBase,
        language: defaultErrorLanguage,
        defaultLanguage,
        headerLabel: selectLocaleValue(config.site.headerLabel, defaultErrorLanguage, config.site.title),
        footer: selectLocaleValue(config.site.footer, defaultErrorLanguage, ""),
        direction: pageDirection(defaultErrorLanguage, config.i18n?.directions?.[defaultErrorLanguage] || config.site.direction),
        ui: { ...errorUi, appearance: APPEARANCE_STRINGS[localeFamily(defaultErrorLanguage)] },
        postCount: posts.filter((post) => post.lang === defaultErrorLanguage).length,
        pageCount: regularPages.filter((page) => page.lang === defaultErrorLanguage).length,
        navHtml: buildNavHtml(selectLocaleValue(config.navigation, defaultErrorLanguage, []), "/"),
        rssHref: defaultErrorLanguage === defaultLanguage ? "/rss.xml" : `/rss/${defaultErrorLanguage}.xml`,
        hasRss,
        hasSitemap,
        resourcesHtml: errorResourceLinks.length
          ? '<nav aria-label="' + escapeHtml(errorUi.resources) + '">' + errorResourceLinks.join("") + '</nav>'
          : "",
        stylesheetTags: [stylesheetTags, routeAssetTags(siteAssets.stylesheets, "stylesheet", "/")].filter(Boolean).join("\n"),
        scriptTags: "",
        search: { enabled: false },
        consent: { enabled: false },
        dataSaver: { enabled: false }
      },
      page: {
        title,
        heading: title,
        description: message,
        authoredDescription: message,
        html: pageHtml,
        canonical: "",
        hreflangHtml: ""
      },
      posts: [],
      recentPosts: []
    });
    html = html.replace(/<\/head\s*>/i, '<meta name="robots" content="noindex, nofollow">\n</head>');
    html = ensureSkipLink(html, defaultErrorLanguage);
    assertAccessibleHtml(html, `/${spec.filename}`);
    await writeFile(join(outputDir, spec.filename), html, "utf8");
    generatedHtmlPaths.add(spec.filename);
  }

  const builtHtmlPaths = new Set([...generatedHtmlPaths, ...copiedHtmlPaths]);
  const bundleCache = new Map();
  const outputHtmlFiles = await listHtmlFiles(outputDir);
  await mapPool(outputHtmlFiles, concurrency, async (file) => {
    const outputPath = relative(outputDir, file).split(sep).join("/");
    if (!builtHtmlPaths.has(outputPath)) {
      await rm(file, { force: true });
      return;
    }
    const original = await readFile(file, "utf8");
    let html = await addImageDimensions(original, outputDir, dirname(file), imageDimensionCache);
    html = prioritizeMainContentImage(html);
    html = preloadPriorityImages(html);
    html = await bundleRenderBlockingStylesheets(html, outputDir, assetsOutDir, bundleCache);
    if (html !== original) await writeFile(file, html, "utf8");
  });

  // 7. 生成离线搜索索引 search-index.json、RSS 与 Sitemap
  const absoluteSiteUrl = (path) => siteBaseUrl ? new URL(path, siteBaseUrl).href : "";
  const languages = [...new Set([...posts, ...pages].map((doc) => doc.lang))];
  const indexFor = (docs) => docs.map((doc) => ({ title: doc.title, url: doc.url, date: doc.date, category: doc.category, tags: doc.tags, summary: doc.summary }));
  const writeFeed = async (language, localizedPosts, target) => {
    const rssItems = localizedPosts.slice(0, 20).map((post) =>
      `<item><title>${escapeHtml(post.title)}</title><link>${escapeHtml(absoluteSiteUrl(post.url))}</link><guid>${escapeHtml(absoluteSiteUrl(post.url))}</guid><description>${escapeHtml(post.summary)}</description>${Number.isFinite(new Date(post.date).getTime()) ? `<pubDate>${new Date(post.date).toUTCString()}</pubDate>` : ""}</item>`
    ).join("");
    const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeHtml(config.site.title)}</title><link>${escapeHtml(absoluteSiteUrl("/"))}</link><description>${escapeHtml(config.site.description)}</description><language>${escapeHtml(language)}</language>${rssItems}</channel></rss>`;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, rss, "utf8");
  };
  const defaultDocs = [...posts, ...pages].filter((doc) => doc.lang === defaultLanguage);
  if (siteSearchEnabled) await writeFile(join(outputDir, "search-index.json"), JSON.stringify(indexFor(defaultDocs)), "utf8");
  else {
    await rm(join(outputDir, "search-index.json"), { force: true });
    await rm(join(outputDir, "search-index"), { recursive: true, force: true });
  }
  if (siteSearchEnabled && languages.some((language) => language !== defaultLanguage && /^[A-Za-z0-9-]{1,64}$/.test(language))) {
    await mkdir(join(outputDir, "search-index"), { recursive: true });
  }
  for (const language of languages) {
    if (language === defaultLanguage || !/^[A-Za-z0-9-]{1,64}$/.test(language)) continue;
    const localizedDocs = [...posts, ...pages].filter((doc) => doc.lang === language);
    if (siteSearchEnabled) await writeFile(join(outputDir, "search-index", `${language}.json`), JSON.stringify(indexFor(localizedDocs)), "utf8");
  }

  if (rssEnabled && siteBaseUrl) {
    await rm(join(outputDir, "rss"), { recursive: true, force: true });
    await writeFeed(defaultLanguage, posts.filter((post) => post.lang === defaultLanguage), join(outputDir, "rss.xml"));
    for (const language of languages) {
      if (language === defaultLanguage || !/^[A-Za-z0-9-]{1,64}$/.test(language)) continue;
      await writeFeed(language, posts.filter((post) => post.lang === language), join(outputDir, "rss", `${language}.xml`));
    }
  } else {
    await Promise.all([
      rm(join(outputDir, "rss.xml"), { force: true }),
      rm(join(outputDir, "rss"), { recursive: true, force: true })
    ]);
  }
  const blogExports = config.build?.blogExports;
  if (blogExports?.enabled) {
    if (!siteBaseUrl) throw new Error("build.blogExports requires site.url to be a valid absolute URL");
    const prefix = String(blogExports.pathPrefix || "/blog/");
    if (!prefix.startsWith("/") || !prefix.endsWith("/") || prefix.startsWith("//") || prefix.includes("..")) {
      throw new Error("build.blogExports.pathPrefix must be a safe root-relative directory ending in /");
    }
    const blogPosts = posts.filter((post) => post.lang === defaultLanguage && post.url.startsWith(prefix));
    if (!blogPosts.length) throw new Error(`build.blogExports found no published posts under ${prefix}`);
    const searchPath = String(blogExports.searchIndexPath || `${prefix}search-index.json`);
    const feedPath = String(blogExports.rssPath || `${prefix}rss.xml`);
    for (const [key, path] of [["searchIndexPath", searchPath], ["rssPath", feedPath]]) {
      if (!path.startsWith("/") || path.startsWith("//") || path.includes("..")) {
        throw new Error(`build.blogExports.${key} must be a safe root-relative file path`);
      }
    }
    await mkdir(dirname(join(outputDir, searchPath)), { recursive: true });
    await writeFile(join(outputDir, searchPath), JSON.stringify(indexFor(blogPosts)), "utf8");
    const absolute = (path) => new URL(path, siteBaseUrl).href;
    const xml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
    const items = blogPosts.map((post) => {
      const link = absolute(post.url);
      const published = new Date(post.date);
      if (!Number.isFinite(published.valueOf())) throw new Error(`Invalid publish date for ${post.url}: ${post.date}`);
      const category = post.category ? `<category>${xml(post.category)}</category>` : "";
      return `<item><title>${xml(post.title)}</title><link>${xml(link)}</link><guid>${xml(link)}</guid><description>${xml(post.summary)}</description>${category}<pubDate>${published.toUTCString()}</pubDate></item>`;
    }).join("");
    const feedRoot = String(blogExports.feedRoot || prefix);
    if (!feedRoot.startsWith("/") || !feedRoot.endsWith("/") || feedRoot.startsWith("//") || feedRoot.includes("..")) {
      throw new Error("build.blogExports.feedRoot must be a safe root-relative directory ending in /");
    }
    const feed = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(blogExports.title || config.site.title)}</title><link>${xml(absolute(feedRoot))}</link><description>${xml(blogExports.description || config.site.description)}</description><language>${xml(blogExports.language || defaultLanguage)}</language><atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${xml(absolute(feedPath))}" rel="self" type="application/rss+xml"/>${items}</channel></rss>`;
    const feedFile = join(outputDir, feedPath);
    await mkdir(dirname(feedFile), { recursive: true });
    await writeFile(feedFile, feed, "utf8");
    for (const htmlFile of await listHtmlFiles(outputDir)) {
      let html = await readFile(htmlFile, "utf8");
      const relativePath = relative(outputDir, htmlFile).replace(/\\/g, "/");
      html = html.replaceAll('href="/rss.xml"', `href="${feedPath}"`);
      if (relativePath.startsWith(prefix.slice(1))) {
        html = html.replaceAll('content="/search-index.json"', `content="${searchPath}"`);
      }
      await writeFile(htmlFile, html, "utf8");
    }
  }
  if (sitemapEnabled && siteBaseUrl) {
    const sitemapDocuments = [
      ...(homePages.length ? homePages.map((doc) => doc === homePage ? { ...doc, url: "/", canonical: canonicalUrl("/", siteBaseUrl, doc.explicitCanonical) } : doc) : [{ url: "/", canonical: canonicalUrl("/", siteBaseUrl) }]),
      ...archivePages,
      ...posts,
      ...pages.filter((page) => !page.archive && !page.homepage),
      ...generatedPages
    ];
    const sitemapEntries = new Map();
    for (const doc of sitemapDocuments) {
      const path = typeof doc?.url === "string" ? doc.url : "";
      if (!path) continue;
      const location = normalizeExplicitCanonical(doc.canonical) || absoluteSiteUrl(path);
      if (!location) continue;
      let parsedLocation;
      try { parsedLocation = new URL(location); } catch { continue; }
      if (parsedLocation.origin !== siteBaseUrl) continue;
      const loc = parsedLocation.href;
      const lastmod = normalizeSitemapDate(doc.lastmod);
      const previous = sitemapEntries.get(loc);
      if (!previous || (lastmod && (!previous.lastmod || lastmod > previous.lastmod))) {
        sitemapEntries.set(loc, { lastmod });
      }
    }
    const sitemapUrls = [...sitemapEntries].map(([loc, entry]) =>
      `<url><loc>${escapeHtml(loc)}</loc>${entry.lastmod ? `<lastmod>${escapeHtml(entry.lastmod)}</lastmod>` : ""}</url>`
    ).join("");
    await writeFile(
      join(outputDir, "sitemap.xml"),
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapUrls}</urlset>`,
      "utf8"
    );
  } else {
    await rm(join(outputDir, "sitemap.xml"), { force: true });
  }
  if (robotsEnabled) {
    await writeFile(join(outputDir, "robots.txt"), robotsPlugin.render(siteBaseUrl, sitemapEnabled && Boolean(siteBaseUrl)), "utf8");
  } else {
    await rm(join(outputDir, "robots.txt"), { force: true });
  }

  if (llmsEnabled) {
    const summarize = (doc) => `- [${String(doc.title || "Page").replace(/[\r\n\[\]]/g, " ").trim()}](${absoluteSiteUrl(doc.url) || doc.url})${doc.summary ? `: ${String(doc.summary).replace(/[\r\n]+/g, " ").trim()}` : ""}`;
    const llmsPages = [...pages.filter((page) => !page.archive), ...posts, ...generatedPages];
    const llms = [
      `# ${String(config.site?.title || "Site").replace(/[\r\n]+/g, " ").trim()}`,
      config.site?.description ? `\n> ${String(config.site.description).replace(/[\r\n]+/g, " ").trim()}` : "",
      "\n## Pages",
      ...llmsPages.filter((doc) => doc.kind === "page").map(summarize),
      "\n## Articles",
      ...llmsPages.filter((doc) => doc.kind === "post").map(summarize)
    ].filter(Boolean).join("\n");
    await writeFile(join(outputDir, "llms.txt"), `${llms}\n`, "utf8");
  } else {
    await rm(join(outputDir, "llms.txt"), { force: true });
  }

  // 8. 持久化增量缓存
  await writeFile(cacheFile, JSON.stringify(nextCache), "utf8");

  await theme.runHook("afterBuild", { config, cwd, outputDir, posts, pages, startedAt: t0 });
  await siteComponents.run("afterBuild", { config, cwd, outputDir, posts, pages, generatedPages }, { config, cwd, outputDir, theme });

  const durationMs = Number((performance.now() - t0).toFixed(2));
  return {
    durationMs,
    postsCount: posts.length,
    pagesCount: pages.length,
    theme: theme.name,
    themeChain: theme.chain,
    outputDir
  };
}
