#!/usr/bin/env node
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "./content.js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSite } from "./build.js";

const [, , command = "help", ...args] = process.argv;
const help = `EdgePress — static site generator

Run edgepress init in a new directory. Edit site.md and content/pages/, then generate:

  edgepress g [--force]
  edgepress chunk <file> [--out <dir>] [--manifest <file>] [--url-prefix </path>] [--chunk-mb 4] [--strategy byte-chunks|pages]
  edgepress verify railway [output-directory]

Use --force to rebuild every page.`;

if (command === "help" || command === "--help" || command === "-h") {
  console.log(help);
} else if (command === "chunk") {
  const input = args[0];
  if (!input || input.startsWith("-")) {
    throw new Error("Usage: edgepress chunk <file> [--out <dir>] [--manifest <file>] [--url-prefix </path>] [--chunk-mb 4] [--strategy byte-chunks|pages]");
  }
  const opts = {};
  for (let i = 1; i < args.length; i++) {
    const flag = args[i];
    const value = args[++i];
    if (value == null) throw new Error(`Missing value for ${flag}`);
    if (flag === "--out") opts.outDir = value;
    else if (flag === "--manifest") opts.manifestPath = value;
    else if (flag === "--url-prefix") opts.urlPrefix = value;
    else if (flag === "--chunk-mb") opts.chunkBytes = Math.round(Number(value) * 1024 * 1024);
    else if (flag === "--chunk-bytes") opts.chunkBytes = Number(value);
    else if (flag === "--strategy") opts.strategy = value;
    else if (flag === "--lines-per-page") opts.linesPerPage = Number(value);
    else if (flag === "--segment-seconds") opts.segmentSeconds = Number(value);
    else throw new Error(`Unknown chunk option: ${flag}`);
  }
  const { chunkAsset } = await import("./chunking.js");
  const { manifestPath, outDir, manifest } = await chunkAsset(input, opts);
  console.log(`Chunked ${manifest.fileName} (${manifest.totalBytes} bytes) into ${manifest.chunks.length} static CDN chunks (${manifest.strategy})`);
  console.log(`Manifest: ${manifestPath}`);
  console.log(`Chunks: ${outDir}`);
} else if (command === "verify") {
  if (args[0] !== "railway" || args.length > 2) {
    throw new Error("Usage: edgepress verify railway [output-directory]");
  }
  const configPath = resolve(process.cwd(), "site.config.js");
  const imported = !args[1] && existsSync(configPath) ? await import(pathToFileURL(configPath).href) : null;
  const config = imported && (imported.default || imported);
  const { verifyRailwayStatic } = await import("./verify-static.js");
  const { root, files, bytes } = await verifyRailwayStatic(args[1] || config?.build?.outputDir || "dist");
  console.log(`Railway static artifacts verified: ${files} files, ${bytes} bytes in ${root}`);
} else if (command === "init") {
  if (args.length || ["site.config.js", "site.md", "pages", "content", "static"].some(path => existsSync(path))) {
    throw new Error("Run edgepress init in a new directory without arguments.");
  }
  for (const dir of ["content/pages/home", "content/pages/about", "static"]) await mkdir(dir, {recursive:true});
  await writeFile("site.md", `---
title: 我的手记
language: zh-CN
url: https://example.org
palette: forest
readingWidth: 70
---

- [首页](/)
- [关于](/about/)

## 编辑提示

上面的链接列表就是导航。把示例域名换成你的网址。
复制 content/pages/about 文件夹，修改页面标题和网址，再添加导航链接。
图片放入 static 文件夹，正文写 ![说明](/photo.jpg)。
palette 可选 forest、ocean、plum。readingWidth 控制正文行宽，范围 45 到 90。
如需定制，创建 static/site.css 或 static/site.js，构建时自动加载。
运行 edgepress g，发布 dist/。
`, {flag:"wx"});
  await writeFile("content/pages/home/zh-CN.md", `---
title: 首页
url: /
homepage: true
---

# 我的手记

记录日常和正在做的项目。

[认识我](/about/)
`, {flag:"wx"});
  await writeFile("content/pages/about/zh-CN.md", `---
title: 关于
url: /about/
---

你好，欢迎来读我的手记。
`, {flag:"wx"});
  console.log("Edit site.md and content/pages/, then run edgepress g.");
} else if (command !== "g") {
  console.error(`Unknown command: ${command}\n\n${help}`);
  process.exitCode = 1;
} else {
  const unknown = args.filter((arg) => !["--force", "-f"].includes(arg));
  if (unknown.length) {
    console.error(`Unknown option: ${unknown.join(" ")}\n\nUsage: edgepress g [--force]`);
    process.exitCode = 1;
  } else {
    const configPath = resolve(process.cwd(), "site.config.js");
    let config;
    if (existsSync(configPath)) {
      const module = await import(pathToFileURL(configPath).href);
      config = module.default || module;
    } else {
      if (!existsSync("site.md")) throw new Error("Missing site.md. Run edgepress init to start a site.");
      const { data: site, body } = parseFrontmatter(await readFile("site.md", "utf8"));
      const navigation = [];
      for (const line of body.split(/\r?\n/)) {
        if (/^#/.test(line)) break;
        const link = line.match(/^[-*] +\[([^\]]+)\]\((\S+)\)\s*$/);
        if (link) navigation.push({ label: link[1], url: link[2] });
      }
      const palettes = new Map([
        ["forest", ["#285b49", "#214837", "#a7d1b2", "#c2e2c9"]],
        ["ocean", ["#184982", "#123561", "#9dc9ff", "#c9e2ff"]],
        ["plum", ["#743453", "#56213e", "#f4b6d3", "#ffd6e8"]]
      ]);
      const palette = palettes.get(site.palette ?? "forest");
      const width = Number(site.readingWidth ?? 70);
      if (!palette || !Number.isInteger(width) || width < 45 || width > 90) {
        throw new Error("site.md: use palette forest/ocean/plum and readingWidth 45–90.");
      }
      const colors = (brand, hover) => ({
        "--ep-color-brand": brand, "--ep-color-brand-hover": hover, "--ep-color-focus": brand
      });
      if (existsSync("static/site.css")) site.stylesheets = [{href:"/site.css"}];
      if (existsSync("static/site.js")) site.clientModules = [{src:"/site.js"}];
      config = {
        site, navigation, theme: {
          name: "canvas",
          tokens: {...colors(palette[0], palette[1]), "--ep-prose-width": width + "ch"},
          darkTokens: colors(palette[2], palette[3])
        },
        build: { pagesDir: existsSync("content/pages") ? "content/pages" : "pages", staticDir: "static", themesDir: fileURLToPath(new URL("../themes/", import.meta.url)) }
      };
    }
    const buildConfig = args.some((arg) => arg === "--force" || arg === "-f")
      ? { ...config, build: { ...config.build, incremental: false } }
      : config;
    const result = await buildSite(buildConfig);
    console.log(`Generated in ${result.durationMs} ms`);
    console.log(`Theme: ${result.theme} (${result.themeChain.join(" -> ")})`);
    console.log(`Posts: ${result.postsCount}; pages: ${result.pagesCount}`);
    console.log(`Output: ${result.outputDir}`);
  }
}
