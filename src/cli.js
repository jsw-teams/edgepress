#!/usr/bin/env node
/**
 * EdgePress v2 零依赖小白极简 CLI
 * 命令：d | dev | build | serve | new <post|page> <title> | theme <list|create> | clean | doctor | bench
 */
import { mkdir, readdir, writeFile, rm, readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve, join, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { watch as watchFs } from "node:fs";
import { buildSite } from "./build.js";
import { startStaticServer } from "./server.js";
import { startEditorServer } from "./editor/server.js";
import { parseFrontmatter } from "./content.js";

const [, , rawCommand = "help", ...rawArgs] = process.argv;
const cmd = rawCommand === "--version" || rawCommand === "-v" ? "version" : rawCommand === "--help" || rawCommand === "-h" ? "help" : rawCommand;
const { values: options, positionals: args } = parseArgs({
  args: rawArgs,
  options: {
    path: { type: "string" }, slug: { type: "string" }, replace: { type: "boolean" },
    force: { type: "boolean", short: "f" }, deploy: { type: "boolean", short: "d" },
    watch: { type: "boolean", short: "w" }, blank: { type: "boolean" },
    port: { type: "string", short: "p" }, file: { type: "string" }, input: { type: "string" },
    mode: { type: "string" }, commit: { type: "boolean" }, help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" }
  },
  allowPositionals: true,
  strict: false
});
const { version: edgepressVersion } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

async function loadConfig() {
  const cfgPath = resolve(process.cwd(), "site.config.js");
  const mod = await import(pathToFileURL(cfgPath).href);
  return mod.default || mod;
}

function toSlug(title) {
  return (
    String(title || "untitled")
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-")
      .slice(0, 48) || "untitled"
  );
}

async function cmdBuild({ force = false } = {}) {
  const config = await loadConfig();
  const buildConfig = force ? { ...config, build: { ...config.build, incremental: false } } : config;
  const res = await buildSite(buildConfig);
  console.log(`构建完成 (${res.durationMs} ms)`);
  console.log(`主题: ${res.theme} (${res.themeChain.join(" -> ")})`);
  console.log(`文章: ${res.postsCount}，页面: ${res.pagesCount}`);
  console.log(`输出目录: ${res.outputDir}`);
  return { config, res };
}

async function cmdServe(rebuild) {
  const config = await loadConfig();
  if (rebuild) {
    const res = await buildSite(config);
    console.log(`初始构建完成 (${res.durationMs} ms)`);
  }
  const srv = await startStaticServer(resolve(process.cwd(), config.build?.outputDir || "dist"), {
    host: process.env.HOST || config.server?.host || "127.0.0.1",
    port: Number(options.port || process.env.PORT || config.server?.port || 8787),
    cacheMaxBytes: config.server?.cacheMaxBytes
  });
  console.log(`EdgePress 静态服务已启动 -> http://${srv.host}:${srv.port}/`);
  const stop = async () => {
    await srv.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

async function cmdStudio() {
  const config = await loadConfig();
  const srv = await startEditorServer(config, {
    cwd: process.cwd(),
    host: process.env.HOST || config.editor?.host || "127.0.0.1",
    port: Number(options.port || process.env.PORT || config.editor?.port || 8788)
  });
  console.log(`EdgePress 本地预览已启动 -> http://${srv.host}:${srv.port}/`);
  console.log(`编辑器入口 -> http://${srv.host}:${srv.port}/__edgepress/edit`);
  console.log(`指定页面示例 -> http://${srv.host}:${srv.port}/__edgepress/edit?file=pages%2Fabout.md`);
  const stop = async () => {
    await srv.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

async function cmdAgent() {
  const action = args[0] || "help";
  if (!["capabilities", "context", "apply"].includes(action)) {
    console.error("Usage: edgepress agent <capabilities|context|apply> [--file <pages/name.md>] [--input <operations.json>] [--mode validate|preview|commit]");
    process.exitCode = 1; return;
  }
  const config = await loadConfig();
  const srv = await startEditorServer(config, { cwd: process.cwd(), host: "127.0.0.1", port: 0 });
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    if (action === "capabilities") {
      const response = await fetch(`${base}/__edgepress/api/agent/capabilities`);
      console.log(JSON.stringify(await response.json(), null, 2));
      return;
    }
    if (action === "context") {
      const file = options.file || args[1];
      if (!file) throw new Error("Provide --file pages/name.md or posts/name.md");
      const response = await fetch(`${base}/__edgepress/api/agent/context?file=${encodeURIComponent(file)}`);
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || `Context request failed (${response.status})`);
      console.log(JSON.stringify(value, null, 2));
      return;
    }
    let source;
    if (options.input) {
      const inputFile = resolve(process.cwd(), options.input);
      const root = resolve(process.cwd()) + (process.platform === "win32" ? "\\" : "/");
      if (!inputFile.startsWith(root)) throw new Error("The agent operation file must stay inside the project");
      source = await readFile(inputFile, "utf8");
    } else if (!process.stdin.isTTY) {
      const chunks = []; for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk)); source = Buffer.concat(chunks).toString("utf8");
    } else throw new Error("Provide --input operations.json or pipe an operation request to stdin");
    const payload = JSON.parse(source);
    if (options.mode) payload.mode = options.mode;
    else if (options.commit) payload.mode = "commit";
    const response = await fetch(`${base}/__edgepress/api/agent/operations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const value = await response.json();
    if (!response.ok) throw new Error(`${value.error || "Agent operation failed"}${value.revision ? ` (current revision ${value.revision})` : ""}`);
    console.log(JSON.stringify(value, null, 2));
  } finally { await srv.close(); }
}

async function cmdDeploy() {
  const config = await loadConfig();
  const command = config.deploy?.command;
  if (
    !Array.isArray(command) ||
    command.length === 0 ||
    typeof command[0] !== "string" ||
    command[0].trim() === "" ||
    command.some((part) => typeof part !== "string" || part.includes("\0"))
  ) {
    console.error("未配置站点部署命令。请在 site.config.js 中设置非空的 deploy.command 参数数组。");
    process.exitCode = 1;
    return;
  }

  console.log("正在运行 site.config.js 中配置的部署命令……");
  const [executable, ...args] = command;
  const exitCode = await new Promise((resolveExit) => {
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      resolveExit(code);
    };

    let child;
    try {
      child = spawn(executable, args, {
        cwd: process.cwd(),
        stdio: "inherit",
        shell: false,
        windowsHide: true
      });
    } catch {
      console.error("无法启动站点配置的部署命令。");
      finish(1);
      return;
    }

    child.once("error", () => {
      console.error("无法启动站点配置的部署命令。");
      finish(1);
    });
    child.once("close", (code, signal) => {
      if (signal) {
        console.error("站点配置的部署命令被信号终止。");
        finish(1);
        return;
      }
      finish(Number.isInteger(code) ? code : 1);
    });
  });

  if (exitCode === 0) console.log("站点配置的部署命令已完成。");
  else console.error(`站点配置的部署命令退出，状态码 ${exitCode}。`);
  process.exitCode = exitCode;
}

async function cmdNew() {
  const kind = args[0] === "page" || args[0] === "post" ? args[0] : "post";
  const titleParts = args[0] === "page" || args[0] === "post" ? args.slice(1) : args;
  const title = titleParts.join(" ").trim();
  if (!title) {
    console.error("用法: edgepress new [post|page] <标题> [--path <路径>] [--slug <slug>] [--replace]");
    process.exitCode = 1;
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const dir = resolve(process.cwd(), "content", kind === "post" ? "posts" : "pages");
  const slug = String(options.slug || (kind === "post" ? `${today}-${toSlug(title)}` : toSlug(title))).trim();
  let file = options.path ? resolve(dir, options.path) : join(dir, slug);
  if (extname(file).toLowerCase() !== ".md") file += ".md";
  const pathFromKind = relative(dir, file);
  if (!pathFromKind || pathFromKind === ".." || pathFromKind.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || resolve(file) === resolve(dir)) {
    console.error("文章路径必须位于对应的 content/posts 或 content/pages 目录内。");
    process.exitCode = 1;
    return;
  }
  try {
    await stat(file);
    if (!options.replace) {
      console.error(`文件已存在：${file}。使用 --replace 才会覆盖。`);
      process.exitCode = 1;
      return;
    }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  await mkdir(dirname(file), { recursive: true });
  const content = `---
title: ${JSON.stringify(title)}
date: "${today}"
layout: ${kind}
---

`;
  await writeFile(file, content, "utf8");
  console.log(`已创建 ${kind}: ${file}`);
}

async function cmdInit() {
  const root = resolve(process.cwd());
  const configFile = join(root, "site.config.js");
  try {
    await stat(configFile);
    console.error("当前目录已有 site.config.js，未覆盖现有项目。");
    process.exitCode = 1;
    return;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  await Promise.all([
    mkdir(join(root, "content", "posts"), { recursive: true }),
    mkdir(join(root, "content", "pages"), { recursive: true }),
    mkdir(join(root, "content", "components"), { recursive: true }),
    mkdir(join(root, "static"), { recursive: true }),
    mkdir(join(root, "themes"), { recursive: true })
  ]);
  await writeFile(configFile, `export default {\n  site: {\n    title: "${String(args[0] || "New EdgePress site").replace(/[\\"\r\n]/g, " ").trim()}",\n    url: "",\n    language: "en"\n  },\n  theme: { name: "default" },\n  build: { outputDir: "dist", staticDir: "static" }\n};\n`, "utf8");
  console.log(`已初始化 EdgePress 项目：${root}`);
  console.log("下一步：edgepress new page Home --slug index；edgepress s");
}

async function cmdList() {
  const root = resolve(process.cwd(), "content");
  for (const kind of ["pages", "posts"]) {
    let files = [];
    try { files = await readdir(join(root, kind), { withFileTypes: true }); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    const records = [];
    for (const entry of files) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".md")) continue;
      const file = join(root, kind, entry.name);
      const raw = await readFile(file, "utf8");
      const { data } = parseFrontmatter(raw);
      records.push({ title: data.title || entry.name.replace(/\.md$/i, ""), date: data.date || "", file: relative(process.cwd(), file) });
    }
    console.log(`${kind === "pages" ? "Pages" : "Posts"} (${records.length})`);
    for (const record of records) console.log(`  ${record.date ? `${record.date}  ` : ""}${record.title}  ${record.file}`);
  }
}

