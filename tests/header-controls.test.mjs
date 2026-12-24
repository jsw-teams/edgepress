import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  await writeFile(join(pagesDir, "home", "en.md"), "---\ntitle: Header fixture\nurl: /\nlang: en\nhomepage: true\n---\n\nVisible home.\n");
  await writeFile(join(pagesDir, "home", "zh-tw.md"), "---\ntitle: 選擇語言\nurl: /zh-tw/\nlang: zh-TW\nhomepage: true\n---\n\n繁體首頁。\n");
  const config = {
    site: { title: "Header fixture", language: "en", url: "https://header.example" },
    navigation: [{ label: "Home", url: "/" }],
    i18n: { defaultLanguage: "en", languageSelector: true },
    theme: { name: "canvas" },
    plugins: { search: { enabled: true } },
    build: { contentDir, pagesDir, outputDir, themesDir: resolve("themes"), cacheDir: join(root, ".cache") }
  };
  await buildSite(config, root);
  const localized = await readFile(join(outputDir, "zh-tw", "index.html"), "utf8");
  const nav = localized.match(/<div class="ep-header-menu" id="ep-header-menu">[\s\S]*?<\/div>/)?.[0] || "";
  assert.match(nav, /<nav class="ep-nav"/);
  assert.doesNotMatch(nav, /data-ep-header-tools|ep-language-choice|ep-appearance/);
  assert.equal((localized.match(/data-nav-toggle\b/g) || []).length, 1);
  assert.match(localized, /data-ep-header-tools[\s\S]*?<details class="ep-language-choice"[\s\S]*?>語言<\/span>/);
  assert.match(localized, /aria-current="page"[^>]*>|hreflang="zh-TW"[^>]*aria-current="page"/);
  assert.match(localized, /<details class="ep-appearance" name="ep-header-settings"/);
  const icons = localized.match(/href="(\/assets\/ep-tabler-icons\.[a-f0-9]+\.css)"/)?.[1];
  assert.ok(icons);
  assert.match(await readFile(join(outputDir, icons.slice(1)), "utf8"), /\.ti-world::before/);
  await buildSite({ ...config, navigation: [], i18n: { defaultLanguage: "en" }, plugins: { search: false } }, root);
  const plain = await readFile(join(outputDir, "index.html"), "utf8");
  assert.doesNotMatch(plain, /data-nav-toggle|id="ep-header-menu"|data-ep-language-picker|ep-search-config/);
  assert.match(plain, /data-ep-header-tools[\s\S]*?data-ep-theme-picker/);
});
