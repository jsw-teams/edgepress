#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSite } from "./build.js";

const [, , command = "help", ...args] = process.argv;
const help = `EdgePress — static site generator

Edit content, themes, and site.config.js directly. Then generate the site:

  edgepress g [--force]

Use --force to rebuild every page.`;

if (command === "help" || command === "--help" || command === "-h") {
  console.log(help);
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
    const module = await import(pathToFileURL(configPath).href);
    const config = module.default || module;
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
