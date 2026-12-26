import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import presets from "../site.config.js";
import { buildSite } from "../src/build.js";

test("plain Markdown enables built-in search with local, localized assets and no author scripts", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-search-test-"));
  const contentDir = join(root, "content");
  const outputDir = join(root, "dist");
  const config = {
    ...presets,
    site: { title: "Search fixture", language: "en", url: "https://search.example" },
    components: { search: { enabled: true, maxResults: 4 }, rss: false, sitemap: false },
    i18n: { defaultLanguage: "en" },
    build: { contentDir, themesDir: resolve("themes"), outputDir, cacheDir: join(root, ".cache"), incremental: false }
  };
  try {
    await mkdir(join(contentDir, "pages"), { recursive: true });
    await writeFile(join(contentDir, "pages", "home.md"), "---\ntitle: Search fixture\nurl: /\nlang: en\nhomepage: true\n---\n\nLocal Markdown.\n");
    await writeFile(join(contentDir, "pages", "notes.md"), "---\ntitle: 站點搜尋\nurl: /notes/\nlang: zh-TW\n---\n\n中文内容。\n");
    await buildSite(config, root);
    const html = await readFile(join(outputDir, "index.html"), "utf8");
    const zh = await readFile(join(outputDir, "notes", "index.html"), "utf8");
    const settings = (page) => JSON.parse(Buffer.from(page.match(/name="ep-search-config" content="([^"]+)"/)[1], "base64").toString("utf8"));
    assert.equal(settings(html).indexUrl, "/search-index.json");
    assert.equal(settings(zh).indexUrl, "/search-index/zh-TW.json");
    assert.equal(settings(zh).open, "搜尋");
    assert.equal(settings(html).maxResults, 4);

    const scriptPath = html.match(/src="(\/assets\/ep-search\.[a-f0-9]+\.js)"/)[1];
    const styles = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)];
    await readFile(join(outputDir, scriptPath.slice(1)));
    const css = await Promise.all(styles.map(([, path]) => readFile(join(outputDir, path.slice(1)), "utf8")));
    assert.ok(css.some((source) => source.includes(".ep-search-dialog")));
    const document = JSON.parse(await readFile(join(outputDir, "search-index", "zh-TW.json"), "utf8"));
    assert.ok(document.some((record) => record.title === "站點搜尋" && record.url === "/notes/"));

    await buildSite({ ...config, components: { ...config.components, search: false } }, root);
    assert.doesNotMatch(await readFile(join(outputDir, "index.html"), "utf8"), /ep-search(?:-config|\.[a-f0-9]+\.(?:css|js))/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
