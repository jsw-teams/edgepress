/**
 * EdgePress 高自由度主题引擎 (Theme SDK v2)
 *
 * 支持三层自由度：
 * 1. Token 级零代码换肤：site.config.js -> theme.tokens 自动生成 :root CSS 变量覆盖
 * 2. 子主题继承 ("extends": "canvas")：只覆盖你想改的 partial/layout/asset，其余自动回退父主题
 * 3. 完全自定义能力：
 *    - 模板语法：{{var}} (转义), {{{raw}}} (原样 HTML), {{> partial}}, {{slot:name}},
 *      {{#if expr}}...{{else}}...{{/if}}, {{#each list}}...{{/each}}
 *    - 生命周期 Hooks (theme.hooks.js)：beforeBuild / transformHtml / provideSlots / afterBuild
 */
import { readFile, stat, readdir, realpath } from "node:fs/promises";
import { resolve, join, dirname, relative, isAbsolute, sep } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { deriveAccessibleThemeTokens } from "./color-system.js";
import { resolveSpatialConfig } from "./components/spatial/config.js";
import { escapeHtml } from "./content.js";
import { parseSafeJson } from "./html.js";
import { canvasDesignStyle, canvasDesignTokenEntries, canvasDesignDarkTokenEntries, resolveCanvasDesign } from "./design-system.js";

const builtInThemeRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../themes");

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

function resolveThemeDir(root, name) {
  if (typeof name !== "string" || !name || name.length > 200) throw new Error("Invalid theme name");
  const base = resolve(root);
  const directory = resolve(base, name);
  const fromRoot = relative(base, directory);
  if (fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot))
    throw new Error(`Theme path escapes its configured directory: ${name}`);
  return directory;
}

function assertThemeTokens(tokens, label) {
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens)) throw new Error(`Invalid ${label} token map`);
  for (const [name, raw] of Object.entries(tokens)) {
    if (!/^--[A-Za-z0-9_-]{1,120}$/.test(name)) throw new Error(`Invalid CSS token name: ${name}`);
    if (typeof raw !== "string" && !(typeof raw === "number" && Number.isFinite(raw)))
      throw new Error(`Invalid CSS token value: ${name}`);
    const value = String(raw);
    if (!value || value.length > 512 || /[;{}<>\\\u0000-\u001f\u007f]/.test(value) ||
        /(?:url|expression)\s*\(|@import|javascript\s*:/i.test(value))
      throw new Error(`Unsafe CSS token value: ${name}`);
  }
}

function getByPath(ctx, path) {
  if (path === ".") return ctx;
  const parts = String(path).trim().split(".");
  let cur = ctx;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null || !Object.hasOwn(Object(cur), parts[i])) return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

/**
 * 轻量高性能模板渲染器（支持循环、条件、插槽、转义/原始输出）
 */
