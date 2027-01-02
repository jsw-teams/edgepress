/**
 * EdgePress v2 增量构建引擎
 * - 递归扫描 Markdown 页面与文章，可通过 build.pagesDir 将页面放在 pages/<slug>/<language>.md
 * - SHA-256 增量哈希缓存：未修改文章跳过 Markdown 解析
 * - 输出：静态 HTML、指纹化/压缩 CSS & JS、搜索/RSS、robots.txt 与 sitemap.xml
 */
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile, rm, stat, rename } from "node:fs/promises";
import { checkBuildPaths, stageOutput } from "./output.js";
import { validateSiteConfig, validateLanguage } from "./config.js";
import { resolve, join, basename, extname, dirname, relative, sep } from "node:path";
import { mapPool, parseFrontmatter, parseYaml, renderMarkdown, minifyCss, escapeHtml } from "./content.js";
import { loadTheme } from "./theme-engine.js";
import { assertAccessibleHtml, validateDesignTokens } from "./accessibility.js";
import { imageAttribute, createImagePipeline, prioritizeMainContentImage, preloadPriorityImages, insertHeadEarly } from "./images.js";
import { createFaviconIco } from "./favicon.js";
import { createBuiltInComponents } from "./components/index.js";
import { loadSiteComponents } from "./components/site.js";
import { emitComponentAssets } from "./components/assets.js";
import { languageName } from "./components/i18n.js";
import { inspectPage, createResources } from "./components/resources.js";
import { formatDocumentUrl, normalizeRoute } from "./permalinks.js";
import { localeFamily } from "./components/i18n.js";
import { minifyJavaScript } from "./javascript-minifier.js";
import { isSafeObjectKey, parseSafeJson } from "./html.js";
import { annotateMediaDurations, createMediaMetadataIndex, mediaInfo } from "./media-metadata.js";

