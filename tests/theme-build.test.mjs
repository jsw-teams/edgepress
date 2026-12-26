import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";
import { renderTemplate } from "../src/theme-engine.js";

test("theme templates render nested data arrays and item-specific fields", () => {
  const html = renderTemplate("{{#each projects}}<article>{{title}}<ul>{{#each tags}}<li>{{this}}</li>{{/each}}</ul>{{#if featured}}<b>{{label}}</b>{{/if}}</article>{{/each}}", {
    projects: [
      { title: "First", tags: ["open", "local"], featured: true, label: "Selected" },
      { title: "Second", tags: ["quiet"], featured: false, label: "Hidden" }
    ]
  });
  assert.equal(html, "<article>First<ul><li>open</li><li>local</li></ul><b>Selected</b></article><article>Second<ul><li>quiet</li></ul></article>");
});

test("theme helper, highlight, and lifecycle hooks run during a static build", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-theme-build-"));
  const contentDir = join(root, "content");
  const pagesDir = join(root, "pages");
  const themesDir = join(root, "themes");
  const customDir = join(themesDir, "custom");
  const outputDir = join(root, "dist");
  const cacheDir = join(root, ".edgepress");
  try {
    await mkdir(join(pagesDir, "home"), { recursive: true });
    await cp(resolve(process.cwd(), "themes/canvas"), join(themesDir, "canvas"), { recursive: true });
    await mkdir(join(customDir, "layouts"), { recursive: true });
    await writeFile(join(customDir, "theme.json"), JSON.stringify({ name: "custom", version: "1", extends: "canvas" }));
    await writeFile(join(customDir, "layouts/home.html"), [
      '<!doctype html>',
      '<html lang="{{site.language}}"><head>{{> head}}</head>',
      '<body>{{> header}}<main id="main-content"><h1>{{page.heading}}</h1>',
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
    await writeFile(join(pagesDir, "home/en.md"), [
      "---", "title: Theme build", "lang: en", "url: /", "homepage: true", "---", "",
      "```js", "const answer = 42;", "```"
    ].join("\n"));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, title: "Theme build", url: "https://theme-build.example", language: "en", tagline: "Before hook" },
      theme: { name: "custom" },
      i18n: { defaultLanguage: "en" },
      components: { search: { enabled: false }, rss: { enabled: false }, sitemap: { enabled: false } },
      build: { ...baseConfig.build, contentDir, pagesDir, themesDir, outputDir, cacheDir, staticDir: null, assetsDir: null }
    };
    await buildSite(config, root);
    const html = await readFile(join(outputDir, "index.html"), "utf8");
    const stylesheet = html.match(/<link rel="stylesheet" href="(\/assets\/ep-site\.[a-f0-9]+\.css)">/)[1];
    const css = await readFile(join(outputDir, stylesheet.slice(1)), "utf8");
    const tokens = css.indexOf("--ep-font-body:");
    const theme = css.indexOf(".ep-page-header");
    const accessibility = css.search(/outline-offset:\s*3px\s*!important/);
    assert.ok(tokens >= 0 && tokens < theme && theme < accessibility, "bundled CSS preserves source ordering");
    const accessibilityFile = (await readdir(join(outputDir, "assets"))).find((name) => name.startsWith("ep-accessibility.") && name.endsWith(".css"));
    const accessibilityCss = await readFile(join(outputDir, "assets", accessibilityFile), "utf8");
    assert.match(html, /<a class="ep-skip-link" href="#main-content">Skip to content<\/a>/);
    assert.match(html, /data-theme-toggle/);
    assert.match(html, /<script src="\/assets\/theme-init\.[a-f0-9]+\.js"><\/script>/);
    assert.doesNotMatch(html, /<script>.*ep-theme-mode/);
    assert.match(html, /&lt;span&gt;Ready&lt;\/span&gt;/);
    assert.match(html, /<em>Ready<\/em>/);
    assert.match(html, /<span class="highlight-js">const answer = 42;\s*<\/span>/);
    assert.match(accessibilityCss, /\.ep-skip-link:focus-visible/);
    assert.match(html, /class="ep-appearance-icon"/);
    assert.equal(await readFile(join(outputDir, "theme-hook.txt"), "utf8"), "after");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("theme block templates, site data, section slots, defaults, and per-page layouts compose", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-data-blocks-"));
  const contentDir = join(root, "content");
  const pagesDir = join(root, "pages");
  const themesDir = join(root, "themes");
  const customDir = join(themesDir, "custom");
  const outputDir = join(root, "dist");
  try {
    await mkdir(join(pagesDir, "showcase"), { recursive: true });
    await mkdir(join(pagesDir, "archive"), { recursive: true });
    await mkdir(join(contentDir, "data"), { recursive: true });
    await cp(resolve(process.cwd(), "themes/canvas"), join(themesDir, "canvas"), { recursive: true });
    await mkdir(join(customDir, "blocks"), { recursive: true });
    await mkdir(join(customDir, "layouts"), { recursive: true });
    await writeFile(join(customDir, "theme.json"), JSON.stringify({ name: "custom", version: "1.0.0", extends: "canvas", defaults: { accent: "copper" }, markdownBlocks: {
      "project-list": { template: "blocks/project-list.html", selfClosing: true, attributes: { from: { type: "string", required: true }, title: { type: "string", required: true } } },
      "page-list": { template: "blocks/page-list.html", selfClosing: true, attributes: { from: { type: "string", required: true } } }
    } }));
    await writeFile(join(customDir, "blocks", "project-list.html"), '<section class="projects"><h2>{{title}}</h2><p>{{theme.accent}}</p><ul>{{#each items}}<li><a href="{{href}}">{{name}}</a></li>{{/each}}</ul></section>');
    await writeFile(join(customDir, "blocks", "page-list.html"), '<ul class="page-list">{{#each items}}<li>{{title}} ({{kind}})</li>{{/each}}</ul>');
    await writeFile(join(customDir, "layouts", "showcase.html"), '<!doctype html><html lang="{{site.language}}"><head><title>{{page.title}}</title>{{{page.openGraphHtml}}}{{{page.jsonLdHtml}}}</head><body><a href="#main-content">Skip</a><main id="main-content"><h1>{{page.heading}}</h1>{{{slot:hero}}}{{{page.html}}}</main></body></html>');
    await writeFile(join(contentDir, "data", "projects.json"), JSON.stringify([{ name: "Field Notes", href: "/notes/" }]));
    await writeFile(join(pagesDir, "showcase", "en.md"), ["---", "title: Showcase", "url: /showcase/", "layout: showcase", "lang: en", "---", "", "{% slot name=\"hero\" %}", "# Projects", "{% /slot %}", "", "{% project-list from=\"data:projects\" title=\"Projects\" /%}", "{% page-list from=\"pages\" /%}"].join("\n"));
    await writeFile(join(pagesDir, "archive", "en.md"), ["---", "title: Archive view", "url: /archives/", "archive: true", "lang: en", "---", "", "Archive source content."] .join("\n"));
    await buildSite({ ...baseConfig, site: { ...baseConfig.site, language: "en" }, theme: { name: "custom", config: { accent: "terracotta" } }, build: { ...baseConfig.build, contentDir, pagesDir, themesDir, outputDir, cacheDir: join(root, ".edgepress"), staticDir: undefined, assetsDir: undefined, incremental: false } }, root);
    const html = await readFile(join(outputDir, "showcase", "index.html"), "utf8");
    assert.match(html, /<section class="projects">/);
    assert.match(html, /<h2>Projects<\/h2>/);
    assert.match(html, /terracotta/);
    assert.match(html, /Field Notes/);
    assert.match(html, /href="\/notes\/"/);
    assert.match(html, /Archive view \(pages\)/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("site components register EdgePress tags, helpers, filters, generators, route assets, and injections", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-site-plugin-"));
  const contentDir = join(root, "content");
  const pagesDir = join(root, "pages");
  const themesDir = join(root, "themes");
  const outputDir = join(root, "dist");
  try {
    await mkdir(join(pagesDir, "home"), { recursive: true });
    await mkdir(join(root, "components"), { recursive: true });
    await cp(resolve(process.cwd(), "themes/canvas"), join(themesDir, "canvas"), { recursive: true });
    await writeFile(join(root, "components", "demo.js"), [
      'export function register(api) {',
      '  api.addComponent("notice", { attributes: { title: { type: "string", required: true } }, render: ({ attrs, body, escapeHtml, html }) => html("aside", { class: "plugin-notice" }, "<h2>" + escapeHtml(attrs.title) + "</h2>" + body) });',
      '  api.addComponent("strong-label", { selfClosing: true, attributes: { label: { type: "string", required: true } }, render: ({ attrs, escapeHtml, html }) => html("strong", {}, escapeHtml(attrs.label)) });',
      '  api.addHelper("projectLabel", (value) => "Project: " + value);',
      '  api.addFilter("afterRenderHtml", (html) => html.replace("Filter target", "Filter applied"));',
      '  api.addGenerator("generated", async ({ writeArtifact, site }) => { await writeArtifact("catalog.json", JSON.stringify(site.data.projects)); return [{ url: "/generated/", layout: "page", title: "Generated", html: "<p>Generated by plugin.</p>" }]; });',
      '  api.inject("head_end", () => "<meta name=\\"plugin-demo\\" content=\\"ready\\">", { routes: ["/generated/"] });',
      '  api.addAsset({ path: "components/demo.css", type: "css", routes: ["/generated/"] });',
      '}'
    ].join("\n"));
    await writeFile(join(root, "components", "demo.css"), ".plugin-demo{color:inherit}");
    await writeFile(join(pagesDir, "home", "en.md"), ["---", "title: Home", "lang: en", "homepage: true", "url: /", "---", "", "# Home", "Filter target", "{% strong-label label=\"Safe\" /%}", "{% notice title=\"Notice\" %}", "Body", "{% /notice %}"].join("\n"));
    await mkdir(join(contentDir, "data"), { recursive: true });
    await writeFile(join(contentDir, "data", "projects.json"), JSON.stringify([{ slug: "alpha" }]));
    const config = { ...baseConfig, components: { load: ["./components/demo.js"] }, theme: { name: "canvas" }, build: { ...baseConfig.build, contentDir, pagesDir, themesDir, outputDir, cacheDir: join(root, ".edgepress"), staticDir: undefined, assetsDir: undefined, incremental: false } };
    await buildSite(config, root);
    const home = await readFile(join(outputDir, "index.html"), "utf8");
    const generated = await readFile(join(outputDir, "generated", "index.html"), "utf8");
    assert.match(home, /Filter applied/);
    assert.match(home, /<strong>Safe<\/strong>/);
    assert.match(home, /plugin-notice/);
    assert.match(generated, /plugin-demo/);
    const styles = [...generated.matchAll(/href="(\/assets\/[^"]+\.css)"/g)];
    const css = await Promise.all(styles.map(([, path]) => readFile(join(outputDir, path.slice(1)), "utf8")));
    assert.ok(css.some((source) => source.includes(".plugin-demo{color:inherit}")));
    assert.equal(await readFile(join(outputDir, "catalog.json"), "utf8"), '[{"slug":"alpha"}]');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Canvas renders a static 3D stage and links the scene entry only on pages that use it", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-scene-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pagesDir = join(root, "pages");
  const outputDir = join(root, "dist");
  await mkdir(pagesDir, { recursive: true });
  await writeFile(join(pagesDir, "home.md"), [
    "---", "title: Scene home", "homepage: true", "url: /", "---", "",
    "# Scene home", "", '{% slot name="canvas-stage" %}',
    '{% scene-3d label="Fixture ring" %}', "A ring with an open center.",
    "{% /scene-3d %}", "{% /slot %}"
  ].join("\n"));
  await writeFile(join(pagesDir, "plain.md"), "---\ntitle: Plain\nurl: /plain/\n---\n\nPlain page.\n");
  await writeFile(join(pagesDir, "world.md"), [
    "---", "title: World", "url: /world/", "---", "",
    '{% scene-3d mode="world" label="Site map" %}', "Explore the islands.", "{% /scene-3d %}"
  ].join("\n"));
  await buildSite({
    site: { title: "Scene fixture", language: "en" },
    components: { scene3d: {
      shape: "torus",
      world: {
        places: [
          { label: "Archive", href: "/archives/", description: "Published articles" },
          { label: "Components", href: "/components/" },
          { label: "Themes", href: "/themes/" }
        ]
      }
    } },
    build: { pagesDir, outputDir }
  }, root);

  const home = await readFile(join(outputDir, "index.html"), "utf8");
  const plain = await readFile(join(outputDir, "plain", "index.html"), "utf8");
  assert.match(home, /class="ep-canvas-stage"><figure[^>]*data-ep-component="scene-3d"/);
  assert.match(home, /<figcaption><p>A ring with an open center\.<\/p><\/figcaption>/);
  const entry = home.match(/type="module" src="\/assets\/(ep-site-client\.[A-Z0-9]+\.js)"/)?.[1];
  assert.ok(entry);
  assert.ok(!plain.includes(entry));
  const world = await readFile(join(outputDir, "world", "index.html"), "utf8");
  assert.match(world, /href="\/archives\/" data-world-place="0">Archive<\/a>/);
  assert.match(world, /class="ep-world-stations"[^>]*hidden=""/);
  assert.match(world, /data-world-station="0" aria-pressed="false">Archive<\/button>/);
  assert.match(world, /data-world-explode="" aria-pressed="false"/);
  assert.match(world, /Published articles/);
  assert.ok(world.includes(entry));
  const source = await readFile(join(outputDir, "assets", entry), "utf8");
  const chunk = source.match(/import\("\.\/(ep-chunk\.[A-Z0-9]+\.js)"\)/)?.[1];
  assert.ok(chunk, "Three.js is behind a dynamic import");
  assert.ok((await readFile(join(outputDir, "assets", chunk), "utf8")).length);
});
