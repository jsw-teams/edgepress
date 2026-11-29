/**
 * EdgePress v2 增量构建引擎（零依赖，构建耗时 < 80ms）
 * - 自动扫描 content/posts/*.md 与 content/pages/*.md
 * - SHA-256 增量哈希缓存：未修改文章跳过 Markdown 解析
 * - 输出：静态 HTML、指纹化/压缩 CSS & JS、search-index.json、rss.xml、sitemap.xml
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile, rm, stat } from "node:fs/promises";
import { resolve, join, basename, extname, dirname, sep } from "node:path";
import { mapPool, parseFrontmatter, renderMarkdown, renderContentAst, createContentAst, ELEMENTS_MARKER, minifyCss, escapeHtml } from "./content.js";
import { renderElementTree } from "./blocks.js";
import { loadTheme } from "./theme-engine.js";

function sha256(str) {
  return createHash("sha256").update(str).digest("hex").slice(0, 12);
}

// Bump when Markdown, AST, or excerpt rendering semantics change.
const CONTENT_RENDER_CACHE_VERSION = 2;

async function listMarkdownFiles(dir) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.endsWith(".md"))
      .map((e) => join(dir, e.name));
  } catch {
    return [];
  }
}

async function listJsonFiles(dir) {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => join(dir, entry.name));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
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
  for (const entry of entries) {
    const from = join(source, entry.name);
    const to = join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to);
    else if (entry.isFile()) await writeFile(to, await readFile(from));
  }
}

function normalizeDocumentUrl(value, kind, slug) {
  if (value === undefined || value === null || value === "") {
    return kind === "post" ? `/posts/${slug}/` : `/pages/${slug}/`;
  }
  const raw = String(value).trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || /[?#\\\\]/.test(raw) || raw.split("/").includes("..")) {
    throw new Error(`Invalid document URL: ${raw}`);
  }
  const path = `/${raw.split("/").filter(Boolean).join("/")}`;
  return path === "/" ? path : `${path}/`;
}

function estimateReadMinutes(text) {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/\S+/g) || []).length;
  return Math.max(1, Math.ceil((cjk + words) / 350));
}

function buildNavHtml(navItems, currentPath) {
  return (navItems || [])
    .map((item) => {
      const isCurrent = item.url === currentPath || (item.url !== "/" && currentPath.startsWith(item.url));
      const aria = isCurrent ? ' aria-current="page"' : "";
      const isExt = /^https?:\/\//i.test(item.url);
      const ext = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
      return `<a class="ep-nav-link" href="${escapeHtml(item.url)}"${aria}${ext}>${escapeHtml(item.label)}</a>`;
    })
    .join("");
}

const UI_STRINGS = {
  en: { latest:"Recent writing", readMinutes:"min read", contents:"On this page", archive:"Archive", archiveCountPrefix:"Browse", archiveCountSuffix:"published posts", search:"Search", openSearch:"Open site search", searchLabel:"Search this site", searchPlaceholder:"Title, tag, or keyword", close:"Close", navigation:"Primary navigation", resources:"Site resources", rss:"RSS feed", sitemap:"Sitemap", privacy:"Privacy choices", dataSaverOff:"Data saver: off", dataSaverOn:"Data saver: on · load media" },
  "zh-CN": { latest:"近期文章", readMinutes:"分钟阅读", contents:"本页目录", archive:"文章归档", archiveCountPrefix:"共收录", archiveCountSuffix:"篇文章", search:"搜索", openSearch:"打开站内搜索", searchLabel:"搜索本站内容", searchPlaceholder:"输入标题、标签或关键词", close:"关闭", navigation:"主导航", resources:"站点资源", rss:"RSS 订阅", sitemap:"站点地图", privacy:"隐私选项", dataSaverOff:"省流：关闭", dataSaverOn:"省流：开启 · 加载媒体" },
  "zh-TW": { latest:"近期文章", readMinutes:"分鐘閱讀", contents:"本頁目錄", archive:"文章歸檔", archiveCountPrefix:"共收錄", archiveCountSuffix:"篇文章", search:"搜尋", openSearch:"開啟站內搜尋", searchLabel:"搜尋本站內容", searchPlaceholder:"輸入標題、標籤或關鍵字", close:"關閉", navigation:"主導覽", resources:"網站資源", rss:"RSS 訂閱", sitemap:"網站地圖", privacy:"隱私選項", dataSaverOff:"省流：關閉", dataSaverOn:"省流：開啟・載入媒體" },
  ja: { latest:"最近の記事", readMinutes:"分で読めます", contents:"目次", archive:"記事一覧", archiveCountPrefix:"公開記事", archiveCountSuffix:"件", search:"検索", openSearch:"サイト内検索を開く", searchLabel:"サイト内を検索", searchPlaceholder:"タイトル、タグ、キーワード", close:"閉じる", navigation:"メインナビゲーション", resources:"サイト情報", rss:"RSS", sitemap:"サイトマップ", privacy:"プライバシー設定", dataSaverOff:"省データ：オフ", dataSaverOn:"省データ：オン・媒体を読込む" }
};

function selectLocaleValue(value, locale, fallback = []) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return fallback;
  const tag = String(locale || "en");
  return value[tag] || value[tag.toLowerCase()] || value[tag.split("-")[0]] || value.default || fallback;
}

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

function pageDirection(language, configured) {
  if (configured === "rtl" || configured === "ltr") return configured;
  return /^(?:ar|fa|he|ur|ps|ku|sd)(?:-|$)/i.test(String(language || "")) ? "rtl" : "ltr";
}

function deferPageMedia(html) {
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
  return html.replace(/<(?:img|source|video|audio|iframe)\b[^>]*>/gi, (tag) => {
    const name = tag.match(/^<\s*([a-z]+)/i)?.[1]?.toLowerCase();
    const attrs = name === "img" || name === "source" ? ["src", "srcset"] : name === "video" ? ["src", "poster"] : ["src"];
    const saved = attrs.map((attr) => [attr, getAttr(tag, attr)]).filter(([, value]) => eligible(value));
    if (!saved.length || /\sdata-ep-media-(?:src|srcset|poster)=/i.test(tag) || /\sdata-ep-essential(?:\s|=|\/?>)/i.test(tag) || /\sfetchpriority\s*=\s*["']high["']/i.test(tag)) return tag;
    let output = tag;
    for (const [attr] of saved) output = removeAttr(output, attr);
    if ((name === "video" || name === "audio") && getAttr(output, "preload") === null) output = output.replace(/(\s*\/?>)$/, ' preload="none"$1');
    const mediaAttrs = saved.map(([attr, value]) => ' data-ep-media-' + attr + '="' + escapeHtml(value) + '"').join("");
    output = output.replace(/(\s*\/?>)$/, mediaAttrs + "$1");
    return output + "<noscript>" + tag + "</noscript>";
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

export async function buildSite(config, cwd = process.cwd(), options = {}) {
  const t0 = performance.now();
  const contentDir = resolve(cwd, config.build?.contentDir || "content");
  const themesDir = resolve(cwd, config.build?.themesDir || "themes");
  const outputDir = resolve(cwd, config.build?.outputDir || "dist");
  const cacheDir = resolve(cwd, config.build?.cacheDir || ".edgepress");
  const consentSource = config.privacy?.consent || config.plugins?.consent || null;
  const consentEnabled = consentSource?.enabled === true;
  const consentPayload = consentEnabled
    ? { siteId: config.site.url || config.site.title, version: Number(consentSource.version) || 1, expiryDays: Number(consentSource.expiryDays) || 180, showBanner: consentSource.showBanner !== false, banner: consentSource.banner || "", message: consentSource.message || "", services: Array.isArray(consentSource.services) ? consentSource.services : [] }
    : null;
  const consentData = consentPayload ? Buffer.from(JSON.stringify(consentPayload), "utf8").toString("base64") : "";
  const dataSaverSource = config.privacy?.dataSaver || null;
  const dataSaverEnabled = dataSaverSource?.enabled === true;
  const siteSearchEnabled = config.site?.search?.enabled !== false;
  const dataSaverMode = ["auto", "low", "normal"].includes(dataSaverSource?.mode) ? dataSaverSource.mode : "auto";
  const dataSaverPayload = dataSaverEnabled ? {
    siteId: config.site.url || config.site.title,
    mode: dataSaverMode,
    labels: dataSaverSource.labels && typeof dataSaverSource.labels === "object" ? dataSaverSource.labels : {}
  } : null;
  const dataSaverData = dataSaverPayload ? Buffer.from(JSON.stringify(dataSaverPayload), "utf8").toString("base64") : "";
  const concurrency = config.build?.concurrency || 8;

  await mkdir(outputDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  if (config.build?.staticDir) await copyDirectory(resolve(cwd, config.build.staticDir), outputDir);
  if (config.build?.assetsDir) await copyDirectory(resolve(cwd, config.build.assetsDir), outputDir);

  // 1. 加载增量解析缓存
  const cacheFile = join(cacheDir, "render-cache.json");
  let renderCache = {};
  if (config.build?.incremental !== false) {
    try {
      renderCache = JSON.parse(await readFile(cacheFile, "utf8"));
    } catch {
      renderCache = {};
    }
  }
  const nextCache = {};

  // 2. 加载主题（含 extends 继承链、Token 覆盖与 Hooks）
  const theme = await loadTheme(themesDir, config.theme?.name || "default", config.theme?.tokens);

  // 3. 处理并写入主题静态资源（CSS 自动压缩）
  const assetMap = await theme.collectThemeAssets();
  const assetsOutDir = join(outputDir, "assets");
  await mkdir(assetsOutDir, { recursive: true });

  const themeAssetManifestFile = join(cacheDir, "theme-assets.json");
  try {
    const previous = JSON.parse(await readFile(themeAssetManifestFile, "utf8"));
    for (const name of Array.isArray(previous) ? previous : []) {
      if (typeof name === "string" && basename(name) === name) await rm(join(assetsOutDir, name), { force: true });
    }
  } catch {}

  const stylesheets = [];
  const scripts = [];
  const themeAssetNames = [];

  for (const [name, fullPath] of assetMap.entries()) {
    const ext = extname(name).toLowerCase();
    const raw = await readFile(fullPath);
    let outputName;
    if (ext === ".css") {
      const text = config.build?.minifyCss !== false ? minifyCss(raw.toString("utf8")) : raw.toString("utf8");
      outputName = `${basename(name, ext)}.${sha256(text)}${ext}`;
      await writeFile(join(assetsOutDir, outputName), text, "utf8");
      stylesheets.push(`/assets/${outputName}`);
    } else {
      outputName = `${basename(name, ext)}.${sha256(raw)}${ext}`;
      await writeFile(join(assetsOutDir, outputName), raw);
      if (ext === ".js") scripts.push(`/assets/${outputName}`);
    }
    themeAssetNames.push(outputName);
  }
  await writeFile(themeAssetManifestFile, JSON.stringify(themeAssetNames), "utf8");

  // 保持 tokens.css -> theme.css -> 其余样式的稳定加载顺序
  stylesheets.sort((a, b) => {
    const rank = (s) => (s.includes("tokens.css") ? 0 : s.includes("theme.css") ? 1 : 2);
    return rank(a) - rank(b);
  });

  const stylesheetTags = stylesheets.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n  ");
  const scriptTags = scripts.map((src) => `<script defer src="${src}"></script>`).join("\n  ");

  // 4. 并发解析所有文章与独立页面（支持增量哈希命中）
  const postFiles = await listMarkdownFiles(join(contentDir, "posts"));
  const pageFiles = await listMarkdownFiles(join(contentDir, "pages"));
  const components = Object.create(null);
  const componentFiles = await listJsonFiles(join(contentDir, "components"));
  for (const file of componentFiles) {
    const value = JSON.parse(await readFile(file, "utf8"));
    const name = basename(file, ".json");
    if (!value || !Array.isArray(value.elements)) throw new Error(`Invalid reusable component: ${file}`);
    components[name] = value;
  }
  const componentStamp = sha256(JSON.stringify(components));
  for (const [name, component] of Object.entries(components)) {
    try { renderElementTree({ elements: component.elements }, { components }); }
    catch (error) { throw new Error(`Invalid reusable component "${name}": ${error.message}`); }
  }
  const overrides = options.overrides || new Map();
  const getOverride = (file) => overrides instanceof Map
    ? overrides.get(resolve(file))
    : overrides[resolve(file)];

  const parseDoc = async (file, kind) => {
    const override = getOverride(file);
    const raw = override?.raw ?? await readFile(file, "utf8");
    const { data, body } = parseFrontmatter(raw);
    let blocks = null;
    let blocksRaw = "";
    if (data.blocks) {
      const blockRef = String(data.blocks);
      if (blockRef.includes("\\") || blockRef.startsWith("/") || blockRef.split("/").includes("..") || !blockRef.endsWith(".json")) {
        throw new Error(`Invalid element layout path in ${file}: ${blockRef}`);
      }
      const blockFile = resolve(dirname(file), blockRef);
      if (blockFile !== contentDir && !blockFile.startsWith(contentDir + sep)) {
        throw new Error(`Element layout must remain inside the content directory: ${file}`);
      }
      if (override && Object.hasOwn(override, "blocks")) {
        blocks = override.blocks;
        blocksRaw = JSON.stringify(blocks);
      } else {
        blocksRaw = await readFile(blockFile, "utf8");
        blocks = JSON.parse(blocksRaw);
      }
    }
    const hash = options.editorPreview === true
      ? sha256(`studio\0${raw}\0${blocksRaw}\0${componentStamp}`)
      : sha256(`${CONTENT_RENDER_CACHE_VERSION}\0${raw}\0${blocksRaw}\0${componentStamp}`);
    const slug = basename(file, ".md");
    let parsed = renderCache[hash];
    if (!parsed) {
      const contentAst = createContentAst(body, blocks);
      let markdownPart = 0;
      const rendered = renderContentAst(
        contentAst,
        (source) => {
          const editorPrefix = options.editorPreview === true ? `md-${markdownPart}-` : "";
          markdownPart++;
          return renderMarkdown(source, editorPrefix ? { editorPrefix } : {});
        },
        (layout) => renderElementTree(layout, { breakpoints: config.design?.breakpoints, components })
      );
      const plain = body.replaceAll(ELEMENTS_MARKER, " ").replace(/[#*`>\[\]()_-]/g, " ").replace(/\s+/g, " ").trim();
      parsed = {
        data,
        body,
        blocks,
        contentAst,
        html: rendered.html,
        usesInteractions: rendered.interactions,
        usesAnimations: rendered.animations,
        usesBindings: rendered.bindings,
        toc: rendered.toc,
        readMinutes: estimateReadMinutes(plain),
        excerpt: data.summary || data.description || plain.slice(0, 140)
      };
    }
    nextCache[hash] = parsed;
    const tags = Array.isArray(parsed.data.tags) ? parsed.data.tags : [];
    const url = normalizeDocumentUrl(parsed.data.url || parsed.data.permalink, kind, slug);
    const language = String(parsed.data.lang || config.site.language || "en");
    const date = parsed.data.date || "2026-01-01";
    let canonical = url;
    try {
      const base = config.site.url || "https://example.org";
      const candidate = new URL(parsed.data.canonical || url, base);
      if (["http:", "https:"].includes(candidate.protocol) && !candidate.username && !candidate.password && !candidate.search && !candidate.hash) {
        canonical = candidate.href;
      } else canonical = new URL(url, base).href;
    } catch {
      try { canonical = new URL(url, config.site.url || "https://example.org").href; } catch {}
    }
    return {
      kind,
      slug,
      url,
      title: parsed.data.title || slug,
      date,
      dateLabel: formatDate(date, language),
      category: parsed.data.category || "技术",
      status: parsed.data.status || "已发布",
      tags,
      tagsHtml: tags.map((t) => `<span class="ep-badge ep-badge--neutral">${escapeHtml(t)}</span>`).join(""),
      summary: parsed.excerpt,
      lang: language,
      canonical,
      translationKey: String(parsed.data.translationKey || parsed.data.translation || ""),
      homepage: Boolean(parsed.data.homepage),
      readMinutes: parsed.readMinutes,
      html: parsed.html,
      body: parsed.body,
      blocks: parsed.blocks,
      contentAst: parsed.contentAst,
      blocksFile: parsed.data.blocks || "",
      usesInteractions: Boolean(parsed.usesInteractions),
      usesAnimations: Boolean(parsed.usesAnimations),
      usesBindings: Boolean(parsed.usesBindings),
      toc: parsed.toc,
      draft: Boolean(parsed.data.draft),
      layout: parsed.data.layout || (kind === "post" ? "post" : "page")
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
  const usesInteractions = [...posts, ...pages].some((doc) => doc.usesInteractions);
  const usesAnimations = [...posts, ...pages].some((doc) => doc.usesAnimations);
  const usesBindings = [...posts, ...pages].some((doc) => doc.usesBindings);
  const runtimeOut = assetsOutDir;
  const runtimeManifestFile = join(cacheDir, "runtime-assets.json");
  try {
    const previous = JSON.parse(await readFile(runtimeManifestFile, "utf8"));
    for (const name of Array.isArray(previous) ? previous : []) {
      if (typeof name === "string" && basename(name) === name) await rm(join(runtimeOut, name), { force: true });
    }
  } catch {}
  const runtimeAssets = [];
  const writeRuntime = async (name, sourceUrl, contentType = "js") => {
    const content = await readFile(sourceUrl);
    const ext = contentType === "css" ? ".css" : ".js";
    const file = `ep-${name}.${sha256(content)}${ext}`;
    await writeFile(join(runtimeOut, file), content);
    runtimeAssets.push(file);
    return `/assets/${file}`;
  };
  if (usesInteractions || usesAnimations || usesBindings || consentEnabled || dataSaverEnabled) await mkdir(runtimeOut, { recursive: true });
  const runtimeUrls = {};
  if (usesInteractions) runtimeUrls.interactions = await writeRuntime("interactions", new URL("./runtime/interactions.js", import.meta.url));
  if (usesAnimations) runtimeUrls.animations = await writeRuntime("animations", new URL("./runtime/animations.js", import.meta.url));
  if (usesBindings) runtimeUrls.bindings = await writeRuntime("bindings", new URL("./runtime/bindings.js", import.meta.url));
  if (consentEnabled) {
    runtimeUrls.consent = await writeRuntime("consent", new URL("./plugins/consent/manager.js", import.meta.url));
    runtimeUrls.consentCss = await writeRuntime("consent", new URL("./plugins/consent/manager.css", import.meta.url), "css");
  }
  if (dataSaverEnabled) {
    runtimeUrls.dataSaver = await writeRuntime("data-saver", new URL("./runtime/data-saver.js", import.meta.url));
    runtimeUrls.dataSaverCss = await writeRuntime("data-saver", new URL("./runtime/data-saver.css", import.meta.url), "css");
  }
  await writeFile(runtimeManifestFile, JSON.stringify(runtimeAssets), "utf8");
  const homepageLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en";
  const homePages = pages.filter((page) => page.homepage);
  const homePage = homePages.find((page) => page.lang === homepageLanguage) || homePages[0];
  const localizedHomePages = homePages.filter((page) => page !== homePage);
  const regularPages = pages.filter((page) => !page.homepage);

  // 5. 构建页面公共上下文
  const siteBase = {
    ...config.site,
    language: config.site.language || "en",
    defaultLanguage: config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en",
    direction: pageDirection(config.site.language, config.site.direction),
    brandMark: config.site.brandMark || String(config.site.title || "E").slice(0, 1),
    footerHtml: config.site.footerHtml || "",
    search: { enabled: siteSearchEnabled },
    consent: { enabled: consentEnabled, data: consentData, cssTag: consentEnabled ? `<link rel="stylesheet" href="${runtimeUrls.consentCss}">` : "", scriptTag: consentEnabled ? `<script defer src="${runtimeUrls.consent}"></script>` : "" },
    dataSaver: { enabled: dataSaverEnabled, data: dataSaverData },
    themeName: theme.name,
    themeChain: theme.chain.join(" -> "),
    postCount: posts.length,
    pageCount: regularPages.length,
    stylesheetTags,
    scriptTags
  };

  async function emitPage(relUrl, layoutName, pageData) {
    const clean = relUrl.replace(/^\/+|\/+$/g, "");
    const targetDir = clean ? join(outputDir, clean) : outputDir;
    await mkdir(targetDir, { recursive: true });

    const language = String(pageData.lang || siteBase.language);
    const languageDocs = translationGroups.get(pageData.translationKey) || [];
    const hreflangHtml = languageDocs.length > 1
      ? languageDocs.map((doc) => `<link rel="alternate" hreflang="${escapeHtml(doc.lang)}" href="${escapeHtml(doc.canonical)}">`).join("")
      : "";
    const canonical = pageData.canonical || (() => { try { return new URL(relUrl, config.site.url || "https://example.org").href; } catch { return relUrl; } })();
    const defaultLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || siteBase.language;
    const routeStylesheets = routeAssetTags(config.site.stylesheets, "stylesheet", relUrl);
    const routeModules = routeAssetTags(config.site.clientModules, "module", relUrl);
    const localPosts = posts.filter((post) => post.lang === language);
    const localPages = regularPages.filter((page) => page.lang === language);
    const dataSaverLabels = { ...uiFor(language), ...(selectLocaleValue(dataSaverSource?.labels, language, {}) || {}) };
    const pageDataSaver = dataSaverEnabled
      ? { ...siteBase.dataSaver, data: Buffer.from(JSON.stringify({ ...dataSaverPayload, labels: dataSaverLabels }), "utf8").toString("base64"), labels: dataSaverLabels }
      : siteBase.dataSaver;
    let html = await theme.render(layoutName, {
      site: {
        ...siteBase,
        language,
        defaultLanguage,
        direction: pageDirection(language, config.i18n?.directions?.[language] || config.site.direction),
        ui: uiFor(language),
        dataSaver: pageDataSaver,
        postCount: localPosts.length,
        pageCount: localPages.length,
        navHtml: buildNavHtml(selectLocaleValue(config.navigation, language, []), relUrl),
        searchIndexUrl: siteSearchEnabled ? (language === defaultLanguage ? "/search-index.json" : `/search-index/${encodeURIComponent(language)}.json`) : "",
        rssHref: language === defaultLanguage ? "/rss.xml" : `/rss/${encodeURIComponent(language)}.xml`,
        stylesheetTags: [stylesheetTags, routeStylesheets].filter(Boolean).join("\n"),
        scriptTags: [scriptTags, routeModules].filter(Boolean).join("\n")
      },
      page: { ...pageData, canonical, hreflangHtml },
      posts: localPosts,
      recentPosts: localPosts.slice(0, 6)
    });
    let hasDeferredMedia = false;
    if (dataSaverEnabled) {
      html = deferPageMedia(html);
      hasDeferredMedia = html.includes("data-ep-media-");
      if (hasDeferredMedia) {
        html = html.replace(/<\/head\s*>/i, `<link rel="stylesheet" href="${runtimeUrls.dataSaverCss}">\n</head>`);
      } else {
        html = html.replace(/<button\b[^>]*data-ep-data-saver-toggle\b[^>]*>[\s\S]*?<\/button>/i, "");
      }
    }
    const runtimeTags = [
      pageData.usesInteractions ? `<script defer src="${runtimeUrls.interactions}"></script>` : "",
      pageData.usesAnimations ? `<script defer src="${runtimeUrls.animations}"></script>` : "",
      pageData.usesBindings ? `<script defer src="${runtimeUrls.bindings}"></script>` : "",
      hasDeferredMedia ? `<script defer src="${runtimeUrls.dataSaver}"></script>` : ""
    ].filter(Boolean).join("\n");
    if (runtimeTags) html = html.replace(/<\/body\s*>/i, `${runtimeTags}\n</body>`);
    await writeFile(join(targetDir, "index.html"), html, "utf8");
  }

  // 6. 并发渲染全部 HTML 页面（首页 / 归档 / 每篇文章 / 每个独立页）
  const tasks = [
    () =>
      emitPage("/", "home", {
        ...(homePage || {}),
        title: homePage?.title || `${config.site.title} · ${config.site.tagline}`,
        heading: homePage?.title || config.site.title,
        description: homePage?.summary || config.site.description,
        url: "/",
        hasToc: Boolean(homePage?.toc?.length),
        usesInteractions: Boolean(homePage?.usesInteractions),
        usesAnimations: Boolean(homePage?.usesAnimations)
      }),
    ...localizedHomePages.map((page) => () => emitPage(page.url, "home", {
      ...page,
      title: page.title || `${config.site.title} · ${config.site.tagline}`,
      heading: page.title || config.site.title,
      description: page.summary || config.site.description,
      url: page.url,
      hasToc: Boolean(page.toc?.length),
      usesInteractions: Boolean(page.usesInteractions),
      usesAnimations: Boolean(page.usesAnimations)
    })),
    () =>
      emitPage("/archives/", "archive", {
        title: `${uiFor(config.site.language).archive} · ${config.site.title}`,
        description: `${uiFor(config.site.language).archiveCountPrefix} ${posts.filter((post) => post.lang === (config.site.language || "en")).length} ${uiFor(config.site.language).archiveCountSuffix}`,
        url: "/archives/"
      }),
    ...posts.map((post) => () =>
      emitPage(post.url, post.layout, {
        ...post,
        title: `${post.title} · ${config.site.title}`,
        heading: post.title,
        description: post.summary,
        hasToc: post.toc.length > 0
      })
    ),
    ...regularPages.map((page) => () =>
      emitPage(page.url, page.layout, {
        ...page,
        title: `${page.title} · ${config.site.title}`,
        heading: page.title,
        description: page.summary,
        hasToc: page.toc.length > 0
      })
    )
  ];

  await mapPool(tasks, concurrency, (fn) => fn());

  // 7. 生成离线搜索索引 search-index.json、RSS 与 Sitemap
  const siteUrl = (config.site.url || "https://example.org").replace(/\/+$/, "");
  const defaultLanguage = config.i18n?.defaultLanguage || config.site.defaultLanguage || config.site.language || "en";
  const languages = [...new Set([...posts, ...pages].map((doc) => doc.lang))];
  const indexFor = (docs) => docs.map((doc) => ({ title: doc.title, url: doc.url, date: doc.date, category: doc.category, tags: doc.tags, summary: doc.summary }));
  const writeFeed = async (language, localizedPosts, target) => {
    const rssItems = localizedPosts.slice(0, 20).map((post) =>
      `<item><title>${escapeHtml(post.title)}</title><link>${siteUrl}${post.url}</link><guid>${siteUrl}${post.url}</guid><description>${escapeHtml(post.summary)}</description><pubDate>${new Date(post.date).toUTCString()}</pubDate></item>`
    ).join("");
    const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeHtml(config.site.title)}</title><link>${siteUrl}/</link><description>${escapeHtml(config.site.description)}</description><language>${escapeHtml(language)}</language>${rssItems}</channel></rss>`;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, rss, "utf8");
  };
  const defaultDocs = [...posts, ...pages].filter((doc) => doc.lang === defaultLanguage);
  if (siteSearchEnabled) await writeFile(join(outputDir, "search-index.json"), JSON.stringify(indexFor(defaultDocs)), "utf8");
  else {
    await rm(join(outputDir, "search-index.json"), { force: true });
    await rm(join(outputDir, "search-index"), { recursive: true, force: true });
  }
  await writeFeed(defaultLanguage, posts.filter((post) => post.lang === defaultLanguage), join(outputDir, "rss.xml"));
  if (siteSearchEnabled && languages.some((language) => language !== defaultLanguage && /^[A-Za-z0-9-]{1,64}$/.test(language))) {
    await mkdir(join(outputDir, "search-index"), { recursive: true });
    await mkdir(join(outputDir, "rss"), { recursive: true });
  }
  for (const language of languages) {
    if (language === defaultLanguage || !/^[A-Za-z0-9-]{1,64}$/.test(language)) continue;
    const localizedDocs = [...posts, ...pages].filter((doc) => doc.lang === language);
    if (siteSearchEnabled) await writeFile(join(outputDir, "search-index", `${language}.json`), JSON.stringify(indexFor(localizedDocs)), "utf8");
    await writeFeed(language, posts.filter((post) => post.lang === language), join(outputDir, "rss", `${language}.xml`));
  }

  const sitemapUrls = ["/", "/archives/", ...posts.map((p) => p.url), ...pages.map((p) => p.url)]
    .map((u) => `<url><loc>${siteUrl}${u}</loc></url>`)
    .join("");
  await writeFile(
    join(outputDir, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapUrls}</urlset>`,
    "utf8"
  );

  // 8. 持久化增量缓存
  await writeFile(cacheFile, JSON.stringify(nextCache), "utf8");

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