const { version: engineVersion } = JSON.parse(await readFile(new URL("../package.json",import.meta.url),"utf8"));
function compactScript(source, config) {
  return config.build?.minifyJs===false ? source : minifyJavaScript(source);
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
  const firstHeading = /^\s*<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/i.exec(output);
  if (title && firstHeading && normalizeVisibleText(firstHeading[3]) === title) {
    const id = firstHeading[2].match(/\bid\s*=\s*(["'])(.*?)\1/i)?.[2];
    const anchor = id ? `<span id="${escapeHtml(id)}" class="ep-anchor-target" aria-hidden="true"></span>` : "";
    output = output.slice(0, firstHeading.index) + anchor + output.slice(firstHeading.index + firstHeading[0].length);
  }

  const description = normalizeVisibleText(Object.hasOwn(page, "authoredDescription") ? page.authoredDescription : page.description || page.summary);
  if (description) {
    const intro = /^(\s*(?:<span [^>]*class="ep-anchor-target"[^>]*><\/span>\s*)?)<p>([^<]+)<\/p>/i.exec(output);
    if (intro && normalizeVisibleText(intro[2]) === description) output = intro[1] + output.slice(intro[0].length);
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
  const directory = fileURLToPath(new URL("./", import.meta.url));
  const inputs = (await listFilesRecursively(directory)).filter(path => /\.(?:js|css|html|json)$/.test(path));
  const hashes = await mapPool(inputs, 8, async path => [relative(directory,path),sha256(await readFile(path))]);
  digest.update(JSON.stringify([engineVersion,hashes]));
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
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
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

async function copyDirectory(source, destination, concurrency) {
  const files = await listFilesRecursively(source);
  const dirs = new Set(files.map(file => dirname(join(destination, relative(source, file)))));
  await mapPool([...dirs], concurrency, dir => mkdir(dir, { recursive: true }));
  await mapPool(files, concurrency, file => copyFile(file, join(destination, relative(source, file))));
  return files.filter(file => /\.html?$/i.test(file)).map(file => relative(source, file));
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
    if (/^(?:layer|supports)\b/i.test(media)) return null;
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

function splitTopLevelSelectors(selectorText) {
  const parts = [];
  let start = 0;
  let paren = 0;
  let bracket = 0;
  let quote = "";
  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (quote) {
      if (ch === "\\" && i + 1 < selectorText.length) { i++; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "(") paren++;
    else if (ch === ")" && paren > 0) paren--;
    else if (ch === "[") bracket++;
    else if (ch === "]" && bracket > 0) bracket--;
    else if (ch === "," && paren === 0 && bracket === 0) {
      const part = selectorText.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const tail = selectorText.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

const STATIC_PRUNE_PREFIXES = [
  "ep-generative-field", "ep-light-study", "ep-spatial-hero", "ep-kinetic-header",
  "ep-object3d", "ep-carousel3d", "ep-cube3d", "ep-block--flipcard", "ep-block--accordion",
  "ep-callout", "ep-footnotes", "ep-footnote-", "ep-task-item", "ep-post-list",
  "ep-home-feed-group", "ep-surface--", "ep-canvas-control", "ep-network-", "ep-plane", "ep-error-",
  "ep-exhibit", "ep-exhibition", "ep-languages", "ep-language-", "ep-section-heading",
  "ep-section-kicker", "ep-page-kicker", "ep-scene", "ep-badge", "ep-taxonomy-",
  "ep-article-layout--with-sidebar", "ep-page-aside"
];

function extractPageCssContext(html) {
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] || "";
  const attrs = new Map();
  for (const m of htmlTag.matchAll(/\s(data-ep-[a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    attrs.set(m[1].toLowerCase(), (m[2] ?? m[3] ?? m[4] ?? "").toLowerCase());
  }
  const classes = new Set();
  for (const m of html.matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    for (const token of (m[1] ?? m[2] ?? "").split(/\s+/)) {
      if (token) classes.add(token);
    }
  }
  const activePrefixes = new Set();
  for (const cls of classes) {
    for (const prefix of STATIC_PRUNE_PREFIXES) {
      if (cls === prefix || cls.startsWith(prefix)) activePrefixes.add(prefix);
    }
  }
  const hasTabs = /\sdata-ep-tabs\b/i.test(html);
  const hasHorizon = /\sdata-ep-horizon\b/i.test(html);
  const hasArticle = classes.has("ep-article-layout");
  const key = [...attrs.entries()].sort().map(([k, v]) => `${k}=${v}`).join("&") + "|" +
    [...classes].filter(c => /^(?:ep-layout--|ep-page-layout--|ep-exhibition--|ep-block--)/.test(c)).sort().join(",") + "|" +
    [...activePrefixes].sort().join(",") + `|t=${Number(hasTabs)}|h=${Number(hasHorizon)}|a=${Number(hasArticle)}`;
  return { attrs, classes, activePrefixes, hasTabs, hasHorizon, hasArticle, key };
}

function selectorMatchesPage(selector, ctx) {
  // Check exact data-ep-design* / data-ep-context attribute selectors against <html>
  for (const m of selector.matchAll(/\[(data-ep-(?:design(?:-[a-z]+)?|context))\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\]/gi)) {
    const attr = m[1].toLowerCase();
    const expected = (m[2] ?? m[3] ?? m[4] ?? "").toLowerCase();
    if (attr === "data-ep-design-atmosphere" && !ctx.attrs.has(attr)) return false;
    if (ctx.attrs.has(attr) && ctx.attrs.get(attr) !== expected) return false;
  }
  if (!ctx.hasTabs && /\[(?:data-ep-tabs|role="tab(?:list|panel)?")\]/i.test(selector)) return false;
  if (!ctx.hasHorizon && /\[data-ep-horizon\b/i.test(selector)) return false;
  if (!ctx.hasArticle && /\.(?:paper-reading-progress|paper-top|paper-action|ep-article-layout|ep-page-aside)\b/.test(selector)) return false;
  // Check layout, exhibition, and block variant classes
  for (const m of selector.matchAll(/\.(ep-(?:page-layout|layout|exhibition|block)--[a-z0-9-]+)/gi)) {
    if (!ctx.classes.has(m[1])) return false;
  }
  // Check static-only feature blocks
  for (const m of selector.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
    const cls = m[1];
    for (const prefix of STATIC_PRUNE_PREFIXES) {
      if ((cls === prefix || cls.startsWith(prefix)) && !ctx.activePrefixes.has(prefix)) return false;
    }
  }
  return true;
}

function pruneUnusedCss(css, ctx) {
  let out = "";
  let i = 0;
  const n = css.length;
  const skipWsAndComments = () => {
    while (i < n) {
      if (css[i] === "/" && css[i + 1] === "*") {
        const end = css.indexOf("*/", i + 2);
        i = end === -1 ? n : end + 2;
      } else if (/\s/.test(css[i])) {
        i++;
      } else break;
    }
  };
  const readBalancedBlock = () => {
    // Assumes css[i] === '{'
    const start = i + 1;
    let depth = 1;
    let quote = "";
    i++;
    while (i < n && depth > 0) {
      const ch = css[i];
      if (quote) {
        if (ch === "\\" && i + 1 < n) { i += 2; continue; }
        if (ch === quote) quote = "";
      } else if (ch === "/" && css[i + 1] === "*") {
        const end = css.indexOf("*/", i + 2);
        i = end === -1 ? n : end + 2;
        continue;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const body = css.slice(start, i);
          i++;
          return body;
        }
      }
      i++;
    }
    return css.slice(start);
  };

  while (i < n) {
    skipWsAndComments();
    if (i >= n) break;
    const preludeStart = i;
    let quote = "";
    while (i < n) {
      const ch = css[i];
      if (quote) {
        if (ch === "\\" && i + 1 < n) { i += 2; continue; }
        if (ch === quote) quote = "";
      } else if (ch === "/" && css[i + 1] === "*") {
        const end = css.indexOf("*/", i + 2);
        i = end === -1 ? n : end + 2;
        continue;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "{" || ch === ";") {
        break;
      }
      i++;
    }
    const prelude = css.slice(preludeStart, i).trim();
    if (i >= n) {
      if (prelude) out += prelude;
      break;
    }
    if (css[i] === ";") {
      i++;
      if (prelude) out += prelude + ";";
      continue;
    }
    const body = readBalancedBlock();
    if (prelude.startsWith("@")) {
      if (/^@(?:media|supports|container|layer)\b/i.test(prelude)) {
        const inner = pruneUnusedCss(body, ctx).trim();
        if (inner) out += `${prelude}{${inner}}`;
      } else {
        out += `${prelude}{${body}}`;
      }
    } else {
      const kept = splitTopLevelSelectors(prelude).filter(sel => selectorMatchesPage(sel, ctx));
      if (kept.length) out += `${kept.join(",")}{${body}}`;
    }
  }
  return out;
}

function extractCriticalFontUrls(css) {
  const urls = [];
  const seen = new Set();
  for (const m of css.matchAll(/@font-face\s*\{([^}]+)\}/gi)) {
    const face = m[1];
    for (const u of face.matchAll(/url\(\s*["']?([^"')]+?\.woff2(?:\?[^"')]+)?)["']?\s*\)/gi)) {
      const href = u[1].trim();
      if (href.startsWith("/") && !href.startsWith("//") && !seen.has(href)) {
        seen.add(href);
        urls.push(href);
      }
    }
  }
  return urls.slice(0, 4);
}

async function bundleRenderBlockingStylesheets(html, outputDir, assetsOutDir, bundleCache = new Map()) {
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i);
  if (!head) return html;
  const ctx = extractPageCssContext(html);
  const allLinks = [...head[0].matchAll(/<link\b[^>]*>/gi)];
  const deferredLinks = allLinks.filter((match) => /\sdata-ep-deferred-style\b/i.test(match[0]));
  const blockingLinks = allLinks.filter((match) =>
    /^stylesheet$/i.test(imageAttribute(match[0], "rel") || "") && !/\sdata-ep-deferred-style\b/i.test(match[0])
  );
  const replacements = new Map();
  let criticalFonts = [];
  let criticalStyles = [];

  const readChunk = async (href) => {
    const resolved = localStylesheetUrl(href);
    if (!resolved) return null;
    const file = resolve(outputDir, resolved.pathname.replace(/^\/+/, ""));
    if (!file.startsWith(resolve(outputDir) + sep)) return null;
    const chunkKey = "css:" + file;
    if (!bundleCache.has(chunkKey)) {
      bundleCache.set(chunkKey, readFile(file, "utf8").then(
        css => inlineStylesheetImports(css, resolved.href, outputDir, new Set([file])),
        error => { if (error.code !== "ENOENT") throw error; return null; }
      ));
    }
    return bundleCache.get(chunkKey);
  };

  // 1. Bundle & prune critical render-blocking stylesheets into one minimal CSS file
  let group = [];
  let previousEnd = 0;
  const flush = async () => {
    const entries = group;
    group = [];
    if (!entries.length || entries.some(({ tag }) => /\s(?:media|disabled|integrity|crossorigin)\b/i.test(tag))) return;
    const hrefs = entries.map((entry) => imageAttribute(entry.tag, "href"));
    if (hrefs.some((href) => !href || !href.startsWith("/") || href.startsWith("//"))) return;
    const cacheKey = "crit:" + ctx.key + "\0" + hrefs.join("\0");
    if (!bundleCache.has(cacheKey)) {
      bundleCache.set(cacheKey, (async () => {
        const chunks = [];
        for (const href of hrefs) {
          const expanded = await readChunk(href);
          if (expanded === null) return null;
          chunks.push(expanded);
        }
        const rawBundle = chunks.join("\n");
        const pruned = pruneUnusedCss(rawBundle, ctx);
        const finalCss = minifyCss(pruned);
        const filename = "ep-site." + sha256(finalCss) + ".css";
        await writeFile(join(assetsOutDir, filename), finalCss, "utf8");
        return { filename, css: finalCss, fonts: extractCriticalFontUrls(finalCss) };
      })());
    }
    const result = await bundleCache.get(cacheKey);
    if (!result) return;
    criticalFonts = [...new Set([...criticalFonts, ...result.fonts])];
    replacements.set(
      entries[0].index,
      `<style data-ep-critical-css>${result.css.replace(/<\/style/gi, "<\\/style")}</style><noscript><link rel="stylesheet" href="/assets/${result.filename}"></noscript>`
    );
    for (const entry of entries.slice(1)) replacements.set(entry.index, "");
  };
  for (const link of blockingLinks) {
    if (/<style\b/i.test(head[0].slice(previousEnd, link.index))) await flush();
    group.push({ index: link.index, tag: link[0] });
    previousEnd = link.index + link[0].length;
  }
  await flush();

  // 2. Bundle non-render-blocking overlay component stylesheets into one low-priority deferred CSS file (CSP-safe)
  if (deferredLinks.length) {
    const hrefs = deferredLinks.map((entry) => imageAttribute(entry[0], "href"));
    if (hrefs.every((href) => href && href.startsWith("/") && !href.startsWith("//"))) {
      const cacheKey = "defer:" + hrefs.join("\0");
      if (!bundleCache.has(cacheKey)) {
        bundleCache.set(cacheKey, (async () => {
          const chunks = [];
          for (const href of hrefs) {
            const expanded = await readChunk(href);
            if (expanded === null) return null;
            chunks.push(expanded);
          }
          const bundle = chunks.join("\n");
          const filename = "ep-deferred." + sha256(bundle) + ".css";
          await writeFile(join(assetsOutDir, filename), bundle, "utf8");
          return filename;
        })());
      }
      const filename = await bundleCache.get(cacheKey);
      if (filename) {
        replacements.set(
          deferredLinks[0].index,
          `<link rel="preload" as="style" href="/assets/${filename}" fetchpriority="low" data-ep-deferred-style><noscript><link rel="stylesheet" href="/assets/${filename}"></noscript>`
        );
        for (const entry of deferredLinks.slice(1)) replacements.set(entry.index, "");
      }
    }
  }

  if (!replacements.size) return html;
  let bundledHead = head[0].replace(/<link\b[^>]*>/gi, (tag, index) => replacements.has(index) ? replacements.get(index) : tag);
  const earlyPreloads = [
    ...criticalFonts.map((href) => `<link rel="preload" as="font" type="font/woff2" href="${escapeHtml(href)}" crossorigin>`)
  ];
  if (earlyPreloads.length) bundledHead = insertHeadEarly(bundledHead, earlyPreloads.join("\n  "));
  return html.slice(0, head.index) + bundledHead + html.slice(head.index + head[0].length);
}

const viewDates = new Map();
function formatViewDate(date, language) {
  const isoDay = /^(\d{4}-\d\d-\d\d)(?:T|$)/.exec(String(date))?.[1];
  if (!isoDay) return "";
  const time = new Date(isoDay + "T00:00:00Z");
  if (!Number.isFinite(+time) || !time.toISOString().startsWith(isoDay)) return "";
  if (!viewDates.has(language)) viewDates.set(language, new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }));
  return viewDates.get(language).format(time);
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
  en: { latest:"Latest updates", readMinutes:"min read", contents:"On this page", archive:"Archive", categories:"Categories", tags:"Tags", allPosts:"All posts", archiveCountPrefix:"Browse", archiveCountSuffix:"published posts", search:"Search", openSearch:"Open site search", searchLabel:"Search this site", searchPlaceholder:"Title, tag, or keyword", close:"Close", navigation:"Primary navigation", skipToContent:"Skip to content", menu:"Menu", menuOpen:"Open navigation", menuClose:"Close navigation", resources:"Site resources", rss:"RSS feed", sitemap:"Sitemap", privacy:"Privacy settings", themeLabel:"Appearance", themeLight:"Switch to light theme", themeDark:"Switch to dark theme", error404Title:"Page not found", error404Message:"This address does not point to a published page.", error403Title:"Access denied", error403Message:"You do not have permission to view this page.", error5xxTitle:"Service unavailable", error5xxMessage:"The site could not complete this request. Please try again later.", errorHome:"Return home" },
  "zh-CN": { latest:"近期动态", readMinutes:"分钟阅读", contents:"本页目录", archive:"文章归档", categories:"文章分类", tags:"文章标签", allPosts:"全部文章", archiveCountPrefix:"共收录", archiveCountSuffix:"篇文章", search:"搜索", openSearch:"打开站内搜索", searchLabel:"搜索关键词", searchPlaceholder:"输入标题、标签或关键词", close:"关闭", navigation:"主导航", skipToContent:"跳转到正文", menu:"菜单", menuOpen:"展开导航", menuClose:"收起导航", resources:"站点资源", rss:"RSS 订阅", sitemap:"站点地图", privacy:"隐私设置", themeLabel:"外观", themeLight:"切换为浅色主题", themeDark:"切换为深色主题", error404Title:"页面不存在", error404Message:"这个地址没有对应的已发布页面。", error403Title:"无权访问", error403Message:"你没有权限查看此页面。", error5xxTitle:"服务暂不可用", error5xxMessage:"网站暂时无法完成此请求，请稍后重试。", errorHome:"返回首页" },
  "zh-TW": { latest:"近期動態", readMinutes:"分鐘閱讀", contents:"本頁目錄", archive:"文章歸檔", categories:"文章分類", tags:"文章標籤", allPosts:"全部文章", archiveCountPrefix:"共收錄", archiveCountSuffix:"篇文章", search:"搜尋", openSearch:"開啟站內搜尋", searchLabel:"搜尋關鍵字", searchPlaceholder:"輸入標題、標籤或關鍵字", close:"關閉", navigation:"主導覽", skipToContent:"跳至正文", menu:"選單", menuOpen:"展開導覽", menuClose:"收合導覽", resources:"網站資源", rss:"RSS 訂閱", sitemap:"網站地圖", privacy:"隱私設定", themeLabel:"外觀", themeLight:"切換為淺色主題", themeDark:"切換為深色主題", error404Title:"找不到頁面", error404Message:"這個網址沒有對應的已發布頁面。", error403Title:"無權存取", error403Message:"你沒有權限查看此頁面。", error5xxTitle:"服務暫時無法使用", error5xxMessage:"網站暫時無法完成此請求，請稍後再試。", errorHome:"返回首頁" },
  ja: { latest:"最近の更新", readMinutes:"分で読めます", contents:"目次", archive:"記事一覧", categories:"カテゴリー", tags:"タグ", allPosts:"すべての記事", archiveCountPrefix:"公開記事", archiveCountSuffix:"件", search:"検索", openSearch:"サイト内検索を開く", searchLabel:"サイト内を検索", searchPlaceholder:"タイトル、タグ、キーワード", close:"閉じる", navigation:"メインナビゲーション", skipToContent:"本文へ移動", menu:"メニュー", menuOpen:"ナビゲーションを開く", menuClose:"ナビゲーションを閉じる", resources:"サイト情報", rss:"RSS", sitemap:"サイトマップ", privacy:"プライバシー設定", themeLabel:"外観", themeLight:"ライトテーマに切り替え", themeDark:"ダークテーマに切り替え", error404Title:"ページが見つかりません", error404Message:"このアドレスに公開済みのページはありません。", error403Title:"アクセスできません", error403Message:"このページを表示する権限がありません。", error5xxTitle:"サービスを利用できません", error5xxMessage:"リクエストを完了できませんでした。しばらくしてからもう一度お試しください。", errorHome:"ホームに戻る" }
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
  const build = { staticDir: "static", assetsDir: join(config.build?.contentDir || "content", "assets"), ...config.build };
  config = validateSiteConfig({ ...config, build, components: merged });
  const project = resolve(cwd);
  const contentDir = resolve(project, build.contentDir || "content");
  const pagesDir = resolve(project, build.pagesDir || join(contentDir, "pages"));
  const themesDir = resolve(project, build.themesDir || "themes");
  const outputDir = resolve(project, build.outputDir || "dist");
  const cacheDir = resolve(project, build.cacheDir || ".edgepress");
  const staticRoots = [build.staticDir, build.assetsDir].filter(Boolean).map(dir => resolve(project, dir));
  await checkBuildPaths(project, outputDir, cacheDir, [contentDir, pagesDir, themesDir, ...staticRoots]);
  const result = await stageOutput(outputDir, stage => compileSite(config, project, options, {
    outputDir: stage, contentDir, pagesDir, themesDir, cacheDir, t0
  }));
  return { ...result, durationMs: Number((performance.now() - t0).toFixed(2)) };
}

async function compileSite(config, cwd, options, paths) {
  const { outputDir, contentDir, pagesDir, themesDir, cacheDir, t0 } = paths;
  const [engineStamp, siteDataFiles] = await Promise.all([renderEngineStamp(), loadSiteData(contentDir)]);
  const siteBaseUrl = normalizeSiteBaseUrl(config.site.url);
  const merged = config.components;
  const builtIns = createBuiltInComponents(config);
  const musicPlugin = builtIns.music;
  const mediaPlugin = builtIns.media;
  const docViewerPlugin = builtIns.docViewer;
  const imageViewerPlugin = builtIns.imageViewer;
  const searchPlugin = builtIns.search;
  const consentPlugin = builtIns.consent;
  const rssPlugin = builtIns.rss;
  const robotsPlugin = builtIns.robots;
  const sitemapPlugin = builtIns.sitemap;
  const tocPlugin = builtIns.toc;
  const sponsorPlugin = builtIns.sponsor;
  const accessibilityPlugin = builtIns.accessibility;
  const codePlugin = builtIns.code;
  const languageSelectorPlugin = builtIns.languageSelector;
  const postNavigationPlugin = builtIns.postNavigation;
  const dataSaverPlugin = builtIns.dataSaver;
  const spatialPlugin = builtIns.spatial;
  const consentEnabled = consentPlugin.enabled;
  const rssEnabled = rssPlugin.enabled;
  const robotsEnabled = robotsPlugin.enabled;
  const sitemapEnabled = sitemapPlugin.enabled;
  const llmsEnabled = merged.llms !== false && merged.llms?.enabled !== false;
  const rssLinkEnabled = rssEnabled && rssPlugin.showLink;
  const sitemapLinkEnabled = sitemapEnabled && sitemapPlugin.showLink;
  const dataSaverSource = config.theme?.dataSaver ?? config.components?.dataSaver ?? null;
  const dataSaverEnabled = dataSaverPlugin.enabled;
  const postNavigationEnabled = postNavigationPlugin.enabled;
  const siteSearchEnabled = searchPlugin.enabled;
  const concurrency = config.build?.concurrency || 8;
  const auxiliaryHtml = new Set();

  await mkdir(cacheDir, { recursive: true });
  for (const directory of [config.build?.staticDir, config.build?.assetsDir].filter(Boolean)) {
    const source = resolve(cwd, directory);
    for (const file of await copyDirectory(source, outputDir, concurrency)) auxiliaryHtml.add(file);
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

  const siteAssets = await fingerprintTrustedSiteAssets(config, cwd, outputDir);
  siteAssets.stylesheets ||= [];
  siteAssets.clientModules ||= [];
  const componentAssets = await emitComponentAssets(siteComponents.assets, cwd, assetsOutDir);

  const stylesheets = [];
  const scripts = [];
  const sceneFiles = new Set(Object.values(theme.sceneModules));
  for (const name of sceneFiles) {
    if(typeof name!=="string" || !/^[\w./-]+\.js$/.test(name) || !assetMap.has(name))
      throw new Error("Missing or invalid theme scene module "+String(name));
  }

  for (const [name, fullPath] of assetMap.entries()) {
    if(sceneFiles.has(name)) continue;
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
  }
  const layoutsSource = await readFile(new URL("./runtime/layouts.css", import.meta.url), "utf8");
  const layoutsText = config.build?.minifyCss !== false ? minifyCss(layoutsSource) : layoutsSource;
  const layoutsName = `ep-layouts.${sha256(layoutsText)}.css`;
  await writeFile(join(assetsOutDir, layoutsName), layoutsText, "utf8");
  stylesheets.push(`/assets/${layoutsName}`);
  if (accessibilityPlugin.enabled) {
    const accessibilityCss = await readFile(accessibilityPlugin.runtimeStylesheet);
    const accessibilityText = config.build?.minifyCss !== false ? minifyCss(accessibilityCss.toString("utf8")) : accessibilityCss.toString("utf8");
    const accessibilityName = `ep-accessibility.${sha256(accessibilityText)}.css`;
    await writeFile(join(assetsOutDir, accessibilityName), accessibilityText, "utf8");
    stylesheets.push(`/assets/${accessibilityName}`);
  }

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

  let musicRuntime;
  const deferredStylesheets = [];
  const musicOptions = musicPlugin.resolveOptions(mediaMetadata, mediaInfo);
  const externalLinksPlugin = builtIns.externalLinks;
  const externalOptions = externalLinksPlugin?.resolveOptions?.();
  for (const [name, options, scriptUrl, cssUrl] of [
    ["external", externalOptions, externalLinksPlugin?.runtimeScript, externalLinksPlugin?.runtimeStylesheet],
    ["music", musicOptions, musicPlugin.runtimeScript, musicPlugin.runtimeStylesheet]
  ]) {
    if (!options?.enabled) continue;
    for (const [ext, url] of [["css", cssUrl], ["js", scriptUrl]]) {
      let source = await readFile(url, "utf8");
      if (ext === "js") source = "(() => { const settings = " + JSON.stringify(options) + ";\n" + source + "\n})();";
      if (ext === "js") source = compactScript(source, config);
      else if (config.build?.minifyCss !== false) source = minifyCss(source);
      const filename = "ep-" + name + "." + sha256(source) + "." + ext;
      await writeFile(join(assetsOutDir, filename), source);
      if (name === "music" && ext === "js") musicRuntime = "/assets/" + filename;
      else if (ext === "css" && (name === "external" || (name === "music" && options.launcher === "header" && options.collapsed !== false))) {
        deferredStylesheets.push("/assets/" + filename);
      } else (ext === "css" ? stylesheets : scripts).push("/assets/" + filename);
    }
  }
  const coreRuntimeSource = await readFile(new URL("./runtime/core.js", import.meta.url), "utf8");
  const coreRuntimeScript = compactScript(coreRuntimeSource, config);
  const coreRuntimeName = `ep-core.${sha256(coreRuntimeScript)}.js`;
  await writeFile(join(assetsOutDir, coreRuntimeName), coreRuntimeScript);
  scripts.unshift(`/assets/${coreRuntimeName}`);
  const themeInitIndex = scripts.findIndex((src) => /^\/assets\/theme-init\.[a-f0-9]+\.js$/.test(src));
  const themeInitSrc = themeInitIndex === -1 ? "" : scripts.splice(themeInitIndex, 1)[0];
  const themeInitTag = themeInitSrc ? `<script defer src="${themeInitSrc}"></script>` : "";
  const stylesheetTags = [
    themeInitTag,
    ...stylesheets.map((href) => `<link rel="stylesheet" href="${href}">`),
    ...deferredStylesheets.map((href) => `<link rel="stylesheet" href="${href}" data-ep-deferred-style>`)
  ].filter(Boolean).join("\n  ");
  if (languageSelectorPlugin.interactive && (languageSelectorPlugin.autoDetect || languageSelectorPlugin.enabled)) {
    const detectionSource = `document.documentElement.dataset.epDetectLanguage = "${languageSelectorPlugin.autoDetect}";\n` + await readFile(languageSelectorPlugin.runtimeScript, "utf8");
    const detectionScript = compactScript(detectionSource, config);
    const detectionName = `ep-language-detect.${sha256(detectionScript)}.js`;
    await writeFile(join(assetsOutDir, detectionName), detectionScript);
    scripts.push(`/assets/${detectionName}`);
  }
  const scriptTags = scripts.map((src) => {
    const low = /^\/assets\/ep-(?:external|language-detect)\.[a-f0-9]+\.js$/.test(src);
    return `<script defer${low ? ' fetchpriority="low"' : ""} src="${src}"></script>`;
  }).join("\n  ");
  const optimizeImages = createImagePipeline(outputDir, config.build.imageSizes, {
    cwd,
    cacheDir,
    imageCrops: config.build.imageCrops,
    autoCrop: config.build.autoCropImages
  });
  const nonLcpImagePaths = new Set();
  if (config.build?.imageCrops && typeof config.build.imageCrops === "object") {
    for (const [imgPath, entry] of Object.entries(config.build.imageCrops)) {
      const rules = Array.isArray(entry) ? entry : [entry];
      if (rules.some((rule) => rule && rule.lcp === false)) nonLcpImagePaths.add(imgPath);
    }
  }
  const bundleCache = new Map();
  async function finalizeHtml(html, file, route = "/") {
    const key = relative(outputDir, file);
    auxiliaryHtml.delete(key);
    html = await optimizeImages(prioritizeMainContentImage(html, nonLcpImagePaths), dirname(file), route);
    html = await bundleRenderBlockingStylesheets(html, outputDir, assetsOutDir, bundleCache);
    html = preloadPriorityImages(html);
    await writeFile(file, html, "utf8");
  }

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
    const documents = await mapPool(files, concurrency, async file => {
      const raw = getOverride(file)?.raw ?? await readFile(file, "utf8");
      try { return { file, raw, ...parseFrontmatter(raw) }; }
      catch (error) { throw new Error(file + ": " + error.message, { cause: error }); }
    });
    for (const parsed of documents) {
      const { file } = parsed;
      rawDocs.set(resolve(file), parsed);
      const language = validateLanguage(parsed.data.lang || config.site.language || "en", file + " lang");
      const slug = documentSlug(file, kind, language);
      const sourceRoot = documentSourceRoot(kind, contentDir, pagesDir);
      const sourcePath = relative(sourceRoot, file).replace(/\\/g, "/").replace(/\.md$/i, "");
      const date = parsed.data.date || "2026-01-01";
      const url = formatDocumentUrl({ explicit: parsed.data.url || parsed.data.permalink, pattern: config.permalinks?.[kind], kind, slug, data: { ...parsed.data, date, sourcePath, permalinkDefaults: config.permalink_defaults || config.permalinks?.defaults, default_category: config.default_category }, language });
      const plain = parsed.body.replace(/[#*`>\[\]()_-]/g, " ").replace(/\s+/g, " ").trim();
      docIndex.push({
        ...parsed.data, readMinutes: estimateReadMinutes(plain), year: String(date).slice(0,4),
        dateLabel: formatViewDate(date, language), kind: `${kind}s`, slug, sourcePath, url, title: parsed.data.title || slug, summary: parsed.data.summary || parsed.data.description || plain.slice(0, 140), description: parsed.data.description || parsed.data.summary || "", lang: language, tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [], category: parsed.data.category || "", date, draft: Boolean(parsed.data.draft) });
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
    taxonomies: config.taxonomies,
    components: config.components,
    permalinks: config.permalinks,
    categoryPages: config.build?.categoryPages,
    blogExports: config.build?.blogExports,
  }));

  // Automatic taxonomy resolution (categories & tags) derived directly from post frontmatter
  const taxonomySetting = (key, defaultBase) => {
    const raw = config.taxonomies?.[key];
    if (raw === false) return { enabled: false, basePath: defaultBase, slugs: {}, labels: {}, descriptions: {} };
    const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const basePath = String(obj.basePath || defaultBase).replace(/^\/+|\/+$/g, "") || defaultBase;
    return {
      enabled: obj.enabled !== false,
      basePath,
      slugs: obj.slugs && typeof obj.slugs === "object" ? obj.slugs : {},
      labels: obj.labels && typeof obj.labels === "object" ? obj.labels : {},
      descriptions: obj.descriptions && typeof obj.descriptions === "object" ? obj.descriptions : {}
    };
  };
  const categoriesConfig = taxonomySetting("categories", "categories");
  const tagsConfig = taxonomySetting("tags", "tags");
  const taxonomyDefaultLang = config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en";
  const indexHomeByLang = new Map(docIndex.filter((d) => d.kind === "pages" && d.homepage && !d.draft).map((d) => [d.lang.toLowerCase(), d]));
  const langPrefixFor = (language) => {
    if (String(language).toLowerCase() === String(taxonomyDefaultLang).toLowerCase()) return "";
    const home = indexHomeByLang.get(String(language).toLowerCase());
    return home?.url && home.url !== "/" ? home.url.replace(/\/+$/, "") : `/${String(language).toLowerCase()}`;
  };
  const slugifyTaxonomy = (raw, slugMap) => {
    const value = String(raw || "").trim();
    const mapped = slugMap[value] || slugMap[value.toLowerCase()];
    if (typeof mapped === "string" && mapped.trim()) return mapped.trim().replace(/^\/+|\/+$/g, "");
    const clean = value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^\p{L}\p{N}-]+/gu, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
    return clean || sha256(value).slice(0, 8);
  };
  const encodeRouteSlug = (slug) => slug.split("/").map((part) => encodeURIComponent(part)).join("/");
  const taxonomyByLang = new Map();
  const buildTaxonomySkeleton = () => {
    const activePosts = docIndex.filter((d) => d.kind === "posts" && !d.draft);
    const langs = [...new Set(activePosts.map((d) => d.lang))];
    for (const language of langs) {
      const langPosts = activePosts.filter((d) => d.lang === language);
      const prefix = langPrefixFor(language);
      const localizedData = { ...siteDataFiles.default, ...(siteDataFiles.languages[language.toLowerCase()] || {}) };
      const pTitles = projectTitleMap(localizedData.projects);
      const catMap = new Map();
      const tagMap = new Map();
      if (categoriesConfig.enabled) {
        for (const post of langPosts) {
          const rawCat = String(post.category || "").trim();
          if (!rawCat) continue;
          const visibleLabel = categoryLabelFor(rawCat, pTitles, { ...config.homeFeed?.labels, ...categoriesConfig.labels }, language, config.homeFeed?.hiddenCategories);
          if (!visibleLabel) continue;
          const slug = slugifyTaxonomy(rawCat, categoriesConfig.slugs);
          const key = slug.toLowerCase();
          if (!catMap.has(key)) {
            const desc = selectLocaleValue(categoriesConfig.descriptions[rawCat] ?? categoriesConfig.descriptions[slug], language, "");
            catMap.set(key, {
              raw: rawCat,
              slug,
              label: String(visibleLabel),
              description: typeof desc === "string" ? desc : "",
              url: `${prefix}/${categoriesConfig.basePath}/${encodeRouteSlug(slug)}/`,
              count: 0,
              posts: []
            });
          }
          catMap.get(key).count += 1;
        }
      }
      if (tagsConfig.enabled) {
        for (const post of langPosts) {
          for (const rawTag of Array.isArray(post.tags) ? post.tags : []) {
            const cleanTag = String(rawTag || "").trim();
            if (!cleanTag) continue;
            const slug = slugifyTaxonomy(cleanTag, tagsConfig.slugs);
            const key = slug.toLowerCase();
            if (!tagMap.has(key)) {
              const label = selectLocaleValue(tagsConfig.labels[cleanTag] ?? tagsConfig.labels[slug], language, cleanTag);
              const desc = selectLocaleValue(tagsConfig.descriptions[cleanTag] ?? tagsConfig.descriptions[slug], language, "");
              tagMap.set(key, {
                raw: cleanTag,
                slug,
                label: String(label || cleanTag),
                description: typeof desc === "string" ? desc : "",
                url: `${prefix}/${tagsConfig.basePath}/${encodeRouteSlug(slug)}/`,
                count: 0,
                posts: []
              });
            }
            tagMap.get(key).count += 1;
          }
        }
      }
      const sortTax = (list) => [...list].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, language));
      taxonomyByLang.set(language.toLowerCase(), {
        language,
        prefix,
        categoriesIndexUrl: `${prefix}/${categoriesConfig.basePath}/`,
        tagsIndexUrl: `${prefix}/${tagsConfig.basePath}/`,
        categories: sortTax(catMap.values()),
        tags: sortTax(tagMap.values()),
        categoryByRaw: new Map([...catMap.values()].map((c) => [c.raw.toLowerCase(), c])),
        tagByRaw: new Map([...tagMap.values()].map((t) => [t.raw.toLowerCase(), t]))
      });
    }
  };
  buildTaxonomySkeleton();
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
    if (attrs.offset) items = items.slice(attrs.offset);
    if (attrs.limit != null) items = items.slice(0, Math.max(0, Math.min(500, Math.floor(Number(attrs.limit) || 0))));
    return items;
  };
  const parseDoc = async (file, kind) => {
    const { raw, data, body: sourceBody } = rawDocs.get(resolve(file));
    const categoryPageOptions = config.build?.categoryPages;
    const categoryDirectory = String(categoryPageOptions?.directory || "categories").replace(/^\/+|\/+$/g, "");
    const relativePagePath = relative(pagesDir, file).replace(/\\/g, "/");
    const isConfiguredCategoryPage = Boolean(categoryPageOptions && categoryPageOptions.enabled !== false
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
    const hash = sha256(`${engineStamp}\0${theme.stamp}\0${siteComponents.stamp}\0${dataDigest}\0${renderConfigDigest}\0${kind}\0${relative(cwd, file)}\0${cacheLanguage}\0${isConfiguredCategoryPage ? docIndexDigest : ""}\0${config.build?.minifyCss !== false}\0${raw}`);
    let parsed = renderCache[hash];
    if (!parsed || (parsed.docIndexDigest && parsed.docIndexDigest !== docIndexDigest)) {
      let usesDocumentIndex = false;
      const markdownSource = await siteComponents.run("beforeRender", body, { kind, file, data });
      const source = typeof markdownSource === "string" ? markdownSource : body;
      const renderOptions = {
        themeBlocks: theme.markdownBlocks,
        renderView: context => siteComponents.renderView(context, {
          ...siteDataFiles.default, ...siteDataFiles.languages[cacheLanguage.toLowerCase()]
        }),
        renderBlock: (name, context) => theme.renderMarkdownBlock(name, { ...context, language: data.lang || config.site.language || "en" }),
        blockRenderers: siteComponents.blocks,
        resolveBlockItems: (name, attrs) => {
          if (/^(?:all$|(?:pages|posts)(?::|$))/.test(String(attrs.from || ""))) usesDocumentIndex = true;
          return resolveBlockItems(name, attrs, source, data.lang || config.site.language);
        },
        resolveTaxonomy: (taxKind, lang) => {
          usesDocumentIndex = true;
          const bucket = taxonomyByLang.get(String(lang || config.site.language || "en").toLowerCase());
          if (!bucket) return [];
          return taxKind === "tags" ? bucket.tags : bucket.categories;
        },
        source,
        file,
        language: data.lang || config.site.language || "en",
        data: siteDataFiles,
        mediaConfig: mediaPlugin,
        docViewerConfig: docViewerPlugin,
        imageViewerConfig: imageViewerPlugin,
        sponsorConfig: sponsorPlugin,
        codeConfig: codePlugin,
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
    const language = validateLanguage(parsed.data.lang || config.site.language || "en", file + " lang");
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
    const langTax = taxonomyByLang.get(language.toLowerCase());
    const tagsHtml = displayTags.map((t) => {
      const badge = `<span class="ep-badge ep-badge--neutral">${escapeHtml(t)}</span>`;
      const tagEntry = tagsConfig.enabled ? langTax?.tagByRaw.get(String(t).trim().toLowerCase()) : null;
      return tagEntry ? `<a class="ep-tag-link" href="${escapeHtml(tagEntry.url)}">${badge}</a>` : badge;
    }).join("");
    return {
      kind,
      slug,
      url,
      title: parsed.data.title || slug,
      date,
      dateLabel: formatDate(date, language),
      category: parsed.data.category || "General",
      rawCategory: parsed.data.category || "",
      status: parsed.data.status || "Published",
      tags,
      tagsHtml,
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
  const resourcesFor = createResources({ config, theme, builtIns, directory: assetsOutDir, compactScript, assetMap });
  const homepageLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en";
  const homePages = pages.filter((page) => page.homepage);
  const homePage = homePages.find((page) => page.lang === homepageLanguage) || homePages[0];
  if (new Set(homePages.map(page => page.lang.toLowerCase())).size !== homePages.length) throw new Error("Multiple homepages in one language");
  const localizedHomePages = homePages.filter((page) => page !== homePage);
  const archiveSources = pages.filter((page) => page.archive);
  if (new Set(archiveSources.map(page => page.lang.toLowerCase())).size !== archiveSources.length) throw new Error("Multiple archives in one language");
  const regularPages = pages.filter((page) => !page.homepage && !page.archive);

  // 5. 构建页面公共上下文
  const blogExports = config.build.blogExports;
  const exportPrefix = blogExports?.enabled ? (blogExports.pathPrefix || "/blog/") : "";
  const formatMusicDuration = (seconds) => {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  };
  const firstMusicTrack = musicOptions?.enabled && musicOptions.launcher === "header" && musicOptions.collapsed !== false && musicOptions.interactive !== false
    ? Object.values(musicOptions.tracks || {})[0] || null
    : null;
  const musicLauncher = firstMusicTrack
    ? {
        title: String(firstMusicTrack.title || ""),
        duration: String(firstMusicTrack.durationLabel || (firstMusicTrack.durationSeconds ? formatMusicDuration(firstMusicTrack.durationSeconds) : "")),
        label: `${firstMusicTrack.title || "Music"}${firstMusicTrack.durationLabel || firstMusicTrack.durationSeconds ? ` (${firstMusicTrack.durationLabel || formatMusicDuration(firstMusicTrack.durationSeconds)})` : ""}`
      }
    : null;
  const siteBase = {
    ...config.site,
    language: config.site.language || "en",
    defaultLanguage: config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en",
    direction: pageDirection(config.site.language, config.site.direction),
    brandMark: config.site.brandMark || String(config.site.title || "E").slice(0, 1),
    footerHtml: config.site.footerHtml || "",
    search: { enabled: siteSearchEnabled },
    musicLauncher,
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

  // Populate parsed posts into automatic taxonomy buckets & build automatic taxonomy pages
  for (const bucket of taxonomyByLang.values()) {
    const langPosts = uniquePostsByRoute(posts.filter((p) => p.lang.toLowerCase() === bucket.language.toLowerCase()));
    const localizedData = { ...siteDataFiles.default, ...(siteDataFiles.languages[bucket.language.toLowerCase()] || {}) };
    const pTitles = projectTitleMap(localizedData.projects);
    const enrichedPosts = langPosts.map((p) => ({
      ...p,
      categoryLabel: categoryLabelFor(p.category, pTitles, { ...config.homeFeed?.labels, ...categoriesConfig.labels }, bucket.language, config.homeFeed?.hiddenCategories)
    }));
    for (const cat of bucket.categories) {
      cat.posts = enrichedPosts.filter((p) => String(p.rawCategory || "").trim().toLowerCase() === cat.raw.toLowerCase()
        || slugifyTaxonomy(p.rawCategory || "", categoriesConfig.slugs).toLowerCase() === cat.slug.toLowerCase());
    }
    for (const tag of bucket.tags) {
      tag.posts = enrichedPosts.filter((p) => (p.tags || []).some((t) => slugifyTaxonomy(t, tagsConfig.slugs).toLowerCase() === tag.slug.toLowerCase()));
    }
  }
  const routeKeyOf = (route) => decodeURIComponent(normalizeRoute(route)).normalize("NFC").toLowerCase().replace(/\/+$/, "") || "/";
  const manualRouteKeys = new Set([
    "/",
    ...pages.map((p) => routeKeyOf(p.url)),
    ...posts.map((p) => routeKeyOf(p.url)),
    ...archivePages.map((p) => routeKeyOf(p.url))
  ]);
  const taxonomyPages = [];
  const categoryIndexDocs = [];
  const tagIndexDocs = [];
  for (const bucket of taxonomyByLang.values()) {
    const ui = uiFor(bucket.language);
    if (categoriesConfig.enabled && bucket.categories.length) {
      if (!manualRouteKeys.has(routeKeyOf(bucket.categoriesIndexUrl))) {
        const doc = {
          kind: "page",
          lang: bucket.language,
          url: bucket.categoriesIndexUrl,
          title: ui.categories,
          heading: ui.categories,
          description: "",
          translationKey: "__edgepress_categories__",
          canonical: canonicalUrl(bucket.categoriesIndexUrl, siteBaseUrl),
          taxonomyKind: "categories-index",
          taxonomyItems: bucket.categories
        };
        taxonomyPages.push(doc);
        categoryIndexDocs.push(doc);
      }
      for (const cat of bucket.categories) {
        if (manualRouteKeys.has(routeKeyOf(cat.url))) continue;
        taxonomyPages.push({
          kind: "page",
          lang: bucket.language,
          url: cat.url,
          title: cat.label,
          heading: cat.label,
          description: cat.description,
          canonical: canonicalUrl(cat.url, siteBaseUrl),
          taxonomyKind: "category",
          taxonomySlug: cat.slug,
          taxonomyPosts: cat.posts
        });
      }
    }
    if (tagsConfig.enabled && bucket.tags.length) {
      if (!manualRouteKeys.has(routeKeyOf(bucket.tagsIndexUrl))) {
        const doc = {
          kind: "page",
          lang: bucket.language,
          url: bucket.tagsIndexUrl,
          title: ui.tags,
          heading: ui.tags,
          description: "",
          translationKey: "__edgepress_tags__",
          canonical: canonicalUrl(bucket.tagsIndexUrl, siteBaseUrl),
          taxonomyKind: "tags-index",
          taxonomyItems: bucket.tags
        };
        taxonomyPages.push(doc);
        tagIndexDocs.push(doc);
      }
      for (const tag of bucket.tags) {
        if (manualRouteKeys.has(routeKeyOf(tag.url))) continue;
        taxonomyPages.push({
          kind: "page",
          lang: bucket.language,
          url: tag.url,
          title: tag.label,
          heading: tag.label,
          description: tag.description,
          canonical: canonicalUrl(tag.url, siteBaseUrl),
          taxonomyKind: "tag",
          taxonomySlug: tag.slug,
          taxonomyPosts: tag.posts
        });
      }
    }
  }
  if (categoryIndexDocs.length > 1) translationGroups.set("__edgepress_categories__", categoryIndexDocs);
  if (tagIndexDocs.length > 1) translationGroups.set("__edgepress_tags__", tagIndexDocs);

  function localizedHomeUrl(language) {
    if (language === defaultLanguage) return "/";
    const home = homePages.find((page) => page.lang === language);
    return home?.url || `/${language.toLowerCase()}/`;
  }

  const primaryDocs = new Map([...pages, ...posts, ...archivePages]
    .filter(doc => doc.lang === defaultLanguage).map(doc => [doc.url, doc]));
  function localizedLinks(links, language) {
    const entries = selectLocaleValue(links, language);
    return entries.map(entry => {
      const label = selectLocaleValue(entry.label, language, selectLocaleValue(entry.label, defaultLanguage, ""));
      if (!label) throw new Error("Missing link label for " + language + " " + entry.url);
      if (!entry.localized || language === defaultLanguage) return { label, url: entry.url };
      const internal = entry.url.startsWith("/");
      const dest = new URL(entry.url, "https://edgepress.invalid");
      const doc = internal && primaryDocs.get(dest.pathname);
      const translated = doc && languageDocuments(doc).find(item => item.lang === language);
      const path = translated?.url || localizedHomeUrl(language).replace(/\/$/, "") + dest.pathname;
      return { label, url: (internal ? "" : dest.origin) + path + dest.search + dest.hash };
    });
  }

  function languageSelectorLabel(language) {
    return languageSelectorPlugin.labelFor(language);
  }

  function displayLanguage(language) {
    return languageSelectorPlugin.displayName(language);
  }

  function buildLanguageSelectorHtml(language, docs) {
    return languageSelectorPlugin.render(language, archiveLanguages, docs, localizedHomeUrl);
  }

  const published = new Set();
  function reserveRoute(route) {
    const key = decodeURIComponent(route).normalize("NFC").toLowerCase().replace(/\/+$/, "") || "/";
    if (published.has(key)) throw new Error("Duplicate output route: " + route);
    published.add(key);
  }

  async function emitPage(relUrl, layoutName, pageData) {
    reserveRoute(normalizeRoute(relUrl));
    const clean = relUrl.replace(/^\/+|\/+$/g, "");
    const targetDir = clean ? resolve(outputDir, decodeURIComponent(clean)) : outputDir;
    if (targetDir !== outputDir && !targetDir.startsWith(outputDir + sep)) throw new Error("Unsafe output path: " + relUrl);
    await mkdir(targetDir, { recursive: true });

    const language = validateLanguage(pageData.lang || siteBase.language, relUrl + " lang");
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
    const localPostsWithCovers = withCovers(Array.isArray(pageData.taxonomyPosts) ? pageData.taxonomyPosts : localPosts, archiveCoverPool);
    const recentPosts = !homeFeedEnabled ? [] : withCovers(localPosts.slice(0, feedLimit), feedCoverPool);
    const langTaxBucket = taxonomyByLang.get(language.toLowerCase());
    const archiveUrlForLang = archivePages.find((a) => a.lang.toLowerCase() === language.toLowerCase())?.url || `${langPrefixFor(language)}/archives/`;
    const buildTaxonomyNavHtml = () => {
      if (!langTaxBucket || (!pageData.isArchive && !pageData.taxonomyKind)) return "";
      const hasCats = categoriesConfig.enabled && langTaxBucket.categories.length > 0;
      const hasTags = tagsConfig.enabled && langTaxBucket.tags.length > 0;
      if (!hasCats && !hasTags) return "";
      const ui = uiFor(language);
      // Tier 1: Fixed top-level scope bar (All posts / Categories / Tags) — never stretched by child terms
      const primaryItems = [
        `<a href="${escapeHtml(archiveUrlForLang)}"${pageData.isArchive ? ' aria-current="page"' : ""}>${escapeHtml(ui.allPosts)}</a>`
      ];
      if (hasCats) {
        const catState = pageData.taxonomyKind === "categories-index"
          ? ' aria-current="page"'
          : pageData.taxonomyKind === "category" ? ' data-ep-ancestor="true"' : "";
        primaryItems.push(`<a href="${escapeHtml(langTaxBucket.categoriesIndexUrl)}"${catState}>${escapeHtml(ui.categories)}<span class="ep-taxonomy-count">${langTaxBucket.categories.length}</span></a>`);
      }
      if (hasTags) {
        const tagState = pageData.taxonomyKind === "tags-index"
          ? ' aria-current="page"'
          : pageData.taxonomyKind === "tag" ? ' data-ep-ancestor="true"' : "";
        primaryItems.push(`<a href="${escapeHtml(langTaxBucket.tagsIndexUrl)}"${tagState}>${escapeHtml(ui.tags)}<span class="ep-taxonomy-count">${langTaxBucket.tags.length}</span></a>`);
      }
      let out = `<div class="ep-taxonomy-nav"><nav class="ep-taxonomy-bar" aria-label="${escapeHtml(ui.archive)}">${primaryItems.join("")}</nav>`;
      // Tier 2: Subordinate indented sibling strip shown strictly on child category / child tag pages
      if (pageData.taxonomyKind === "category" && hasCats) {
        const siblings = langTaxBucket.categories.map((cat) =>
          `<a href="${escapeHtml(cat.url)}"${cat.slug === pageData.taxonomySlug ? ' aria-current="page"' : ""}>${escapeHtml(cat.label)}<span class="ep-taxonomy-count">${cat.posts.length}</span></a>`
        ).join("");
        out += `<nav class="ep-taxonomy-subbar" aria-label="${escapeHtml(ui.categories)}">${siblings}</nav>`;
      } else if (pageData.taxonomyKind === "tag" && hasTags) {
        const maxSiblings = 12;
        const selected = langTaxBucket.tags.slice(0, maxSiblings);
        const current = langTaxBucket.tags.find((t) => t.slug === pageData.taxonomySlug);
        if (current && !selected.some((t) => t.slug === current.slug)) {
          selected.pop();
          selected.unshift(current);
        }
        const siblings = selected.map((tag) =>
          `<a href="${escapeHtml(tag.url)}"${tag.slug === pageData.taxonomySlug ? ' aria-current="page"' : ""}>${escapeHtml(tag.label)}<span class="ep-taxonomy-count">${tag.posts.length}</span></a>`
        ).join("");
        const more = langTaxBucket.tags.length > selected.length
          ? `<a class="ep-taxonomy-more" href="${escapeHtml(langTaxBucket.tagsIndexUrl)}">+${langTaxBucket.tags.length - selected.length}</a>`
          : "";
        out += `<nav class="ep-taxonomy-subbar" aria-label="${escapeHtml(ui.tags)}">${siblings}${more}</nav>`;
      }
      return out + "</div>";
    };
    const taxonomyParentHtml = (() => {
      if (!langTaxBucket) return "";
      const ui = uiFor(language);
      if (pageData.taxonomyKind === "category") {
        return `<nav class="ep-taxonomy-crumb" aria-label="${escapeHtml(ui.categories)}"><a href="${escapeHtml(langTaxBucket.categoriesIndexUrl)}">${escapeHtml(ui.categories)}</a></nav>`;
      }
      if (pageData.taxonomyKind === "tag") {
        return `<nav class="ep-taxonomy-crumb" aria-label="${escapeHtml(ui.tags)}"><a href="${escapeHtml(langTaxBucket.tagsIndexUrl)}">${escapeHtml(ui.tags)}</a></nav>`;
      }
      return "";
    })();
    const buildTaxonomyIndexHtml = () => {
      if (!Array.isArray(pageData.taxonomyItems) || !pageData.taxonomyItems.length) return "";
      if (pageData.taxonomyItems.length > 16) {
        const chips = pageData.taxonomyItems.map((item) =>
          `<a class="ep-taxonomy-chip" href="${escapeHtml(item.url)}" data-count="${item.posts.length}">${escapeHtml(item.label)}</a>`
        ).join("");
        return `<section class="ep-taxonomy-index ep-taxonomy-index--compact" aria-label="${escapeHtml(pageData.heading || "")}">${chips}</section>`;
      }
      const entries = pageData.taxonomyItems.map((item) => {
        const latest = item.posts?.[0]?.title ? `<span class="ep-taxonomy-entry-sample">${escapeHtml(item.posts[0].title)}</span>` : "";
        return `<a class="ep-taxonomy-entry" href="${escapeHtml(item.url)}"><span class="ep-taxonomy-entry-head"><span class="ep-taxonomy-entry-title">${escapeHtml(item.label)}</span><span class="ep-taxonomy-entry-count">${item.posts.length}</span></span>${latest}</a>`;
      }).join("");
      return `<section class="ep-taxonomy-index" aria-label="${escapeHtml(pageData.heading || "")}">${entries}</section>`;
    };
    const taxonomyNavHtml = buildTaxonomyNavHtml();
    const taxonomyIndexHtml = buildTaxonomyIndexHtml();
    const recentPostGroups = pageData.homepage && homeFeedEnabled && !feedGalleryMode
      ? buildRecentPostGroups(localPosts, config.homeFeed, language, localizedSiteData.projects)
      : [];
    const languageHasRss = language === defaultLanguage || (/^[A-Za-z0-9-]{1,64}$/.test(language) && outputLanguages.includes(language));
    const hasRss = Boolean(rssLinkEnabled && siteBaseUrl && languageHasRss);
    const hasSitemap = Boolean(sitemapLinkEnabled && siteBaseUrl);
    const rssHref = language !== defaultLanguage ? "/rss/" + language + ".xml" :
      exportPrefix ? blogExports.rssPath || exportPrefix + "rss.xml" : "/rss.xml";
    const dataSaverLabels = { ...dataSaverPlugin.pageConfig(language, config.site.url || config.site.title), ...(selectLocaleValue(dataSaverSource?.labels, language, {}) || {}) };
    const footerLinks = buildFooterLinkItems(localizedLinks(config.site.footerLinks, language));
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
    const context = pageData.homepage || layoutName === "home" ? "home" : (pageData.isArchive || pageData.taxonomyKind) ? "archive" : pageData.isPost ? "post" : "page";
    const designOverride = config.theme?.contexts?.[context];
    const customDesign = designOverride || pageData.design;
    const documentLayout = context === "post" || context === "page";
    const pageDesign = customDesign
      ? theme.resolveDesign(designOverride, pageData.design)
      : documentLayout ? { ...theme.design, layout: "long-read" } : theme.design;
    const templateSlots = { ...(pageData.templateSlots || {}) };
    if (sponsorPlugin.autoPost && pageData.isPost) {
      const sponsorHtml = sponsorPlugin.renderForPost(language);
      if (sponsorHtml) templateSlots.afterContent = `${templateSlots.afterContent || ""}${sponsorHtml}`;
    }
    if (postNavigationEnabled && pageData.isPost) {
      const nav = postNavigationPlugin.render(pageData, localPosts, language, defaultLanguage);
      if (nav) templateSlots.afterContent = `${templateSlots.afterContent || ""}${nav}`;
    }
    let html = await theme.render(layoutName, {
      site: {
        ...siteBase,
        language,
        defaultLanguage,
        homeUrl: localizedHomeUrl(language),
        languageName: displayLanguage(language),
        languageShort: languageSelectorPlugin.shortLabel(language),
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
        navHtml: buildNavHtml(localizedLinks(config.navigation, language), relUrl),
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
        categoryLabel: categoryLabelFor(pageData.category, projectTitles, { ...config.homeFeed?.labels, ...categoriesConfig.labels }, language),
        html: pageHtml,
        tocHtml,
        taxonomyNavHtml,
        taxonomyParentHtml,
        taxonomyIndexHtml,
        ...seo,
        canonical,
        hreflangHtml
      },
      templateSlots,
      posts: (pageData.isArchive || pageData.taxonomyKind) && localPostsWithCovers.length > 18
        ? localPostsWithCovers.map((post, idx) => idx >= 12 ? { ...post, summary: "" } : post)
        : localPostsWithCovers,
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
      ["context", context], ["design", pageDesign.preset], ["design-composition", pageDesign.composition], ["design-surface", pageDesign.surface],
      ["design-motion", pageDesign.motion], ["design-navigation", pageDesign.navigation], ["design-density", pageDesign.density], ["design-layout", pageDesign.layout],
      ...(pageDesign.atmosphere && pageDesign.atmosphere !== "none" ? [["design-atmosphere", pageDesign.atmosphere]] : [])
    ].map(([key, value]) => ` data-ep-${key}="${escapeHtml(value)}"`).join("");
    html = html.replace(/<html\b/i, `<html${designAttributes}`);
    const pageLayoutClass = `ep-page-layout--${pageDesign.layout}`;
    html = html.replace(/(<div\b(?=[^>]*\bclass="[^"]*\bep-article-layout\b)[^>]*\bclass=")([^"]*)(")/i, (_match, before, classes, after) => `${before}${classes} ${pageLayoutClass}${after}`);
    html = html.replace(/(<main\b[^>]*\bclass=")([^"]*)(")/i, (_match, before, classes, after) => `${before}${classes} ep-page-layout--${pageDesign.layout}${after}`);
    if (customDesign) {
      html = html.replace(/<\/head\s*>/i, () => `<style id="ep-page-design">${theme.designStyle(pageDesign)}</style>\n</head>`);
    }
    if (accessibilityPlugin.skipLink) html = ensureSkipLink(html, language);
    html = prioritizeMainContentImage(html, nonLcpImagePaths);
    if (pageData.homepage) {
      if (![...html.matchAll(/<h1\b/gi)].length) {
        const heading = escapeHtml(pageData.heading || config.site?.title || "Home");
        const homeArticle = html.match(/<article\b(?=[^>]*\bclass="[^"]*\bep-home-content\b[^"]*")[^>]*>/i)?.[0];
        html = homeArticle
          ? html.replace(homeArticle, () => `${homeArticle}<h1 class="ep-home-title">${heading}</h1>`)
          : html.replace(/<main\b[^>]*>/i, (main) => `${main}<h1 class="ep-home-title">${heading}</h1>`);
      }
    }
    for (const injection of siteComponents.injections) {
      if (Array.isArray(injection.options.routes) && !injection.options.routes.includes(relUrl)) continue;
      if (typeof injection.options.when === "function" && !(await injection.options.when({ page: pageData, route: relUrl, site: siteBase }))) continue;
      const fragment = await injection.fn({ page: pageData, route: relUrl, site: siteBase, data: siteDataFiles.default });
      if (typeof fragment !== "string") continue;
      const close = injection.slot === "head_end" ? /<\/head\s*>/i : /<\/body\s*>/i;
      html = html.replace(close, () => `${fragment}\n${injection.slot === "head_end" ? "</head>" : "</body>"}`);
    }
    html = annotateMediaDurations(html, mediaMetadata, relUrl);
    if (dataSaverEnabled) html = deferPageMedia(html, dataSaverLabels.dataSaverManualLoad);
    const componentHeadTags = [];
    const componentRuntimeTags = [];
    const emittedComponentTags = new Set();
    if (!/ep-layout--(?:masthead|workbench|lead-rail|directory)\b/.test(html)) {
      html = html.replace(`<link rel="stylesheet" href="/assets/${layoutsName}">`, "");
    }
    const features = inspectPage(html);
    if (musicRuntime) features.media = true;
    const mountedComponents = features.components;
    const runtimeUrls = await resourcesFor(features, { toc: Boolean(tocHtml) });
    const horizon = runtimeUrls.landscape;
    for (const asset of componentAssets) {
      if (asset.view && !features.views.has(asset.view)) continue;
      if (asset.component && !mountedComponents.has(asset.component)) continue;
      if (Array.isArray(asset.routes) && !asset.routes.includes(relUrl)) continue;
      const tag = asset.type === "css" ? `<link rel="stylesheet" href="${asset.url}">` : `<script type="module" src="${asset.url}"></script>`;
      if (emittedComponentTags.has(tag)) continue;
      emittedComponentTags.add(tag);
      if (asset.type === "css") componentHeadTags.push(tag);
      else componentRuntimeTags.push(tag);
    }
    componentHeadTags.push(`<meta name="generator" content="EdgePress ${escapeHtml(engineVersion)}">`);
    if (runtimeUrls.icons) componentHeadTags.push(`<link rel="stylesheet" href="${escapeHtml(runtimeUrls.icons)}">`);
    if (runtimeUrls.spatial) {
      const spatialPageConfig = spatialPlugin.pageConfig(language, theme.spatial);
      spatialPageConfig.version=engineVersion;
      if(runtimeUrls.gpu) spatialPageConfig.gpu=runtimeUrls.gpu;
      const mode=features.objects.some(tag=>!tag.includes('data-ep-renderer="layers"'))?"3d":"2.5d";
      html = html.replace(/<html\b/i, `<html data-ep-spatial="true" data-ep-depth-mode="${mode}" data-ep-nav-3d="${spatialPageConfig.nav3d ? "true" : "false"}" data-ep-footer-3d="${spatialPageConfig.footer3d ? "true" : "false"}" data-ep-scroll-3d="${spatialPageConfig.scroll3d ? "true" : "false"}"`);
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
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.spatialCss}">`);
      for (const url of [...(runtimeUrls.scenes||[]),runtimeUrls.glb, runtimeUrls.mascot, runtimeUrls.spatial]) {
        if (url) componentRuntimeTags.push(`<script defer src="${url}"></script>`);
      }
    }
    const hasInlineMediaPlayer = /\sdata-ep-player-mode=["'](?:custom|minimal)["']/.test(html);
    if (runtimeUrls.mediaCss) {
      componentHeadTags.push(hasInlineMediaPlayer
        ? `<link rel="stylesheet" href="${runtimeUrls.mediaCss}">`
        : `<link rel="stylesheet" href="${runtimeUrls.mediaCss}" data-ep-deferred-style>`);
    }
    if (runtimeUrls.docViewerCss) componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.docViewerCss}" data-ep-deferred-style>`);
    if (runtimeUrls.imageViewerCss) {
      const ivData = Buffer.from(JSON.stringify(imageViewerPlugin.pageConfig(language)), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-image-viewer-config" content="${ivData}">`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.imageViewerCss}" data-ep-deferred-style>`);
    }
    if (runtimeUrls.sponsorCss) componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.sponsorCss}">`);
    if (runtimeUrls.postNavigationCss) componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.postNavigationCss}">`);
    if (accessibilityPlugin.enabled && runtimeUrls.accessibility) {
      const a11yData = Buffer.from(JSON.stringify(accessibilityPlugin.pageConfig(language)), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-accessibility-config" content="${a11yData}">`);
    }
    for (const url of [runtimeUrls.primitives, runtimeUrls.motion, runtimeUrls.experience, runtimeUrls.media, runtimeUrls.docViewer, runtimeUrls.imageViewer, runtimeUrls.sponsor, runtimeUrls.accessibility, musicRuntime]) {
      if (url) componentRuntimeTags.push(`<script defer fetchpriority="low" src="${url}"></script>`);
    }
    if (siteSearchEnabled) {
      const searchPageConfig = searchPlugin.pageConfig(language, defaultLanguage);
      if (exportPrefix && language === defaultLanguage && relUrl.startsWith(exportPrefix)) {
        searchPageConfig.indexUrl = blogExports.searchIndexPath || exportPrefix + "search-index.json";
      }
      const searchData = Buffer.from(JSON.stringify(searchPageConfig), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-search-config" content="${searchData}">`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.searchCss}" data-ep-deferred-style>`);
      componentRuntimeTags.push(`<script defer fetchpriority="low" src="${runtimeUrls.search}"></script>`);
    }
    if (consentEnabled) {
      const consentPageConfig = consentPlugin.pageConfig(language);
      if (languageSelectorPlugin.enabled && archiveLanguages.length > 1) {
        consentPageConfig.displayLanguage = displayLanguage(language);
      }
      const consentData = Buffer.from(JSON.stringify(consentPageConfig), "utf8").toString("base64");
      componentHeadTags.push(`<meta name="ep-consent-config" content="${consentData}">`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.consentCss}" data-ep-deferred-style>`);
      componentRuntimeTags.push(`<script defer fetchpriority="low" src="${runtimeUrls.consent}"></script>`);
    }
    if (runtimeUrls.code) {
      if (codePlugin.previewLines || codePlugin.wrap === false || codePlugin.collapse === false || codePlugin.lineCount === false) {
        const codeData = Buffer.from(JSON.stringify(codePlugin.pageConfig()), "utf8").toString("base64");
        componentHeadTags.push(`<meta name="ep-code-config" content="${codeData}">`);
      }
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.codeCss}">`);
      componentRuntimeTags.push(`<script defer fetchpriority="low" src="${runtimeUrls.code}"></script>`);
    }
    if (tocHtml) {
      if (runtimeUrls.tocCss) componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.tocCss}">`);
      if (!html.includes("data-ep-toc")) html = html.replace(/<main\b[^>]*>/i, tag => tag + tocHtml);
      if (runtimeUrls.toc) componentRuntimeTags.push(`<script defer src="${runtimeUrls.toc}"></script>`);
    }
    if (dataSaverEnabled) {
      const { loadingFallbackTitle, loadingFallbackMessage, tryDataSaver, loadFullVersion } = dataSaverLabels;
      const choice = `<dialog class="ep-data-saver-fallback" data-ep-loading-choice aria-label="${escapeHtml(loadingFallbackTitle)}" aria-describedby="ep-loading-description"><div><h2 id="ep-loading-title">${escapeHtml(loadingFallbackTitle)}</h2><p id="ep-loading-description">${escapeHtml(loadingFallbackMessage)}</p></div><div class="ep-loading-actions"><button type="button" data-ep-load-full autofocus>${escapeHtml(loadFullVersion)}</button><button type="button" data-ep-load-low>${escapeHtml(tryDataSaver)}</button></div></dialog>`;
      html = html.replace(/<body(?:\s[^>]*)?>/i, (body) => body + choice);
      componentHeadTags.push(`<meta name="ep-data-saver-config" content="${pageDataSaver.data}">`);
      componentHeadTags.push(`<link rel="stylesheet" href="${runtimeUrls.dataSaverCss}" data-ep-deferred-style>`);
      componentRuntimeTags.push(`<script defer fetchpriority="low" src="${runtimeUrls.dataSaverBootstrap}"></script>`);
      componentRuntimeTags.push(`<script defer fetchpriority="low" src="${runtimeUrls.dataSaver}"></script>`);
    }
    if (componentHeadTags.length) html = html.replace(/<\/head\s*>/i, () => `${componentHeadTags.join("\n")}\n</head>`);
    const runtimeTags = componentRuntimeTags.join("\n");
    if (runtimeTags) html = html.replace(/<\/body\s*>/i, () => `${runtimeTags}\n</body>`);
    html = html.replace(/\sdata-ep-icon="[a-z0-9-]+"/gi, "");
    assertAccessibleHtml(html, relUrl || "/");
    await finalizeHtml(html, join(targetDir, "index.html"), relUrl || "/");
  }

  // 6. 并发渲染全部 HTML 页面（首页 / 归档 / 每篇文章 / 每个独立页）
  const generatedPages = await siteComponents.runGenerators({ config, cwd, site: siteBase, data: siteBase.data, dataByLanguage: siteDataFiles.languages, posts, pages, writeArtifact: async (path, content) => {
    if (typeof path !== "string" || path.startsWith("/") || /[:\\\u0000-\u001f]/.test(path) || path.split(/[\\/]/).some((part) => !part || part === "." || part === "..") || typeof content !== "string" && !Buffer.isBuffer(content)) throw new Error(`Generator returned an unsafe artifact path: ${path}`);
    const target = resolve(outputDir, path);
    if (!target.startsWith(`${resolve(outputDir)}${sep}`)) throw new Error(`Generator artifact must stay inside the output directory: ${path}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
    if (/\.html?$/i.test(path)) auxiliaryHtml.add(relative(outputDir, target));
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
    ...taxonomyPages.map((taxPage) => () => emitPage(taxPage.url, "archive", {
      ...taxPage,
      html: "",
      toc: [],
      hasToc: false
    })),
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
    const errorFooterLinks = buildFooterLinkItems(localizedLinks(config.site.footerLinks, defaultErrorLanguage));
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
        navHtml: buildNavHtml(localizedLinks(config.navigation, defaultErrorLanguage), "/"),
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
    await finalizeHtml(html, join(outputDir, spec.filename));
  }

  await mapPool([...auxiliaryHtml], concurrency, async path => {
    const file = join(outputDir, path);
    await finalizeHtml(await readFile(file, "utf8"), file);
  });

  // 7. 生成离线搜索索引 search-index.json、RSS 与 Sitemap
  const absoluteSiteUrl = (path) => siteBaseUrl ? new URL(path, siteBaseUrl).href : "";
  const languages = [...new Set([...posts, ...pages].map((doc) => doc.lang))];
  const indexFor = docs => docs.map(doc => {
    const headings = new Set([...doc.html.matchAll(/<h[2-6]\b[^>]*\sid="([^"]+)"/gi)].map(match => match[1]));
    const sections = doc.toc.filter(item => item.text && item.text !== doc.title && headings.has(escapeHtml(item.id)))
      .map(({ id, text }) => ({ id, text }));
    return {
      title: doc.title, url: doc.url, date: doc.date || undefined,
      category: doc.category === "General" ? undefined : doc.category, tags: doc.tags, summary: doc.summary,
      ...(sections.length ? { sections } : {})
    };
  });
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
  }
  if (sitemapEnabled && siteBaseUrl) {
    const sitemapDocuments = [
      ...(homePages.length ? homePages.map((doc) => doc === homePage ? { ...doc, url: "/", canonical: canonicalUrl("/", siteBaseUrl, doc.explicitCanonical) } : doc) : [{ url: "/", canonical: canonicalUrl("/", siteBaseUrl) }]),
      ...archivePages,
      ...taxonomyPages,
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

  await theme.runHook("afterBuild", { config, cwd, outputDir, posts, pages, startedAt: t0 });
  await siteComponents.run("afterBuild", { config, cwd, outputDir, posts, pages, generatedPages }, { config, cwd, outputDir, theme });

  const temporaryCache = join(cacheDir, basename(dirname(outputDir)) + ".tmp");
  await writeFile(temporaryCache, JSON.stringify(nextCache), "utf8");
  await rename(temporaryCache, cacheFile);
  return {
    postsCount: posts.length,
    pagesCount: pages.length,
    theme: theme.name,
    themeChain: theme.chain,
    outputDir
  };
}