export function renderTemplate(template, context, slots = {}, helpers = {}) {
  let out = String(template);

  // 1. 替换命名插槽 {{slot:name}}
  out = out.replace(/\{\{\{\s*slot:([A-Za-z0-9_-]+)\s*\}\}\}/g, (_, name) => slots[name] ?? "");
  out = out.replace(/\{\{\s*slot:([A-Za-z0-9_-]+)\s*\}\}/g, (_, name) => {
    return slots[name] ?? "";
  });

  // 2. Parse each blocks with balanced boundaries so nested data arrays work.
  out = expandEachBlocks(out, context, slots, helpers);

  // 3. Resolve conditional blocks by balanced boundaries so nested `if` / `unless`
  // blocks keep their own `else` and closing markers.
  out = expandIfBlocks(out, context, slots, helpers);
  out = expandUnlessBlocks(out, context, slots, helpers);

  const invokeHelper = (name, source) => {
    const helper = helpers[name];
    if (typeof helper !== "function") throw new Error(`Theme helper is not registered: ${name}`);
    const tokens = String(source || "").match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s]+/g) || [];
    const values = tokens.map((token) => {
      if (token.startsWith('"')) {
        try { return JSON.parse(token); } catch { throw new Error(`Invalid quoted argument for theme helper: ${name}`); }
      }
      if (token.startsWith("'")) return token.slice(1, -1).replace(/\\(['\\])/g, "$1");
      if (token === "true") return true;
      if (token === "false") return false;
      if (token === "null") return null;
      if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(token)) return Number(token);
      return getByPath(context, token);
    });
    const value = helper(...values, { context, escapeHtml });
    if (value && typeof value.then === "function") throw new Error(`Theme helper must be synchronous: ${name}`);
    return value == null ? "" : String(value);
  };

  // Helpers are trusted theme code. Double braces escape their result; triple
  // braces are the explicit opt-in for a helper that returns markup.
  out = out.replace(/\{\{\{\s*helper:([A-Za-z][A-Za-z0-9_-]*)(?:\s+([^{}]*?))?\s*\}\}\}/g,
    (_, name, args = "") => invokeHelper(name, args));
  out = out.replace(/\{\{\s*helper:([A-Za-z][A-Za-z0-9_-]*)(?:\s+([^{}]*?))?\s*\}\}/g,
    (_, name, args = "") => escapeHtml(invokeHelper(name, args)));

  // 4. 原始 HTML {{{expr}}}
  out = out.replace(/\{\{\{\s*([@A-Za-z0-9_.-]+)\s*\}\}\}/g, (_, expr) => {
    const val = getByPath(context, expr);
    return val == null ? "" : String(val);
  });

  // 5. 安全转义 {{expr}}
  out = out.replace(/\{\{\s*([@A-Za-z0-9_.-]+)\s*\}\}/g, (_, expr) => {
    const val = getByPath(context, expr);
    return val == null ? "" : escapeHtml(val);
  });

  return out;
}

