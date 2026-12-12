import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";

test("theme helper, highlight, and lifecycle hooks run during a static build", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-theme-build-"));
  const contentDir = join(root, "content");
  const themesDir = join(root, "themes");
  const customDir = join(themesDir, "custom");
  const outputDir = join(root, "dist");
  const cacheDir = join(root, ".edgepress");
  try {
    await mkdir(join(contentDir, "pages"), { recursive: true });
    await cp(resolve(process.cwd(), "themes/default"), join(themesDir, "default"), { recursive: true });
    await mkdir(join(customDir, "layouts"), { recursive: true });
    await writeFile(join(customDir, "theme.json"), JSON.stringify({ name: "custom", version: "1", extends: "default" }));
    await writeFile(join(customDir, "layouts/home.html"), [
      '<!doctype html>',
      '<html lang="{{site.language}}"><head><title>{{page.title}}</title>{{{site.stylesheetTags}}}</head>',
      '<body><a href="#main-content">Skip to content</a><main id="main-content"><h1>{{page.heading}}</h1>',
      '<p>{{helper:escaped site.tagline}}</p><p>{{{helper:markup site.tagline}}}</p>{{{page.html}}}</main></body></html>'
    ].join("\n"));
    await writeFile(join(customDir, "theme.hooks.js"), [
      'import { writeFile } from "node:fs/promises";',
      'import { join } from "node:path";',
      'export default {',
      'helpers: { escaped: (value) => "<span>" + value + "</span>", markup: (value) => "<em>" + value + "</em>" },',
      'highlight: (code, language) => "<span class=\\"highlight-" + language + "\\">" + code + "</span>",',
      'beforeBuild({ config }) { config.site.tagline = "Ready"; },',
      'async afterBuild({ outputDir }) { await writeFile(join(outputDir, "theme-hook.txt"), "after"); }',
      '};'
    ].join("\n"));
    await writeFile(join(contentDir, "pages/home.md"), [
      "---", "title: Theme build", "lang: en", "url: /", "homepage: true", "---", "",
      "```js", "const answer = 42;", "```"
    ].join("\n"));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, title: "Theme build", url: "https://theme-build.example", language: "en", tagline: "Before hook" },
      theme: { name: "custom" },
      i18n: { defaultLanguage: "en" },
      plugins: { search: { enabled: false }, rss: { enabled: false }, sitemap: { enabled: false } },
      privacy: { consent: { enabled: false } },
      build: { ...baseConfig.build, contentDir, themesDir, outputDir, cacheDir, staticDir: null, assetsDir: null }
    };
    await buildSite(config, root);
    const html = await readFile(join(outputDir, "index.html"), "utf8");
    const accessibilityFile = (await readdir(join(outputDir, "assets"))).find((name) => name.startsWith("ep-accessibility.") && name.endsWith(".css"));
    const accessibilityCss = await readFile(join(outputDir, "assets", accessibilityFile), "utf8");
    assert.match(html, /&lt;span&gt;Ready&lt;\/span&gt;/);
    assert.match(html, /<em>Ready<\/em>/);
    assert.match(html, /<span class="highlight-js">const answer = 42;<\/span>/);
    assert.match(accessibilityCss, /\.ep-skip-link\{[^}]*clip-path:inset\(50%\)/);
    assert.match(accessibilityCss, /\.ep-skip-link:focus\{[^}]*clip-path:none/);
    assert.doesNotMatch(html, /<svg\b/i);
    assert.equal(await readFile(join(outputDir, "theme-hook.txt"), "utf8"), "after");
  } finally { await rm(root, { recursive: true, force: true }); }
});
