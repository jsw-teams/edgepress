import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSite } from "../src/build.js";

test("build.pagesDir reads language files grouped under each page slug", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-pages-dir-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pages = [
    ["home/en.md", "Home", "/", "en", true],
    ["home/zh-tw.md", "首頁", "/zh-tw/", "zh-tw", true],
    ["projects/en.md", "Projects", "/projects/", "en", false],
    ["projects/zh-tw.md", "專案", "/zh-tw/projects/", "zh-tw", false]
  ];
  for (const [file, title, url, lang, homepage] of pages) {
    const path = join(root, "pages", file);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, `---\ntitle: ${title}\nurl: ${url}\nlang: ${lang}\nhomepage: ${homepage}\ntranslationKey: page-${file.split("/")[0]}\n---\n\n${title} content.\n`);
  }
  const config = {
    site: { title: "Grouped pages", language: "en", url: "https://pages.example" },
    i18n: { defaultLanguage: "en" },
    theme: { name: "canvas" },
    build: { contentDir: "content", pagesDir: "pages", outputDir: "dist", themesDir: resolve("themes"), cacheDir: ".cache" }
  };
  const result = await buildSite(config, root);
  assert.equal(result.pagesCount, 4);
  assert.match(await readFile(join(root, "dist", "index.html"), "utf8"), /Home content\./);
  assert.match(await readFile(join(root, "dist", "zh-tw", "index.html"), "utf8"), /首頁 content\./);
  assert.match(await readFile(join(root, "dist", "projects", "index.html"), "utf8"), /Projects content\./);
  assert.match(await readFile(join(root, "dist", "zh-tw", "projects", "index.html"), "utf8"), /專案 content\./);
});
