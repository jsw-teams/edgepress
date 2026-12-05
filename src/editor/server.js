import { createServer } from "node:http";
import { readFile, writeFile, rename, mkdir, readdir, rmdir, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { buildSite } from "../build.js";
import { parseFrontmatter, createContentAst, ELEMENTS_MARKER, NOTION_MARKER } from "../content.js";
import { getRegisteredElementTypes, validateElementTree } from "../blocks.js";
import { NOTION_BLOCK_TYPES, normalizeNotionDocument, notionBlocksToMarkdown } from "../notion.js";
import { AGENT_API_CAPABILITIES, applyAgentOperations } from "../agent-api.js";
import { normalizeSiteLayoutForSave, SITE_LAYOUT_FILE, siteLayoutForEditor } from "../site-layout.js";
import { createBuiltInPlugins } from "../plugins/index.js";

const EDITOR_DIR = dirname(fileURLToPath(import.meta.url));
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2"
};
const MAX_BODY = 40 * 1024 * 1024;
const MAX_MARKDOWN_BYTES = 5 * 1024 * 1024;
const MAX_ASSET_BYTES = 28 * 1024 * 1024;
const ASSET_TYPES = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/avif", "avif"], ["image/gif", "gif"],
  ["audio/mpeg", "mp3"], ["audio/ogg", "ogg"], ["audio/wav", "wav"],
  ["video/mp4", "mp4"], ["video/webm", "webm"], ["application/pdf", "pdf"]
]);

function json(res, data, status = 200) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(body);
}

function safeRelativePath(input) {
  const value = decodeURIComponent(String(input || "")).replace(/\\/g, "/");
  if (!value || value.startsWith("/") || value.includes("\0") || value.split("/").some((part) => !part || part === "." || part === "..")) return null;
  if (!/^(?:pages|posts)\/[\p{L}\p{N}._-]+\.md$/u.test(value)) return null;
  return value;
}

function blockReference(data, file) {
  if (!data.blocks) return null;
  const ref = String(data.blocks);
  if (ref.includes("\\") || ref.startsWith("/") || ref.split("/").includes("..") || !ref.endsWith(".json")) throw new Error("The element layout path must be a relative JSON file inside content/");
  const target = resolve(dirname(file), ref);
  const contentRoot = resolve(dirname(dirname(file)));
  if (target !== contentRoot && !target.startsWith(contentRoot + sep)) throw new Error("The element layout must remain inside content/");
  return target;
}

function addBlockReference(raw, value) {
  if (/^---\n[\s\S]*?\nblocks:\s*[^\n]+/m.test(raw)) return raw.replace(/(^---\n[\s\S]*?\nblocks:\s*)[^\n]+/m, `$1${value}`);
  if (raw.startsWith("---\n")) {
    const end = raw.indexOf("\n---\n", 4);
    if (end >= 0) return `${raw.slice(0, end)}\nblocks: ${value}${raw.slice(end)}`;
  }
  return `---\nblocks: ${value}\n---\n\n${raw}`;
}

function routeFor(file, kind, data) {
  const slug = basename(file, ".md");
  if (data.url || data.permalink) return String(data.url || data.permalink);
  return kind === "post" ? `/posts/${slug}/` : `/pages/${slug}/`;
}

const SYSTEM_HOME_FILE = "pages/__edgepress-home__.md";
const SYSTEM_ARCHIVE_FILE = "pages/__edgepress-archive__.md";

function systemPageForFile(relativeFile) {
  if (relativeFile === SYSTEM_HOME_FILE) return "home";
  if (relativeFile === SYSTEM_ARCHIVE_FILE) return "archive";
  return "";
}

function virtualSystemDocument(relativeFile, contentDir, config) {
  const systemPage = systemPageForFile(relativeFile);
  if (!systemPage) return null;
  const language = String(config.i18n?.defaultLanguage || config.site?.defaultLanguage || config.site?.language || "en");
  const isHome = systemPage === "home";
  const title = isHome ? String(config.site?.title || "Home") : "Archive";
  const url = isHome ? "/" : "/archives/";
  const raw = [
    "---",
    `title: ${JSON.stringify(title)}`,
    `lang: ${JSON.stringify(language)}`,
    `url: ${JSON.stringify(url)}`,
    ...(isHome ? ["homepage: true"] : ["archive: true", 'layout: "archive"']),
    "---",
    "",
    ""
  ].join("\n");
  return {
    file: relativeFile,
    kind: "page",
    title,
    url,
    language,
    homepage: isHome,
    archive: !isHome,
    systemPage,
    raw,
    body: "",
    blocks: null,
    contentAst: createContentAst("", null),
    blocksFile: "",
    virtual: true
  };
}

async function readStudioDocument(relativeFile, contentDir, config) {
  try {
    return await readDocument(relativeFile, contentDir);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    let exists = false;
    try { await stat(resolve(contentDir, relativeFile)); exists = true; }
    catch (statError) { if (statError.code !== "ENOENT") throw statError; }
    if (exists) throw error;
    const virtual = virtualSystemDocument(relativeFile, contentDir, config);
    if (virtual) return virtual;
    throw error;
  }
}

