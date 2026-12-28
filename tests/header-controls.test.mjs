import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSite } from "../src/build.js";

test("Canvas keeps language, appearance and Search outside the collapsible navigation", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-header-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const contentDir = join(root, "content");
  const outputDir = join(root, "dist");
  const pagesDir = join(root, "pages");
  await mkdir(pagesDir, { recursive: true });
  await mkdir(join(pagesDir, "home"), { recursive: true });
  await mkdir(join(pagesDir, "projects"), { recursive: true });
  await writeFile(join(pagesDir, "home", "en.md"), "---\ntitle: Header fixture\nurl: /\nlang: en\nhomepage: true\n---\n\nVisible home.\n");
  await writeFile(join(pagesDir, "home", "zh-sg.md"), "---\ntitle: 選擇語言\nurl: /zh-sg/\nlang: zh-SG\nhomepage: true\n---\n\n简体首页。\n");
  await writeFile(join(pagesDir, "projects", "child.md"), "---\ntitle: Project child\nurl: /projects/child/\nlang: en\n---\n\nProject page.\n");
  const config = {
    site: { title: "Header fixture", language: "en", url: "https://header.example" },
    navigation: [
      { label: "Home", url: "/" },
      { label: "Projects", url: "/projects/" },
      { label: "Project child", url: "/projects/child/" },
      { label: "Wrong prefix", url: "/projects-old/" },
      { label: "External", url: "https://outside.example/projects/child/" },
    ],
    i18n: { defaultLanguage: "en", languageSelector: true, languageNames: { "zh-sg": "zh-sg" } },
    theme: { name: "canvas" },
    components: { search: { enabled: true }, consent: { enabled: true, requiredSettings: true } },
    build: { contentDir, pagesDir, outputDir, themesDir: resolve("themes"), cacheDir: join(root, ".cache") }
  };
  await buildSite(config, root);
  const localized = await readFile(join(outputDir, "zh-sg", "index.html"), "utf8");
  const nav = localized.match(/<div class="ep-header-menu" id="ep-header-menu">[\s\S]*?<\/div>/)?.[0] || "";
  assert.match(nav, /<nav class="ep-nav"/);
  assert.doesNotMatch(nav, /data-ep-header-tools|ep-language-choice|ep-appearance/);
  assert.equal((localized.match(/data-nav-toggle\b/g) || []).length, 1);
  assert.match(localized, /data-ep-header-tools[\s\S]*?class="ep-language-switch" role="group" aria-label="语言"/);
  assert.match(localized, /aria-current="page"[^>]*>|hreflang="zh-SG"[^>]*aria-current="page"/);
  assert.match(localized, /<details class="ep-appearance" name="ep-header-settings"/);
  assert.match(localized, /hreflang="zh-SG"[^>]*aria-current="page">简体中文<\/a>/);
  assert.doesNotMatch(localized, />zh-sg<\/a>/i);
  const project = await readFile(join(outputDir, "projects", "child", "index.html"), "utf8");
  const activeNav = [...project.matchAll(/<a class="ep-nav-link"[^>]*aria-current="page"[^>]*>([^<]+)<\/a>/g)];
  assert.equal(activeNav.length, 1);
  assert.equal(activeNav[0][1], "Project child");
  assert.doesNotMatch(project, /href="\/projects-old\/"[^>]*aria-current="page"/);
  assert.doesNotMatch(project, /href="https:\/\/outside\.example[^>]*aria-current="page"/);
  const themeAssets = await readdir(join(outputDir, "assets"));
  const paperCss = themeAssets.find((name) => /^paper-ink\.[a-f0-9]+\.css$/.test(name));
  const paperJs = themeAssets.find((name) => /^paper-ink\.[a-f0-9]+\.js$/.test(name));
  assert.ok(paperCss && paperJs, "Canvas includes the shared paper assets");
  const css = await readFile(join(outputDir, "assets", paperCss), "utf8");
  assert.match(css, /\.paper-reading-progress::-webkit-progress-value\s*\{/);
  assert.match(css, /\.paper-reading-progress::-moz-progress-bar\s*\{/);
  const consentPayload = localized.match(/name="ep-consent-config" content="([^"]+)"/)?.[1];
  assert.ok(consentPayload);
  assert.equal(JSON.parse(Buffer.from(consentPayload, "base64")).displayLanguage, "简体中文");
  await buildSite({ ...config, navigation: [], i18n: { defaultLanguage: "en" }, components: { search: false } }, root);
  const plain = await readFile(join(outputDir, "index.html"), "utf8");
  assert.doesNotMatch(plain, /data-nav-toggle|id="ep-header-menu"|data-ep-language-picker|ep-search-config/);
  assert.match(plain, /data-ep-header-tools[\s\S]*?data-ep-theme-picker/);
});