async function cmdGenerate() {
  const config = await loadConfig();
  const buildConfig = options.force ? { ...config, build: { ...config.build, incremental: false } } : config;
  const initial = await buildSite(buildConfig);
  console.log(`构建完成 (${initial.durationMs} ms)`);
  console.log(`输出目录: ${initial.outputDir}`);
  if (options.deploy) await cmdDeploy();
  if (options.watch) await watchProject(config);
  else {
    console.log(`主题: ${initial.theme} (${initial.themeChain.join(" -> ")})`);
    console.log(`文章: ${initial.postsCount}，页面: ${initial.pagesCount}`);
  }
  const result = { config, res: initial };
  return result;
}

async function watchProject(initialConfig) {
  const cwd = process.cwd();
  const roots = [
    resolve(cwd, initialConfig.build?.contentDir || "content"),
    resolve(cwd, initialConfig.build?.themesDir || "themes"),
    initialConfig.build?.staticDir ? resolve(cwd, initialConfig.build.staticDir) : "",
    initialConfig.build?.assetsDir ? resolve(cwd, initialConfig.build.assetsDir) : ""
  ].filter(Boolean);
  const ignored = new Set([resolve(cwd, initialConfig.build?.outputDir || "dist"), resolve(cwd, initialConfig.build?.cacheDir || ".edgepress")]);
  const watchers = new Map();
  let timer = null;
  let building = false;
  let rerun = false;
  const close = () => { for (const watcher of watchers.values()) watcher.close(); watchers.clear(); };
  const registerTree = async (directory) => {
    if (ignored.has(directory) || watchers.has(directory)) return;
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === "ENOENT") return; throw error; }
    try {
      const watcher = watchFs(directory, { persistent: true }, (event, filename) => {
        const name = filename?.toString() || "";
        if (name === "dist" || name === ".edgepress" || name === "node_modules" || name === ".git") return;
        schedule();
      });
      watchers.set(directory, watcher);
    } catch (error) { console.error(`无法监听目录 ${directory}: ${error.message}`); }
    for (const entry of entries) if (entry.isDirectory() && !entry.isSymbolicLink()) await registerTree(join(directory, entry.name));
  };
  const rebuild = async () => {
    if (building) { rerun = true; return; }
    building = true;
    try {
      const config = await loadConfig();
      const result = await buildSite(config);
      console.log(`\n构建完成 (${result.durationMs} ms)`);
      console.log(`输出目录: ${result.outputDir}`);
      if (options.deploy) await cmdDeploy();
      await registerAll();
    } catch (error) { console.error(`构建失败: ${error.stack || error.message}`); }
    finally {
      building = false;
      if (rerun) { rerun = false; schedule(); }
    }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(rebuild, 180); };
  const registerAll = async () => {
    close();
    for (const root of roots) await registerTree(root);
    const configFile = resolve(cwd, "site.config.js");
    try { watchers.set(configFile, watchFs(configFile, { persistent: true }, schedule)); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  };
  await registerAll();
  console.log("监听内容、主题、站点资源和配置；按 Ctrl+C 停止。");
  await new Promise((resolveStop) => {
    const stop = () => { clearTimeout(timer); close(); process.off("SIGINT", stop); process.off("SIGTERM", stop); resolveStop(); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}

async function cmdTheme() {
  const sub = args[0] || "list";
  const themesDir = resolve(process.cwd(), "themes");
  if (sub === "list") {
    let entries = [];
    try { entries = await readdir(themesDir, { withFileTypes: true }); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    console.log("已安装主题:");
    for (const e of entries) if (e.isDirectory()) console.log(`  - ${e.name}`);
    return;
  }
  if (sub === "create") {
    const name = args[1];
    if (!name || !/^[a-z0-9-]+$/.test(name)) {
      console.error("请提供小写字母/数字/短横线组成的主题名，例如: edgepress theme create my-theme");
      process.exitCode = 1;
      return;
    }
    const blank = Boolean(options.blank);
    const target = join(themesDir, name);
    try {
      await stat(target);
      console.error(`主题目录已存在：${target}`);
      process.exitCode = 1;
      return;
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    await mkdir(join(target, "assets"), { recursive: true });
    await mkdir(join(target, "layouts", "partials"), { recursive: true });
    const manifest = blank
      ? { name, version: "1.0.0", description: "Custom EdgePress theme" }
      : {
          name,
          version: "1.0.0",
          extends: "default",
          description: "Custom theme extending EdgePress default",
          tokens: {
            "--ep-color-brand": "#0f766e",
            "--ep-color-brand-hover": "#115e59",
            "--ep-color-accent": "#b45b3e"
          }
        };
    await writeFile(join(target, "theme.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
    await writeFile(join(target, "assets", "custom.css"), `/* ${name} theme styles */\n`, "utf8");
    await writeFile(join(target, "theme.hooks.js"), `export default {\n  provideSlots() {\n    return {};\n  }\n};\n`, "utf8");
    console.log(`已创建主题脚手架 themes/${name}/ (${blank ? "独立主题" : "继承 default"})`);
    console.log(`在 site.config.js 中将 theme.name 设为 "${name}"。`);
  }
}

async function cmdExtension() {
  if (args[0] !== "create") {
    console.error("用法: edgepress extension create <name>");
    process.exitCode = 1;
    return;
  }
  const name = args[1];
  if (!name || !/^[a-z][a-z0-9-]{0,39}$/.test(name)) {
    console.error("扩展名须以小写字母开头，只能包含小写字母、数字和短横线。");
    process.exitCode = 1;
    return;
  }
  const directory = resolve(process.cwd(), "extensions");
  const file = join(directory, `${name}.js`);
  try {
    await stat(file);
    console.error(`扩展文件已存在：${file}`);
    process.exitCode = 1;
    return;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  await mkdir(directory, { recursive: true });
  const elementType = `x-${name}`;
  await writeFile(file, `export function registerEdgePress({ registerElementType }) {\n  return registerElementType("${elementType}", ({ attributes, props, children, escapeHtml }) => {\n    const label = escapeHtml(props.text || "");\n    return \`<aside \${attributes}>\${label}\${children}</aside>\`;\n  });\n}\n`, "utf8");
  console.log(`已创建项目扩展：${relative(process.cwd(), file)}`);
  console.log(`将 "./${relative(process.cwd(), file).replace(/\\/g, "/")}" 加入 site.extensions，然后在 content/*.blocks.json 中使用 type: "${elementType}"。`);
}

async function cmdBench() {
  const config = await loadConfig();
  const cold = await buildSite({ ...config, build: { ...config.build, incremental: false } });
  const warm = await buildSite({ ...config, build: { ...config.build, incremental: true } });
  const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
  console.log("=== EdgePress build performance ===");
  console.log(`Full build: ${cold.durationMs} ms`);
  console.log(`Incremental build: ${warm.durationMs} ms`);
  console.log(`Process RSS: ${memMb} MB`);
}

function printHelp() {
  console.log(`EdgePress ${edgepressVersion} — Markdown static site builder\n\nProject commands:\n  edgepress init [site-title]          Create project folders and site.config.js\n  edgepress new [post|page] <title>    Create Markdown content\n  edgepress list                       List pages and posts\n  edgepress generate [--force] [--deploy]\n                                       Build static output; aliases: build\n  edgepress server [--port <port>]     Open local preview; edit at /__edgepress/edit\n  edgepress s                          Alias for the local preview server\n  edgepress serve [--port <port>]      Serve generated dist/ files\n  edgepress dev                        Build and serve generated dist/\n  edgepress deploy                     Run site.config.js deploy command; alias: d\n  edgepress clean                      Remove dist/ and .edgepress/\n  edgepress version                    Show package and Node versions\n\nContent options:\n  --path <path> --slug <slug> --replace\nTheme commands:\n  edgepress theme list\n  edgepress theme create <name> [--blank]\n\nUse edgepress <command> --help for command options.`);
  console.log("\nMore commands:\n  edgepress agent <capabilities|context|apply>  Read or edit project content as an agent\n  edgepress extension create <name>             Scaffold trusted custom element code");
}

function printCommandHelp(command) {
  const help = {
    init: "edgepress init [site-title]",
    new: "edgepress new [post|page] <title> [--path <path>] [--slug <slug>] [--replace]",
    list: "edgepress list",
    build: "edgepress build [--force]",
    generate: "edgepress generate [--force] [--deploy] [--watch]",
    serve: "edgepress serve [--port <port>]",
    server: "edgepress server [--port <port>]",
    dev: "edgepress dev [--port <port>]",
    s: "edgepress s",
    studio: "edgepress studio",
    deploy: "edgepress deploy",
    d: "edgepress d",
    clean: "edgepress clean",
    theme: "edgepress theme <list|create> [name] [--blank]",
    extension: "edgepress extension create <name>",
    agent: "edgepress agent <capabilities|context|apply> [--file <path>] [--input <json>] [--mode validate|preview|commit]",
    doctor: "edgepress doctor",
    bench: "edgepress bench",
    version: "edgepress version"
  };
  console.log(help[command] || `edgepress ${command}`);
}

/*
 * The command parser is intentionally shared so documented options behave
 * consistently across npm scripts, direct CLI use and agent-driven editing.
 */
if (options.help && cmd !== "help") printCommandHelp(cmd);
else switch (cmd) {
  case "help":
    printHelp();
    break;
  case "version":
    console.log(`EdgePress ${edgepressVersion}\nNode.js ${process.version}`);
    break;
  case "init":
    await cmdInit();
    break;
  case "s":
  case "studio":
  case "editor":
    await cmdStudio();
    break;
  case "build":
  case "generate":
    await cmdGenerate();
    break;
  case "d":
  case "deploy":
    await cmdDeploy();
    break;
  case "dev":
    await cmdServe(true);
    break;
  case "serve":
    await cmdServe(false);
    break;
  case "server":
    await cmdStudio();
    break;
  case "list":
    await cmdList();
    break;
  case "new":
    await cmdNew();
    break;
  case "theme":
    await cmdTheme();
    break;
  case "extension":
    await cmdExtension();
    break;
  case "agent":
    await cmdAgent();
    break;
  case "clean":
    await rm(resolve(process.cwd(), "dist"), { recursive: true, force: true });
    await rm(resolve(process.cwd(), ".edgepress"), { recursive: true, force: true });
    console.log("已清理 dist/ 与 .edgepress/");
    break;
  case "doctor": {
    const cfg = await loadConfig();
    console.log(`Node.js: ${process.version} (OK)`);
    console.log(`站点: ${cfg.site.title}`);
    console.log(`当前主题: ${cfg.theme?.name || "default"}`);
    break;
  }
  case "bench":
    await cmdBench();
    break;
  default:
    console.error(`未知命令: ${cmd}`);
    printHelp();
    process.exitCode = 1;
}
