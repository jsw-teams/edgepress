#!/usr/bin/env node
/**
 * EdgePress v2 零依赖小白极简 CLI
 * 命令：d | dev | build | serve | new <post|page> <title> | theme <list|create> | clean | doctor | bench
 */
import { mkdir, readdir, writeFile, rm, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { buildSite } from "./build.js";
import { startStaticServer } from "./server.js";
import { startEditorServer } from "./editor/server.js";

const [, , cmd = "help", arg1, arg2, arg3] = process.argv;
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

async function cmdBuild() {
  const config = await loadConfig();
  const res = await buildSite(config);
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
    port: Number(process.env.PORT || config.server?.port || 8787),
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
    port: Number(process.env.PORT || config.editor?.port || 8788)
  });
  console.log(`EdgePress Studio 与本地实时预览已启动 -> http://${srv.host}:${srv.port}/`);
  const stop = async () => {
    await srv.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

async function cmdDeploy() {
  if (arg1 !== undefined) {
    console.error("用法: edgepress d。请在 site.config.js 中配置 deploy.command。");
    process.exitCode = 1;
    return;
  }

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
  const kind = arg1 === "page" ? "page" : "post";
  const title = arg1 === "page" || arg1 === "post" ? arg2 : arg1;
  if (!title) {
    console.log("用法: edgepress new \"我的第一篇文章\"  或  edgepress new page \"关于我\"");
    process.exit(1);
  }
  const today = new Date().toISOString().slice(0, 10);
  const slug = kind === "post" ? `${today}-${toSlug(title)}` : toSlug(title);
  const dir = resolve(process.cwd(), "content", kind === "post" ? "posts" : "pages");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${slug}.md`);
  const content = `---
title: "${title}"
date: "${today}"
category: "${kind === "post" ? "随笔" : "页面"}"
tags: [EdgePress]
summary: "在这里填写一句话摘要，将展示在首页列表与搜索结果中。"
---

## 开始写作

在这里用标准 Markdown 编写正文内容。
`;
  await writeFile(file, content, "utf8");
  console.log(`已创建 ${kind}: ${file}`);
}

async function cmdTheme() {
  const sub = arg1 || "list";
  const themesDir = resolve(process.cwd(), "themes");
  if (sub === "list") {
    const entries = await readdir(themesDir, { withFileTypes: true });
    console.log("已安装主题:");
    for (const e of entries) {
      if (e.isDirectory()) console.log(`  - ${e.name}`);
    }
    return;
  }
  if (sub === "create") {
    const name = arg2;
    if (!name || !/^[a-z0-9-]+$/.test(name)) {
      console.error("请提供小写字母/数字/短横线组成的主题名，例如: edgepress theme create my-theme");
      process.exit(1);
    }
    const blank = arg3 === "--blank";
    const target = join(themesDir, name);
    await mkdir(join(target, "assets"), { recursive: true });
    await mkdir(join(target, "layouts", "partials"), { recursive: true });

    const manifest = blank
      ? { name, version: "1.0.0", description: "Custom blank theme" }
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
    await writeFile(
      join(target, "assets", "custom.css"),
      `/* ${name} 自定义扩展样式（在 default 主题之后加载） */\n`,
      "utf8"
    );
    await writeFile(
      join(target, "theme.hooks.js"),
      `export default {\n  provideSlots() {\n    return {\n      afterHero: ""\n    };\n  }\n};\n`,
      "utf8"
    );
    console.log(`已创建主题脚手架 themes/${name}/ (${blank ? "空白模式" : "继承 default 模式"})`);
    console.log(`在 site.config.js 中将 theme.name 改为 "${name}" 即可启用。`);
  }
}

async function cmdBench() {
  const config = await loadConfig();
  const cold = await buildSite({ ...config, build: { ...config.build, incremental: false } });
  const warm = await buildSite({ ...config, build: { ...config.build, incremental: true } });
  const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
  console.log("=== EdgePress v2 零依赖构建性能自测 ===");
  console.log(`全量冷构建耗时: ${cold.durationMs} ms`);
  console.log(`增量热构建耗时: ${warm.durationMs} ms`);
  console.log(`进程总 RSS 内存: ${memMb} MB`);
}

switch (cmd) {
  case "s":
  case "studio":
  case "editor":
    await cmdStudio();
    break;
  case "build":
    await cmdBuild();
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
  case "new":
    await cmdNew();
    break;
  case "theme":
    await cmdTheme();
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
    console.log(`EdgePress ${edgepressVersion} — Markdown 优先的轻量静态网站构建器

常用命令:
  edgepress d (deploy)                 运行 site.config.js 中配置的部署命令
  edgepress s                          打开本地可视化编辑器与实时预览 (http://127.0.0.1:8788)
  edgepress dev                        构建并启动静态预览 (http://127.0.0.1:8787)
  edgepress build                      增量构建生产静态站点到 dist/
  edgepress serve                      直接启动高并发 LRU+Gzip 生产静态服务器
  edgepress new "文章标题"               新建 Markdown 文章
  edgepress theme list                 列出已安装主题
  edgepress theme create my-theme      一键生成高自由度子主题脚手架
  edgepress bench                      冷/热构建耗时与内存自测
  npm test                             运行自动化测试`);
}