function expandIfBlocks(source, context, slots, helpers) {
  let remaining = String(source);
  let output = "";
  const token = /\{\{#if\s+([@A-Za-z0-9_.-]+)\s*\}\}|\{\{else\}\}|\{\{\/if\}\}/g;

  while (true) {
    token.lastIndex = 0;
    const opening = token.exec(remaining);
    if (!opening || !opening[1]) return output + remaining;

    output += remaining.slice(0, opening.index);
    const bodyStart = token.lastIndex;
    let depth = 1;
    let elseStart = -1;
    let elseEnd = -1;
    let closeStart = -1;
    let closeEnd = -1;
    let match;

    while ((match = token.exec(remaining))) {
      if (match[1]) {
        depth++;
      } else if (match[0] === "{{else}}" && depth === 1 && elseStart < 0) {
        elseStart = match.index;
        elseEnd = token.lastIndex;
      } else if (match[0] === "{{/if}}") {
        depth--;
        if (depth === 0) {
          closeStart = match.index;
          closeEnd = token.lastIndex;
          break;
        }
      }
    }

    if (closeStart < 0) return output + remaining.slice(opening.index);

    const truthy = remaining.slice(bodyStart, elseStart < 0 ? closeStart : elseStart);
    const falsy = elseStart < 0 ? "" : remaining.slice(elseEnd, closeStart);
    const value = getByPath(context, opening[1]);
    const isTruthy = Array.isArray(value) ? value.length > 0 : Boolean(value);
    output += renderTemplate(isTruthy ? truthy : falsy, context, slots, helpers);
    remaining = remaining.slice(closeEnd);
  }
}

function expandUnlessBlocks(source, context, slots, helpers) {
  let remaining = String(source);
  let output = "";
  const token = /\{\{#unless\s+([@A-Za-z0-9_.-]+)\s*\}\}|\{\{else\}\}|\{\{\/unless\}\}/g;
  while (true) {
    token.lastIndex = 0;
    const opening = token.exec(remaining);
    if (!opening || !opening[1]) return output + remaining;
    output += remaining.slice(0, opening.index);
    const bodyStart = token.lastIndex;
    let depth = 1, elseStart = -1, elseEnd = -1, closeStart = -1, closeEnd = -1, match;
    while ((match = token.exec(remaining))) {
      if (match[1]) depth++;
      else if (match[0] === "{{else}}" && depth === 1 && elseStart < 0) { elseStart = match.index; elseEnd = token.lastIndex; }
      else if (match[0] === "{{/unless}}") { depth--; if (depth === 0) { closeStart = match.index; closeEnd = token.lastIndex; break; } }
    }
    if (closeStart < 0) return output + remaining.slice(opening.index);
    const falsyBody = remaining.slice(bodyStart, elseStart < 0 ? closeStart : elseStart);
    const truthyBody = elseStart < 0 ? "" : remaining.slice(elseEnd, closeStart);
    const value = getByPath(context, opening[1]);
    const isTruthy = Array.isArray(value) ? value.length > 0 : Boolean(value);
    output += renderTemplate(isTruthy ? truthyBody : falsyBody, context, slots, helpers);
    remaining = remaining.slice(closeEnd);
  }
}

function expandEachBlocks(source, context, slots, helpers) {
  let remaining = String(source);
  let output = "";
  const open = /\{\{#each\s+([A-Za-z0-9_.-]+)\s*\}\}/g;
  const token = /\{\{#each\s+[A-Za-z0-9_.-]+\s*\}\}|\{\{\/each\}\}/g;
  while (true) {
    open.lastIndex = 0;
    const start = open.exec(remaining);
    if (!start) return output + remaining;
    token.lastIndex = start.index;
    let depth = 0;
    let close;
    let match;
    while ((match = token.exec(remaining))) {
      if (match[0].startsWith("{{#each")) depth++;
      else if (--depth === 0) { close = match; break; }
    }
    if (!close) throw new Error(`Unclosed theme template each block for ${start[1]}`);
    output += remaining.slice(0, start.index);
    const body = remaining.slice(start.index + start[0].length, close.index);
    const list = getByPath(context, start[1]);
    if (Array.isArray(list)) {
      output += list.map((item, index) => {
        const meta = { this: item, "@index": index, "@first": index === 0, "@last": index === list.length - 1 };
        const childCtx = item && typeof item === "object"
          ? { ...context, ...item, ...meta }
          : { ...context, ...meta };
        return renderTemplate(body, childCtx, slots, helpers);
      }).join("");
    }
    remaining = remaining.slice(close.index + close[0].length);
  }
}

/**
 * 加载主题链（支持 extends 子主题继承 + hooks + token 合并）
 */
export async function loadTheme(themesRoot, themeName, userTokenOverrides = {}, userDarkTokenOverrides = {}, userThemeConfig = {}) {
  const chain = [];
  const visited = new Set();
  let currentName = themeName || "canvas";

  while (currentName) {
    if (visited.has(currentName)) {
      throw new Error(`Circular theme inheritance detected: ${currentName}`);
    }
    visited.add(currentName);
    let root = resolve(themesRoot);
    let dir = resolveThemeDir(root, currentName);
    if (!(await exists(join(dir, "theme.json"))) && currentName === "canvas") {
      root = builtInThemeRoot;
      dir = resolveThemeDir(root, currentName);
    }
    const resolvedManifestPath = join(dir, "theme.json");
    if (!(await exists(resolvedManifestPath))) {
      throw new Error(`Theme "${currentName}" missing theme.json at ${resolvedManifestPath}`);
    }
    const canonicalRoot = await realpath(root);
    const canonicalDir = await realpath(dir);
    const canonicalRelative = relative(canonicalRoot, canonicalDir);
    if (canonicalRelative === ".." || canonicalRelative.startsWith(`..${sep}`) || isAbsolute(canonicalRelative))
      throw new Error(`Theme directory escapes its configured root: ${currentName}`);
    root = canonicalRoot;
    dir = canonicalDir;
    const manifestSource = await readFile(resolvedManifestPath, "utf8");
    const manifest = parseSafeJson(manifestSource, `theme ${currentName}`);
    if (manifest.extends !== undefined && manifest.extends !== null) {
      if (typeof manifest.extends !== "string" || !manifest.extends.trim()) throw new Error(`Invalid extends value in theme ${currentName}`);
      resolveThemeDir(root, manifest.extends);
    }
    let hooks = {};
    let hooksSource = "";
    let themeRegister = null;
    const hooksPath = join(dir, "theme.hooks.js");
    if (await exists(hooksPath)) {
      hooksSource = await readFile(hooksPath, "utf8");
      const hooksInfo = await stat(hooksPath);
      const hookUrl = pathToFileURL(hooksPath);
      hookUrl.searchParams.set("edgepress-modified", `${hooksInfo.mtimeMs}-${hooksInfo.size}`);
      const mod = await import(hookUrl.href);
      hooks = mod.default || mod;
      themeRegister = mod.register || hooks.register || null;
    }
    const componentModules = [];
    for (const componentDirectory of ["components"]) {
      const moduleDir = join(dir, componentDirectory);
      if (!(await exists(moduleDir))) continue;
      for (const entry of await readdir(moduleDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
        const componentPath = join(moduleDir, entry.name);
        const componentSource = await readFile(componentPath, "utf8");
        const componentStat = await stat(componentPath);
        const componentUrl = pathToFileURL(componentPath);
        componentUrl.searchParams.set("edgepress-modified", `${componentStat.mtimeMs}-${componentStat.size}`);
        const componentModule = await import(componentUrl.href);
        const register = componentModule.register || componentModule.default?.register;
        if (typeof register !== "function") throw new Error(`Theme module ${currentName}/${componentDirectory}/${entry.name} must export register(api, options)`);
        componentModules.push({ name: `${componentDirectory}/${entry.name}`, register, source: componentSource });
      }
    }
    chain.push({ name: currentName, dir, manifest, hooks, themeRegister, componentModules, stamp: `${manifestSource}\0${hooksSource}\0${componentModules.map((component) => component.name + component.source).join("\0")}` });
    currentName = manifest.extends || null;
  }

  // 合并调色板与空间预设：父主题 < 子主题 < site.config.js 用户配置
  const mergedPalette = {};
  const mergedSpatialInput = {};
  for (let i = chain.length - 1; i >= 0; i--) {
    if (chain[i].manifest.palette && typeof chain[i].manifest.palette === "object") Object.assign(mergedPalette, chain[i].manifest.palette);
    if (chain[i].manifest.spatial && typeof chain[i].manifest.spatial === "object") Object.assign(mergedSpatialInput, chain[i].manifest.spatial);
  }
  if (userThemeConfig?.primaryColor) mergedPalette.seed = userThemeConfig.primaryColor;
  if (userThemeConfig?.palette && typeof userThemeConfig.palette === "object") Object.assign(mergedPalette, userThemeConfig.palette);
  if (userThemeConfig?.spatial && typeof userThemeConfig.spatial === "object") Object.assign(mergedSpatialInput, userThemeConfig.spatial);
  const resolvedSpatial = resolveSpatialConfig(mergedSpatialInput);

  // 合并 CSS Tokens：单主色无障碍自动派生 < 空间预设变量 < 主题显式 tokens < 用户覆盖
  const mergedTokens = {};
  const mergedDarkTokens = {};
  if (mergedPalette.seed || mergedPalette.primary) {
    const derived = deriveAccessibleThemeTokens(mergedPalette);
    Object.assign(mergedTokens, derived.tokens);
    Object.assign(mergedDarkTokens, derived.darkTokens);
  }
  mergedTokens["--ep-3d-perspective"] ||= `${resolvedSpatial.perspective}px`;
  mergedTokens["--ep-3d-tilt-max"] ||= `${resolvedSpatial.tiltMax}deg`;
  mergedTokens["--ep-3d-depth-scale"] ||= String(resolvedSpatial.depthScale);
  mergedTokens["--ep-motion-duration"] ||= typeof resolvedSpatial.motionDuration === "number" ? `${resolvedSpatial.motionDuration}ms` : resolvedSpatial.motionDuration;
  mergedTokens["--ep-motion-ease"] ||= resolvedSpatial.motionEase;

  const markdownBlocks = {};
  const themeDefaults = {};
  for (let i = chain.length - 1; i >= 0; i--) {
    Object.assign(mergedTokens, chain[i].manifest.tokens || {});
    Object.assign(mergedDarkTokens, chain[i].manifest.darkTokens || {});
    Object.assign(markdownBlocks, chain[i].manifest.markdownBlocks || {});
    Object.assign(themeDefaults, chain[i].manifest.defaults || {});
  }
  const design = resolveCanvasDesign(userThemeConfig?.design ?? themeDefaults.design ?? {});
  const themeConfig = { ...themeDefaults, ...(userThemeConfig || {}), palette: mergedPalette, spatial: resolvedSpatial, design };
  Object.assign(mergedTokens, canvasDesignTokenEntries(design));
  if (!(mergedPalette.seed || mergedPalette.primary) || userThemeConfig?.design) {
    Object.assign(mergedDarkTokens, canvasDesignDarkTokenEntries(design));
  }
  Object.assign(mergedDarkTokens, userDarkTokenOverrides || {});
  for (const [name, definition] of Object.entries(markdownBlocks)) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(name) || !definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new Error(`Invalid Markdown block registration: ${name}`);
    }
    if (definition.tag !== undefined && !/^[a-z][a-z0-9-]{0,20}$/.test(definition.tag)) throw new Error(`Invalid Markdown block tag: ${name}`);
    if (definition.className !== undefined && (typeof definition.className !== "string" || !/^[A-Za-z_][A-Za-z0-9_ -]{0,120}$/.test(definition.className))) {
      throw new Error(`Invalid Markdown block className: ${name}`);
    }
    if (definition.template !== undefined) {
      if (definition.template !== `blocks/${name}.html`) throw new Error(`Theme block ${name} must use blocks/${name}.html`);
      if (!(await resolveThemeFile(definition.template))) throw new Error(`Theme block template not found: ${definition.template}`);
    }
  }
  Object.assign(mergedTokens, userTokenOverrides || {});
  assertThemeTokens(mergedTokens, "light theme");
  assertThemeTokens(mergedDarkTokens, "dark theme");

  const partialCache = new Map();
  const layoutCache = new Map();
  const blockTemplates = new Map();
  const localeCache = new Map();
  const blockStamp = createHash("sha256");

  async function resolveThemeFile(relPath) {
    const portablePath = typeof relPath === "string" && sep === "\\" ? relPath.replace(/\\/g, "/") : relPath;
    if (typeof portablePath !== "string" || !portablePath || isAbsolute(portablePath) || portablePath.includes("\\") ||
        portablePath.split("/").some((part) => !part || part === "." || part === "..")) {
      throw new Error(`Invalid theme-relative path: ${relPath}`);
    }
    for (const layer of chain) {
      const full = resolve(layer.dir, ...portablePath.split("/"));
      const lexicalRelative = relative(layer.dir, full);
      if (lexicalRelative === ".." || lexicalRelative.startsWith(`..${sep}`) || isAbsolute(lexicalRelative)) {
        throw new Error(`Theme file escapes its directory: ${portablePath}`);
      }
      if (!(await exists(full))) continue;
      const canonical = await realpath(full);
      const canonicalRelative = relative(layer.dir, canonical);
      if (canonicalRelative === ".." || canonicalRelative.startsWith(`..${sep}`) || isAbsolute(canonicalRelative)) {
        throw new Error(`Theme file escapes its directory through a symlink: ${portablePath}`);
      }
      return canonical;
    }
    return null;
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    const blocksDir = join(chain[i].dir, "blocks");
    if (!(await exists(blocksDir))) continue;
    for (const entry of await readdir(blocksDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
      const name = entry.name.slice(0, -5);
      if (!/^[a-z][a-z0-9-]{0,40}$/.test(name)) throw new Error(`Invalid theme block filename: ${entry.name}`);
      const template = await readFile(join(blocksDir, entry.name), "utf8");
      blockTemplates.set(name, template);
      blockStamp.update(name).update("\0").update(template);
      markdownBlocks[name] ||= { template: `blocks/${entry.name}` };
    }
  }

  async function loadLocale(language) {
    const key = String(language || "en").toLowerCase();
    if (!/^[a-z0-9]{2,8}(?:-[a-z0-9]{2,8}){0,5}$/.test(key)) throw new Error(`Invalid theme locale: ${key}`);
    if (localeCache.has(key)) return localeCache.get(key);
    const merged = {};
    for (let i = chain.length - 1; i >= 0; i--) {
      const file = join(chain[i].dir, "locales", `${key}.json`);
      if (await exists(file)) Object.assign(merged, parseSafeJson(await readFile(file, "utf8"), `theme locale ${key}`));
    }
    localeCache.set(key, merged);
    return merged;
  }

  async function expandPartials(source, depth = 0) {
    if (depth > 8) throw new Error("Theme partial nesting exceeded max depth (8)");
    const matches = [...source.matchAll(/\{\{>\s*([A-Za-z0-9_/-]+)\s*\}\}/g)];
    if (!matches.length) return source;
    let out = source;
    for (const m of matches) {
      const name = m[1];
      let content = partialCache.get(name);
      if (content === undefined) {
        const file = await resolveThemeFile(join("layouts", "partials", `${name}.html`));
        if (!file) throw new Error(`Theme partial not found: ${name}`);
        content = await readFile(file, "utf8");
        partialCache.set(name, content);
      }
      out = out.replace(m[0], await expandPartials(content, depth + 1));
    }
    return out;
  }

  async function getLayout(layoutName = "base") {
    if (layoutCache.has(layoutName)) return layoutCache.get(layoutName);
    const file = await resolveThemeFile(join("layouts", `${layoutName}.html`));
    if (!file) throw new Error(`Theme layout not found: ${layoutName}`);
    const raw = await readFile(file, "utf8");
    const expanded = await expandPartials(raw);
    layoutCache.set(layoutName, expanded);
    return expanded;
  }

  // 收集主题链中的全部静态资源（子主题同名文件覆盖父主题）
  async function collectThemeAssets() {
    const assetMap = new Map();
    const visit = async (directory, prefix, layerDir) => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const relativeName = prefix ? `${prefix}/${entry.name}` : entry.name;
        const fullPath = join(directory, entry.name);
        if (entry.isDirectory()) await visit(fullPath, relativeName, layerDir);
        else if (entry.isFile()) assetMap.set(relativeName, join(layerDir, "assets", ...relativeName.split("/")));
      }
    };
    for (let i = chain.length - 1; i >= 0; i--) {
      const assetsDir = join(chain[i].dir, "assets");
      if (!(await exists(assetsDir))) continue;
      await visit(assetsDir, "", chain[i].dir);
    }
    return assetMap;
  }

  // 生成零代码 Token 覆盖样式片段
  const tokenEntries = Object.entries(mergedTokens);
  const darkTokenDeclarations = Object.entries(mergedDarkTokens).map(([k, v]) => `${k}:${v}`).join(";");
  const tokenStyleTag = tokenEntries.length
    ? `<style id="ep-theme-tokens">:root{${tokenEntries.map(([k, v]) => `${k}:${v}`).join(";")}}${darkTokenDeclarations ? `html[data-theme-mode="dark"]{${darkTokenDeclarations}}@media(prefers-color-scheme:dark){:root:not([data-theme-mode]){${darkTokenDeclarations}}}` : ""}</style>`
    : "";

  // 聚合所有层级的 hooks（子主题优先）
  const activeHooks = chain.map((c) => c.hooks).filter(Boolean);
  const helpers = {};
  for (let i = activeHooks.length - 1; i >= 0; i--) {
    const declared = activeHooks[i].helpers;
    if (declared && typeof declared === "object") Object.assign(helpers, declared);
  }
  helpers.t = (key, options = {}) => {
    const locale = String(options.context?.page?.lang || options.context?.site?.language || "en").toLowerCase();
    const value = options.context?.themeLocale?.[String(key)] ?? String(key);
    return String(value);
  };
  helpers.json = (value) => JSON.stringify(value ?? null).replace(/[<>&\u2028\u2029]/g, (char) => ({
    "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029",
  })[char]);

  async function runHook(name, context) {
    for (let i = activeHooks.length - 1; i >= 0; i--) {
      const hook = activeHooks[i][name];
      if (typeof hook === "function") await hook(context);
    }
  }

  const highlighter = activeHooks.find((hooks) => typeof hooks.highlight === "function")?.highlight;
  const stamp = createHash("sha256").update(chain.map((layer) => layer.stamp).join("\0")).update(blockStamp.digest("hex")).update(JSON.stringify(themeConfig)).digest("hex");

  return {
    name: chain[0].name,
    chain: chain.map((c) => c.name),
    manifest: chain[0].manifest,
    config: themeConfig,
    design,
    resolveDesign: resolveCanvasDesign,
    designStyle: canvasDesignStyle,
    tokens: mergedTokens,
    darkTokens: mergedDarkTokens,
    markdownBlocks,
    palette: mergedPalette,
    spatial: resolvedSpatial,
    stamp,
    helpers,
    async registerComponents(api) {
      for (let i = chain.length - 1; i >= 0; i--) {
        if (typeof chain[i].themeRegister === "function") await chain[i].themeRegister(api, themeConfig);
        for (const component of chain[i].componentModules) await component.register(api, themeConfig);
      }
    },
    highlightCode: highlighter,
    runHook,
    tokenStyleTag,
    getLayout,
    async hasLayout(name) { return Boolean(await resolveThemeFile(join("layouts", `${name}.html`))); },
    collectThemeAssets,
    hasBlock(name) { return blockTemplates.has(name); },
    async locale(language) { return loadLocale(language); },
    renderMarkdownBlock(name, context) {
      const template = blockTemplates.get(name);
      if (template === undefined) return null;
      return renderTemplate(template, { ...context.attrs, ...context, theme: themeConfig }, context.slots || {}, helpers);
    },
    async render(layoutName, context) {
      const tpl = await getLayout(layoutName);
      const themeLocale = await loadLocale(context.page?.lang || context.site?.language || "en");
      const slots = {};
      Object.assign(slots, context.templateSlots || {});
      for (let i = activeHooks.length - 1; i >= 0; i--) {
        if (typeof activeHooks[i].provideSlots === "function") {
          Object.assign(slots, (await activeHooks[i].provideSlots(context)) || {});
        }
      }
      const hasSidebar = Boolean(String(slots.sidebar ?? "").replace(/<!--[\s\S]*?-->/g, "").trim());
      const page = context.page && { ...context.page, hasSidebar };
      let html = renderTemplate(tpl, { ...context, ...(page ? { page } : {}), theme: themeConfig, themeLocale, themeTokensStyle: tokenStyleTag }, slots, helpers);
      for (let i = activeHooks.length - 1; i >= 0; i--) {
        if (typeof activeHooks[i].transformHtml === "function") {
          html = await activeHooks[i].transformHtml(html, context);
        }
      }
      return html;
    }
  };
}