function documentKind(file) { return file.startsWith("posts/") ? "post" : "page"; }

function setFrontmatterScalar(lines, key, value) {
  const index = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*:`).test(line));
  const replacement = `${key}: ${JSON.stringify(value)}`;
  if (index < 0) { lines.push(replacement); return; }
  const currentValue = lines[index].slice(lines[index].indexOf(":") + 1).trim();
  if (!currentValue || /^[|>][+-]?$/.test(currentValue)) {
    let end = index + 1;
    while (end < lines.length && (!lines[end].trim() || /^\s/.test(lines[end]))) end++;
    lines.splice(index + 1, end - index - 1);
  }
  lines[index] = replacement;
}

function prepareMarkdownSource(markdown, { title, language, slug }) {
  const text = String(markdown || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (Buffer.byteLength(text, "utf8") > MAX_MARKDOWN_BYTES) throw Object.assign(new Error("Markdown file is larger than 5 MiB"), { status: 413 });
  const hasFrontmatter = text.startsWith("---\n");
  const end = hasFrontmatter ? text.indexOf("\n---\n", 4) : -1;
  if (hasFrontmatter && end < 0) throw Object.assign(new Error("Markdown frontmatter is not closed"), { status: 400 });
  if (!hasFrontmatter) {
    const fields = [`title: ${JSON.stringify(title)}`, `lang: ${JSON.stringify(language)}`];
    fields.push(`url: ${JSON.stringify(`/${slug}/`)}`);
    return `---\n${fields.join("\n")}\n---\n\n${text}`;
  }

  const lines = text.slice(4, end).split("\n");
  const parsed = parseFrontmatter(text);
  setFrontmatterScalar(lines, "title", title);
  if (!parsed.data.lang) setFrontmatterScalar(lines, "lang", language);
  if (!parsed.data.url && !parsed.data.permalink) setFrontmatterScalar(lines, "url", `/${slug}/`);
  return `---\n${lines.join("\n")}\n---\n${text.slice(end + 5)}`;
}

async function listFiles(dir) {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => entry.name);
  } catch (error) { if (error.code === "ENOENT") return []; throw error; }
}

async function walkFiles(root, limit = 2000) {
  const found = [];
  async function walk(dir, prefix = "") {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (error) { if (error.code === "ENOENT") return; throw error; }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(join(dir, entry.name), relativePath);
      else if (entry.isFile()) {
        found.push(relativePath.replace(/\\/g, "/"));
        if (found.length >= limit) return;
      }
    }
  }
  await walk(root);
  return found;
}

async function loadComponentMap(dir) {
  const files = await walkFiles(dir, 500).then((list) => list.filter((file) => file.endsWith(".json")));
  const components = Object.create(null);
  for (const file of files) components[file.slice(0, -5)] = JSON.parse(await readFile(join(dir, file), "utf8"));
  return components;
}

async function readDocument(relativeFile, contentDir) {
  const file = resolve(contentDir, relativeFile);
  if (!file.startsWith(resolve(contentDir) + sep)) throw new Error("Document path escapes content/");
  const raw = await readFile(file, "utf8");
  const { data, body } = parseFrontmatter(raw);
  const kind = documentKind(relativeFile);
  const sidecar = blockReference(data, file);
  let blocks = null;
  if (sidecar) blocks = JSON.parse(await readFile(sidecar, "utf8"));
  const url = routeFor(file, kind, data);
  const systemPage = systemPageForFile(relativeFile);
  const archive = data.archive === true || /\/archives\/?$/.test(url.split(/[?#]/, 1)[0]);
  return { file: relativeFile.replace(/\\/g, "/"), kind, title: data.title || basename(file, ".md"), url, language: data.lang || "", homepage: data.homepage === true || systemPage === "home", archive: archive || systemPage === "archive", systemPage, raw, body, blocks, contentAst: createContentAst(body, blocks), blocksFile: sidecar ? relative(contentDir, sidecar).replace(/\\/g, "/") : "" };
}

function documentRevision(document) {
  return createHash("sha256").update(document.raw).update("\0").update(JSON.stringify(document.blocks ?? null)).digest("hex");
}

async function readRequestBody(req, maxBytes = MAX_BODY) {
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > maxBytes) throw Object.assign(new Error("Request body is too large"), { status: 413 });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("Request body is too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function atomicWrite(target, value) {
  await mkdir(dirname(target), { recursive: true });
  const temp = `${target}.edgepress-${process.pid}-${createHash("sha1").update(String(Date.now())).digest("hex").slice(0, 8)}.tmp`;
  await writeFile(temp, value, "utf8");
  await rename(temp, target);
}

const PLUGIN_SETTING_NAMES = ["search", "consent", "rss", "sitemap", "toc", "dataSaver"];
function isRecord(value) { return Boolean(value && typeof value === "object" && !Array.isArray(value)); }

function validatePluginSettings(value) {
  if (!isRecord(value) || Object.keys(value).some((key) => !PLUGIN_SETTING_NAMES.includes(key))) throw new Error("Invalid plugin settings");
  const settings = {};
  const read = (name) => {
    if (!Object.hasOwn(value, name)) return null;
    if (!isRecord(value[name])) throw new Error(`Invalid ${name} settings`);
    return value[name];
  };
  const search = read("search");
  if (search) {
    if (typeof search.enabled !== "boolean") throw new Error("Search enabled must be boolean");
    const maxResults = Number(search.maxResults ?? 8);
    if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 30) throw new Error("Search result limit must be between 1 and 30");
    settings.search = { enabled: search.enabled, maxResults };
  }
  const consent = read("consent");
  if (consent) {
    if (typeof consent.enabled !== "boolean") throw new Error("Consent enabled must be boolean");
    const version = Number(consent.version ?? 1), expiryDays = Number(consent.expiryDays ?? 180);
    if (!Number.isSafeInteger(version) || version < 1 || !Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 730) throw new Error("Consent version or expiry is invalid");
    if (consent.showBanner !== undefined && typeof consent.showBanner !== "boolean") throw new Error("Consent banner setting must be boolean");
    settings.consent = { enabled: consent.enabled, version, expiryDays, showBanner: consent.showBanner !== false };
  }
  for (const name of ["rss", "sitemap"]) {
    const plugin = read(name);
    if (!plugin) continue;
    if (typeof plugin.enabled !== "boolean") throw new Error(`${name === "rss" ? "RSS" : "Sitemap"} enabled must be boolean`);
    if (plugin.showLink !== undefined && typeof plugin.showLink !== "boolean") throw new Error(`${name === "rss" ? "RSS" : "Sitemap"} link setting must be boolean`);
    settings[name] = { enabled: plugin.enabled, ...(plugin.showLink === true ? { showLink: true } : {}) };
  }
  const toc = read("toc");
  if (toc) {
    if (typeof toc.enabled !== "boolean") throw new Error("TOC enabled must be boolean");
    settings.toc = { enabled: toc.enabled };
  }
  const dataSaver = read("dataSaver");
  if (dataSaver) {
    if (typeof dataSaver.enabled !== "boolean" || !["auto", "low", "normal"].includes(dataSaver.mode)) throw new Error("Data saver settings are invalid");
    settings.dataSaver = { enabled: dataSaver.enabled, mode: dataSaver.mode };
  }
  return settings;
}

async function currentPluginSettings(config, cwd) {
  let saved = {};
  try {
    const file = resolve(cwd, "site.plugins.json");
    const info = await stat(file);
    if (info.size > 64 * 1024) throw new Error("site.plugins.json is larger than 64 KiB");
    const value = JSON.parse(await readFile(file, "utf8"));
    if (!isRecord(value) || Object.keys(value).some((key) => !PLUGIN_SETTING_NAMES.includes(key) || !isRecord(value[key]))) throw new Error("site.plugins.json is invalid");
    saved = value;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  const search = { ...(config.plugins?.search || config.site?.search || {}), ...(saved.search || {}) };
  const consent = { ...(config.plugins?.consent || config.privacy?.consent || {}), ...(saved.consent || {}) };
  const rss = { ...(config.plugins?.rss || {}), ...(saved.rss || {}) };
  const sitemap = { ...(config.plugins?.sitemap || {}), ...(saved.sitemap || {}) };
  const toc = { ...(config.plugins?.toc || {}), ...(saved.toc || {}) };
  const dataSaver = { ...(config.plugins?.dataSaver || config.privacy?.dataSaver || {}), ...(saved.dataSaver || {}) };
  const settings = {
    search: { enabled: search.enabled !== false, maxResults: Number.isInteger(Number(search.maxResults)) ? Math.max(1, Math.min(30, Number(search.maxResults))) : 8 },
    consent: {
      enabled: consent.enabled === true,
      version: Number.isSafeInteger(Number(consent.version)) && Number(consent.version) > 0 ? Number(consent.version) : 1,
      expiryDays: Number.isInteger(Number(consent.expiryDays)) ? Math.max(1, Math.min(730, Number(consent.expiryDays))) : 180,
      showBanner: consent.showBanner !== false
    },
    rss: { enabled: rss.enabled !== false, showLink: rss.showLink === true },
    sitemap: { enabled: sitemap.enabled !== false, showLink: sitemap.showLink === true },
    toc: { enabled: toc.enabled === true },
    dataSaver: { enabled: dataSaver.enabled === true, mode: ["auto", "low", "normal"].includes(dataSaver.mode) ? dataSaver.mode : "auto" }
  };
  const pluginConfig = {
    ...config,
    site: { ...config.site, search: settings.search },
    privacy: { ...config.privacy, consent: settings.consent, dataSaver: settings.dataSaver },
    plugins: { ...config.plugins, ...settings }
  };
  const declared = new Set(Object.keys(saved));
  const configured = isRecord(config.plugins) ? config.plugins : {};
  for (const name of PLUGIN_SETTING_NAMES) if (Object.hasOwn(configured, name)) declared.add(name);
  if (isRecord(config.site) && Object.hasOwn(config.site, "search")) declared.add("search");
  if (isRecord(config.privacy) && Object.hasOwn(config.privacy, "consent")) declared.add("consent");
  if (isRecord(config.privacy) && Object.hasOwn(config.privacy, "dataSaver")) declared.add("dataSaver");
  const plugins = Object.values(createBuiltInPlugins(pluginConfig))
    .filter((plugin) => declared.has(plugin.name))
    .map((plugin) => ({ name: plugin.name, enabled: plugin.enabled === true }));
  return { ...settings, plugins };
}

async function resolveStatic(root, rawPath) {
  let pathname;
  try { pathname = decodeURIComponent(rawPath); } catch { return null; }
  if (pathname.includes("\0") || pathname.includes("\\")) return null;
  const candidate = resolve(root, pathname.replace(/^\/+/, ""));
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  try {
    const info = await stat(candidate);
    if (info.isFile()) return candidate;
    if (info.isDirectory()) {
      const index = join(candidate, "index.html");
      if ((await stat(index)).isFile()) return index;
    }
  } catch {}
  return null;
}

export async function startEditorServer(config, options = {}) {
  const cwd = resolve(options.cwd || process.cwd());
  const contentDir = resolve(cwd, config.build?.contentDir || "content");
  const componentsDir = join(contentDir, "components");
  const outputDir = resolve(cwd, config.build?.outputDir || "dist");
  const previewDir = resolve(cwd, options.previewDir || ".edgepress/editor-preview");
  const cacheDir = resolve(cwd, options.cacheDir || ".edgepress/editor-cache");
  const host = options.host || "127.0.0.1";
  const port = options.port ?? 8788;
  const loopbackNames = new Set(["127.0.0.1", "::1", "localhost"]);
  const isLoopbackName = (value) => loopbackNames.has(String(value).replace(/^\[|\]$/g, "").toLowerCase());
  if (!isLoopbackName(host)) throw new Error("EdgePress Studio can only bind to a loopback address");
  let drafts = new Map();
  let previewGeneration = 0;
  let buildQueue = Promise.resolve();

  await buildSite(config, cwd);
  await buildSite({ ...config, build: { ...config.build, outputDir: previewDir, cacheDir } }, cwd, { editorPreview: true });

  function localOrigin(req) {
    const origin = req.headers.origin;
    let requestUrl;
    try { requestUrl = new URL(`http://${req.headers.host || `${host}:${port}`}`); } catch { return false; }
    if (!isLoopbackName(requestUrl.hostname)) return false;
    if (!origin) return true;
    try {
      const originUrl = new URL(origin);
      return ["http:", "https:"].includes(originUrl.protocol) && originUrl.host === requestUrl.host && isLoopbackName(originUrl.hostname);
    } catch { return false; }
  }

  async function updatePreview(relativeFile, raw, blocks, expectedRevision = null) {
    const fullPath = resolve(contentDir, relativeFile);
    return enqueueBuild(async () => {
      let current;
      try { current = await readStudioDocument(relativeFile, contentDir, config); }
      catch (error) { if (error.code === "ENOENT") error.status = 404; throw error; }
      if (expectedRevision && documentRevision(current) !== expectedRevision) throw Object.assign(new Error("The source document changed after the agent read it"), { status: 409, code: "revision_conflict" });
      let nextRaw = raw;
      let nextBlocks = blocks;
      if (nextBlocks !== null) {
        validateElementTree(nextBlocks, { components: await loadComponentMap(componentsDir) });
        const { data: frontmatter } = parseFrontmatter(nextRaw);
        if (!frontmatter.blocks) nextRaw = addBlockReference(nextRaw, `${basename(relativeFile, ".md")}.blocks.json`);
        if (Array.isArray(nextBlocks.notion?.blocks) && nextBlocks.notion.blocks.length && !nextRaw.includes(NOTION_MARKER)) nextRaw = `${nextRaw.replace(/\s*$/, "")}\n\n${NOTION_MARKER}\n`;
        if (current.blocks === null && Array.isArray(nextBlocks.elements) && !nextBlocks.elements.length && !Array.isArray(nextBlocks.notion?.blocks)) nextBlocks = null;
      }
      drafts.set(fullPath, { raw: nextRaw, blocks: nextBlocks });
      await buildPreview(new Map(drafts));
      return ++previewGeneration;
    });
  }

  function enqueueBuild(operation) {
    const pending = buildQueue.catch(() => {}).then(operation);
    buildQueue = pending.catch(() => {});
    return pending;
  }

  function buildPreview(overrides = new Map(drafts)) {
    const previewConfig = { ...config, build: { ...config.build, outputDir: previewDir, cacheDir } };
    return buildSite(previewConfig, cwd, { overrides, editorPreview: true });
  }

  async function contentHasRoute(route) {
    for (const kind of ["pages", "posts"]) {
      for (const name of await listFiles(join(contentDir, kind))) {
        const record = await readDocument(`${kind}/${name}`, contentDir);
        if (record.url === route) return true;
      }
    }
    for (const directory of [config.build?.staticDir, config.build?.assetsDir]) {
      if (directory && await resolveStatic(resolve(cwd, directory), route)) return true;
    }
    return false;
  }

  async function removeStaticRoute(root, route) {
    const file = await resolveStatic(root, route);
    if (!file || !file.startsWith(root + sep)) return;
    await unlink(file).catch((error) => { if (error.code !== "ENOENT") throw error; });
    let directory = dirname(file);
    while (directory !== root && directory.startsWith(root + sep)) {
      try { await rmdir(directory); }
      catch (error) { if (error.code !== "ENOENT") break; }
      directory = dirname(directory);
    }
  }

  async function rebuildSiteAndPreview(removedRoute = "") {
    const result = await buildSite(config, cwd);
    await buildPreview(new Map(drafts));
    if (removedRoute && !(await contentHasRoute(removedRoute))) {
      await removeStaticRoute(outputDir, removedRoute);
      await removeStaticRoute(previewDir, removedRoute);
    }
    previewGeneration++;
    return result;
  }

  async function saveDocument(relativeFile, raw, blocks, expectedRevision = null) {
    const fullPath = resolve(contentDir, relativeFile);
    if (!fullPath.startsWith(contentDir + sep)) throw new Error("Document path escapes content/");
    let nextRaw = String(raw);
    if (blocks?.elements?.length && !nextRaw.includes(ELEMENTS_MARKER)) nextRaw = `${nextRaw.replace(/\s*$/, "")}\n\n${ELEMENTS_MARKER}\n`;
    if (Array.isArray(blocks?.notion?.blocks) && blocks.notion.blocks.length && !nextRaw.includes(NOTION_MARKER)) nextRaw = `${nextRaw.replace(/\s*$/, "")}\n\n${NOTION_MARKER}\n`;
    let sidecar = null;
    if (blocks !== null && blocks !== undefined) {
      validateElementTree(blocks, { components: await loadComponentMap(componentsDir) });
      if (blocks.notion !== undefined) blocks = { ...blocks, notion: normalizeNotionDocument(blocks.notion) };
      const { data } = parseFrontmatter(nextRaw);
      const reference = data.blocks ? String(data.blocks) : `${basename(fullPath, ".md")}.blocks.json`;
      nextRaw = addBlockReference(nextRaw, reference);
      const { data: updated } = parseFrontmatter(nextRaw);
      sidecar = blockReference(updated, fullPath);
      if (!sidecar) throw new Error("The element layout file could not be resolved safely");
    }
    await enqueueBuild(async () => {
      if (expectedRevision) {
        const current = await readDocument(relativeFile, contentDir);
        if (documentRevision(current) !== expectedRevision) throw Object.assign(new Error("The source document changed after the agent read it"), { status: 409, code: "revision_conflict" });
      }
      if (sidecar) await atomicWrite(sidecar, JSON.stringify(blocks, null, 2) + "\n");
      await atomicWrite(fullPath, nextRaw);
      drafts.delete(fullPath);
      await rebuildSiteAndPreview();
    });
    return readDocument(relativeFile, contentDir);
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);
    const method = req.method || "GET";
    if (url.pathname.startsWith("/__edgepress/api/") && !localOrigin(req)) return json(res, { error: "cross_origin_denied" }, 403);

    try {
      if (url.pathname === "/__edgepress/edit" || url.pathname === "/__edgepress/edit/") {
        const page = await readFile(join(EDITOR_DIR, "index.html"));
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": page.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(page);
        return;
      }
      if (["/_edgepress/editor.js", "/_edgepress/editor.css", "/_edgepress/bootstrap.min.css", "/_edgepress/bridge.js", "/_edgepress/markdown.js", "/_edgepress/document-blocks.js", "/_edgepress/notion.js", "/_edgepress/tabler-icons.css", "/_edgepress/tabler-icons.json"].includes(url.pathname)) {
        const file = join(EDITOR_DIR, url.pathname.split("/").at(-1));
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": MIME[extname(file)], "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname.startsWith("/_edgepress/fonts/")) {
        const name = url.pathname.slice("/_edgepress/fonts/".length);
        if (!/^tabler-icons\.[a-z0-9-]+\.woff2$/i.test(name)) return json(res, { error: "invalid_font_asset" }, 404);
        const file = join(EDITOR_DIR, "fonts", name);
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": MIME[extname(file)], "Content-Length": body.length, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname.startsWith("/_edgepress/locales/")) {
        const name = decodeURIComponent(url.pathname.slice("/_edgepress/locales/".length));
        if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*\.js$/i.test(name)) return json(res, { error: "invalid_locale_bundle" }, 404);
        const file = join(EDITOR_DIR, "locales", name);
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": MIME[extname(file)], "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname === "/__edgepress/api/project" && method === "GET") {
        return json(res, { title: config.site?.title || "EdgePress", language: config.site?.language || "en", url: config.site?.url || "" });
      }
      if (url.pathname === "/__edgepress/api/extensions" && method === "GET") {
        return json(res, getRegisteredElementTypes());
      }
      if (url.pathname === "/__edgepress/api/notion/types" && method === "GET") {
        return json(res, NOTION_BLOCK_TYPES);
      }
      if (url.pathname === "/__edgepress/api/notion/markdown" && method === "POST") {
        const payload = JSON.parse(await readRequestBody(req, 10 * 1024 * 1024));
        if (!Array.isArray(payload?.blocks)) return json(res, { error: "notion_blocks_required" }, 400);
        return json(res, { markdown: notionBlocksToMarkdown(payload.blocks) });
      }
      if (url.pathname === "/__edgepress/api/agent/capabilities" && method === "GET") {
        return json(res, AGENT_API_CAPABILITIES);
      }
      if (url.pathname === "/__edgepress/api/agent/context" && method === "GET") {
        const file = safeRelativePath(url.searchParams.get("file"));
        if (!file) return json(res, { error: "invalid_document_path" }, 400);
        const document = await readDocument(file, contentDir);
        return json(res, { ...document, revision: documentRevision(document) });
      }
      if (url.pathname === "/__edgepress/api/agent/operations" && method === "POST") {
        const bodyText = await readRequestBody(req, AGENT_API_CAPABILITIES.limits.operationJsonBytes);
        const payload = JSON.parse(bodyText);
        const file = safeRelativePath(payload.file);
        if (!file) return json(res, { error: "invalid_document_path" }, 400);
        if (typeof payload.revision !== "string" || !/^[a-f0-9]{64}$/.test(payload.revision)) return json(res, { error: "revision_required" }, 428);
        const source = await readDocument(file, contentDir);
        if (documentRevision(source) !== payload.revision) return json(res, { error: "revision_conflict", revision: documentRevision(source) }, 409);
        const edited = applyAgentOperations({ raw: source.raw, blocks: source.blocks }, payload.operations);
        validateElementTree(edited.blocks || { elements: [] }, { components: await loadComponentMap(componentsDir) });
        if (edited.blocks?.notion) edited.blocks.notion = normalizeNotionDocument(edited.blocks.notion);
        const mode = payload.mode || "preview";
        if (!["validate", "preview", "commit"].includes(mode)) return json(res, { error: "invalid_agent_mode" }, 400);
        if (mode === "validate") return json(res, { valid: true, revision: payload.revision, operations: payload.operations.length });
        if (mode === "commit") {
          const result = await saveDocument(file, edited.raw, edited.blocks, payload.revision);
          return json(res, { committed: true, file, revision: documentRevision(result), url: result.url });
        }
        const generation = await updatePreview(file, edited.raw, edited.blocks, payload.revision);
        const updated = { ...source, raw: edited.raw, blocks: edited.blocks };
        return json(res, { previewed: true, file, revision: documentRevision(source), draftRevision: documentRevision(updated), generation, preview: `/_edgepress/preview?path=${encodeURIComponent(source.url)}` });
      }
      if (url.pathname === "/__edgepress/api/site-layout" && method === "GET") {
        return json(res, await siteLayoutForEditor(config, cwd));
      }
      if (url.pathname === "/__edgepress/api/site-layout" && method === "PUT") {
        const layout = normalizeSiteLayoutForSave(JSON.parse(await readRequestBody(req)), config);
        const result = await enqueueBuild(async () => {
          await atomicWrite(resolve(cwd, SITE_LAYOUT_FILE), `${JSON.stringify(layout, null, 2)}\n`);
          return rebuildSiteAndPreview();
        });
        return json(res, { saved: true, layout: await siteLayoutForEditor(config, cwd), durationMs: result.durationMs });
      }
      if (url.pathname === "/__edgepress/api/plugins" && method === "GET") {
        return json(res, await currentPluginSettings(config, cwd));
      }
      if (url.pathname === "/__edgepress/api/plugins" && method === "PUT") {
        const settings = validatePluginSettings(JSON.parse(await readRequestBody(req)));
        const settingsPath = resolve(cwd, "site.plugins.json");
        const result = await enqueueBuild(async () => {
          await atomicWrite(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
          return rebuildSiteAndPreview();
        });
        const current = await currentPluginSettings(config, cwd);
        return json(res, { saved: true, settings, plugins: current.plugins, durationMs: result.durationMs });
      }
      if (url.pathname === "/__edgepress/api/assets" && method === "GET") {
        const staticDir = config.build?.staticDir ? resolve(cwd, config.build.staticDir) : "";
        const assetsDir = config.build?.assetsDir ? resolve(cwd, config.build.assetsDir) : "";
        const assets = [];
        for (const [root, prefix] of [[staticDir, ""], [assetsDir, ""]]) {
          if (!root) continue;
          for (const file of await walkFiles(root)) {
            if (!/\.(?:avif|gif|jpe?g|png|svg|webp|mp3|m4a|ogg|wav|mp4|webm|pdf)$/i.test(file)) continue;
            assets.push({ file, url: `/${[prefix, file].filter(Boolean).join("/")}` });
          }
        }
        return json(res, assets.slice(0, 1000));
      }
      if (url.pathname === "/__edgepress/api/assets" && method === "POST") {
        const data = JSON.parse(await readRequestBody(req));
        const mime = String(data.type || "").toLowerCase();
        const extension = ASSET_TYPES.get(mime);
        const encoded = String(data.data || "");
        if (!extension || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return json(res, { error: "unsupported_asset" }, 415);
        const bytes = Buffer.from(encoded, "base64");
        if (!bytes.length || bytes.length > MAX_ASSET_BYTES) return json(res, { error: "asset_size_invalid" }, 413);
        const name = String(data.name || "upload").normalize("NFKD").replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "upload";
        const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
        const file = name + "." + digest + "." + extension;
        const assetsRoot = resolve(cwd, config.build?.assetsDir || "content/assets");
        const uploadDir = join(assetsRoot, "uploads");
        await enqueueBuild(async () => {
          await mkdir(uploadDir, { recursive: true });
          try { await writeFile(join(uploadDir, file), bytes, { flag: "wx" }); } catch (error) { if (error.code !== "EEXIST") throw error; }
          await rebuildSiteAndPreview();
        });
        return json(res, { file: "uploads/" + file, url: "/uploads/" + encodeURIComponent(file), type: mime, bytes: bytes.length }, 201);
      }
      if (url.pathname === "/__edgepress/api/new" && method === "POST") {
        const data = JSON.parse(await readRequestBody(req));
        if (data.kind !== undefined && data.kind !== "page") return json(res, { error: "new_document_must_be_a_page" }, 400);
        const kind = "pages";
        if (data.markdown !== undefined && typeof data.markdown !== "string") return json(res, { error: "invalid_markdown" }, 400);
        if (typeof data.markdown === "string" && Buffer.byteLength(data.markdown, "utf8") > MAX_MARKDOWN_BYTES) return json(res, { error: "markdown_too_large" }, 413);
        const markdown = String(data.markdown || "");
        const imported = markdown.trim().length > 0;
        const importedTitle = imported ? String(parseFrontmatter(markdown).data.title || "").trim() : "";
        const title = String(data.title || importedTitle || "").trim().slice(0, 120);
        const slug = String(data.slug || title).toLowerCase().trim()
          .replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-").slice(0, 64) || "untitled";
        if (!title) return json(res, { error: "title_required" }, 400);
        const file = `${kind}/${slug}.md`;
        const target = resolve(contentDir, file);
        const language = String(data.language || config.site?.language || "en");
        const raw = imported
          ? prepareMarkdownSource(markdown, { title, language, slug })
          : `---\ntitle: ${JSON.stringify(title)}\nlang: ${JSON.stringify(language)}\nurl: ${JSON.stringify(`/${slug}/`)}\n---\n\n`;
        const created = await enqueueBuild(async () => {
          try { await stat(target); return null; }
          catch (error) { if (error.code !== "ENOENT") throw error; }
          await atomicWrite(target, raw);
          await rebuildSiteAndPreview();
          return true;
        });
        if (!created) return json(res, { error: "document_exists", file }, 409);
        return json(res, await readDocument(file, contentDir), 201);
      }
      if (url.pathname === "/__edgepress/api/documents" && method === "GET") {
        const records = [];
        for (const kind of ["pages", "posts"]) {
          for (const name of await listFiles(join(contentDir, kind))) {
            const record = await readDocument(`${kind}/${name}`, contentDir);
            records.push({ file: record.file, kind: record.kind, title: record.title, url: record.url, language: record.language, homepage: record.homepage, archive: record.archive, systemPage: record.systemPage, virtual: false, hasElements: Boolean(record.blocks) });
          }
        }
        if (!records.some((record) => record.kind === "page" && record.homepage)) {
          const home = virtualSystemDocument(SYSTEM_HOME_FILE, contentDir, config);
          records.push({ file: home.file, kind: home.kind, title: home.title, url: home.url, language: home.language, homepage: true, archive: false, systemPage: "home", virtual: true, hasElements: false });
        }
        if (!records.some((record) => record.kind === "page" && record.archive)) {
          const archive = virtualSystemDocument(SYSTEM_ARCHIVE_FILE, contentDir, config);
          records.push({ file: archive.file, kind: archive.kind, title: archive.title, url: archive.url, language: archive.language, homepage: false, archive: true, systemPage: "archive", virtual: true, hasElements: false });
        }
        return json(res, records.sort((a, b) => Number(b.homepage) - Number(a.homepage) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title, undefined, { sensitivity: "base" })));
      }
      if (url.pathname === "/__edgepress/api/document" && method === "GET") {
        const relativeFile = safeRelativePath(url.searchParams.get("file"));
        if (!relativeFile) return json(res, { error: "invalid_document_path" }, 400);
        return json(res, await readStudioDocument(relativeFile, contentDir, config));
      }
      if (url.pathname === "/__edgepress/api/delete" && method === "POST") {
        const data = JSON.parse(await readRequestBody(req));
        const relativeFile = safeRelativePath(data.file);
        if (!relativeFile) return json(res, { error: "invalid_document_path" }, 400);
        const target = resolve(contentDir, relativeFile);
        if (!target.startsWith(contentDir + sep)) return json(res, { error: "invalid_document_path" }, 400);
        await enqueueBuild(async () => {
          const record = await readDocument(relativeFile, contentDir);
          await unlink(target);
          if (record.blocksFile) {
            const sidecar = resolve(contentDir, record.blocksFile);
            if (sidecar.startsWith(contentDir + sep)) {
              let shared = false;
              for (const kind of ["pages", "posts"]) {
                for (const name of await listFiles(join(contentDir, kind))) {
                  const otherFile = `${kind}/${name}`;
                  if (otherFile === relativeFile) continue;
                  const other = await readDocument(otherFile, contentDir);
                  if (other.blocksFile === record.blocksFile) { shared = true; break; }
                }
                if (shared) break;
              }
              if (!shared) await unlink(sidecar).catch((error) => { if (error.code !== "ENOENT") throw error; });
            }
          }
          drafts.delete(target);
          await rebuildSiteAndPreview(record.url);
        });
        return json(res, { deleted: true, file: relativeFile });
      }
      if (url.pathname === "/__edgepress/api/draft" && method === "PUT") {
        const data = JSON.parse(await readRequestBody(req));
        const relativeFile = safeRelativePath(data.file);
        if (!relativeFile || typeof data.raw !== "string") return json(res, { error: "invalid_draft" }, 400);
        const raw = data.raw;
        const generation = await updatePreview(relativeFile, raw, data.blocks ?? null);
        const { data: frontmatter } = parseFrontmatter(raw);
        const preview = new URL(routeFor(relativeFile, documentKind(relativeFile), frontmatter), `http://${host}:${port}`);
        preview.searchParams.set("__edgepress_preview", "1");
        preview.searchParams.set("v", String(generation));
        return json(res, { generation, preview: `${preview.pathname}${preview.search}` });
      }
      if (url.pathname === "/__edgepress/api/save" && method === "POST") {
        const data = JSON.parse(await readRequestBody(req));
        const relativeFile = safeRelativePath(data.file);
        if (!relativeFile || typeof data.raw !== "string") return json(res, { error: "invalid_document" }, 400);
        const record = await saveDocument(relativeFile, data.raw, data.blocks ?? null);
        const { data: frontmatter } = parseFrontmatter(record.raw);
        return json(res, { saved: true, ...record, url: record.url || routeFor(relativeFile, record.kind, frontmatter) });
      }
      if (url.pathname === "/__edgepress/api/build" && method === "POST") {
        const result = await enqueueBuild(() => buildSite(config, cwd));
        return json(res, { built: true, durationMs: result.durationMs, postsCount: result.postsCount, pagesCount: result.pagesCount });
      }
      if (url.searchParams.has("__edgepress_preview")) {
        const file = await resolveStatic(previewDir, url.pathname);
        if (!file) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Preview page not found"); return; }
        let html = await readFile(file, "utf8");
        html = html.replace(/(?<![A-Za-z0-9_/:.])\/assets\//g, "/_edgepress/preview-assets/");
        const routing = `<script>(()=>{const marker="__edgepress_preview";const withPreview=url=>{const next=new URL(url,location.href);if(next.origin!==location.origin||next.pathname.startsWith("/_edgepress/"))return url;next.searchParams.set(marker,"1");const version=new URL(location.href).searchParams.get("v");if(version&&!next.searchParams.has("v"))next.searchParams.set("v",version);return next.pathname+next.search+next.hash};for(const method of ["pushState","replaceState"]){const original=history[method].bind(history);history[method]=function(state,title,url){return original(state,title,url?withPreview(url):url)}}document.addEventListener("click",event=>{const link=event.target.closest?.("a[href]");if(link)link.href=withPreview(link.href)},true)})();</script>`;
        html = html.replace(/<\/head\s*>/i, `${routing}</head>`);
        html = html.replace(/<\/body\s*>/i, '<script defer src="/_edgepress/bridge.js"></script></body>');
        const body = Buffer.from(html);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname === "/_edgepress/preview") {
        const path = url.searchParams.get("path") || "/";
        const file = await resolveStatic(previewDir, path);
        if (!file) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Preview page not found"); return; }
        let html = await readFile(file, "utf8");
        html = html.replace(/(?<![A-Za-z0-9_/:.])\/assets\//g, "/_edgepress/preview-assets/");
        html = html.replace(/<\/body\s*>/i, '<script defer src="/_edgepress/bridge.js"></script></body>');
        const body = Buffer.from(html);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname.startsWith("/_edgepress/preview-assets/")) {
        const assetPath = "/assets/" + url.pathname.slice("/_edgepress/preview-assets/".length);
        const file = await resolveStatic(previewDir, assetPath);
        if (!file) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Preview asset not found"); return; }
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream", "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(body);
        return;
      }
      if (url.pathname.startsWith("/_edgepress/site/")) {
        const path = url.pathname.slice("/_edgepress/site".length);
        const file = await resolveStatic(outputDir, path);
        if (!file) { res.writeHead(404).end("Not Found"); return; }
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream", "Content-Length": body.length, "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      const staticFile = await resolveStatic(previewDir, url.pathname);
      if (!staticFile) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found"); return; }
      let body = await readFile(staticFile);
      if (extname(staticFile).toLowerCase() === ".html") {
        const html = body.toString("utf8").replace(/(?<![A-Za-z0-9_/:.])\/assets\//g, "/_edgepress/preview-assets/");
        body = Buffer.from(html);
      }
      res.writeHead(200, { "Content-Type": MIME[extname(staticFile)] || "application/octet-stream", "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(body);
    } catch (error) {
      json(res, { error: error.message || "editor_error" }, error.status || 400);
    }
  });

  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolvePromise({ server, host: typeof address === "object" && address ? address.address : host, port: typeof address === "object" && address ? address.port : port, close: () => new Promise((done) => server.close(done)) });
    });
  });
}
