import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";

test("Canvas emits a native appearance chooser and generates the TOC before JS runs", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-reading-controls-"));
  const contentDir = join(root, "content");
  const pagesDir = join(root, "pages");
  const outputDir = join(root, "dist");
  const doc = ({ name, lang = "en", toc = "" }) => [
    "---", "title: Reading " + name, "url: /" + name + "/", "lang: " + lang, toc, "---", "",
    "## First & second {#overview}", "", "Body", "", "### Details {#details}", "", "More.", "", "```js", "const example = true;", "```"
  ].filter((line, i) => i !== 4 || toc).join("\n");
  try {
    await mkdir(join(contentDir, "posts"), { recursive: true });
    for (const [type, page] of [
      ["posts", { name: "article" }],
      ["posts", { name: "no-toc", toc: "toc: false" }],
      ["pages", { name: "manual", lang: "zh-CN", toc: "toc: true" }],
      ["pages", { name: "standard-page" }]
    ]) {
      if (type === "posts") await writeFile(join(contentDir, "posts", page.name + ".md"), doc(page), "utf8");
      else {
        const locale = String(page.lang || "en").toLowerCase();
        const pageDirectory = join(pagesDir, page.name);
        await mkdir(pageDirectory, { recursive: true });
        await writeFile(join(pageDirectory, locale + ".md"), doc(page), "utf8");
      }
    }
    await buildSite({
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      components: { search: { enabled: false }, toc: { enabled: true } },
      i18n: { defaultLanguage: "en" },
      build: {
        ...baseConfig.build,
        contentDir, pagesDir, outputDir, staticDir: null, assetsDir: null,
        cacheDir: join(root, ".edgepress"), incremental: false
      }
    }, root);

    const article = await readFile(join(outputDir, "article", "index.html"), "utf8");
    assert.match(article, /<details class="ep-toc" data-ep-toc><summary[^>]*>On this page<\/summary>/);
    assert.match(article, /<button type="button" class="ep-toc-link" data-toc-target="overview">First &amp; second<\/button>/);
    assert.match(article, /<li class="level-3"><button type="button" class="ep-toc-link" data-toc-target="details">Details<\/button>/);
    assert.match(article, /data-toc-top/);
    assert.doesNotMatch(article, /class="ep-toc"[\s\S]*href="#/);
    assert.match(article, /<main\b[\s\S]*data-ep-toc[\s\S]*<article\b[\s\S]*<\/main>/);
    assert.doesNotMatch(article, /<aside class="ep-page-aside"/);
    assert.match(article, /<script defer src="\/assets\/ep-toc\.[a-f0-9]+\.js"><\/script>/);
    assert.match(article, /<script defer src="\/assets\/theme-init\.[a-f0-9]+\.js"><\/script>\s+<link rel="stylesheet"/);
    assert.doesNotMatch(article, /<script\b(?![^>]*(?:src=|type="application\/ld\+json"))[^>]*>/);
    for (const mode of ["system", "light", "dark"]) {
      assert.ok(article.includes('role="radio" data-ep-appearance="' + mode + '"'));
    }
    assert.doesNotMatch(article, /<input[^>]+type="radio"/i);

    const manual = await readFile(join(outputDir, "manual", "index.html"), "utf8");
    assert.match(manual, /data-ep-toc/);
    assert.match(manual, /跟随系统/);
    assert.match(manual, /class="ep-code-lang"><span class="ep-icon ti ti-code"/);
    assert.match(manual, /class="ep-code-copy-label">复制代码</);
    for (const route of ["no-toc", "standard-page"]) {
      const html = await readFile(join(outputDir, route, "index.html"), "utf8");
      assert.doesNotMatch(html, /data-ep-toc|\/ep-toc\./);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
