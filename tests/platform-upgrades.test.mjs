import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import {
  DESIGN_PRESETS,
  resolveCanvasDesign,
  canvasDesignTokenEntries,
  canvasDesignDarkTokenEntries,
  canvasDesignStyle
} from "../src/design-system.js";
import { validateDesignTokens } from "../src/accessibility.js";
import { renderMarkdown } from "../src/markdown.js";
import { renderTemplate } from "../src/theme-engine.js";
import { validateSiteConfig } from "../src/config.js";

test("all sixty Canvas presets pass WCAG contrast gates in both Light and Dark modes with distinct typography", () => {
  const serifDesign = resolveCanvasDesign({ preset: "paper-ink" });
  const sansDesign = resolveCanvasDesign({ preset: "swiss-editorial" });
  const monoDesign = resolveCanvasDesign({ preset: "terminal" });
  assert.notEqual(serifDesign.fonts.reading, sansDesign.fonts.reading);
  assert.match(serifDesign.fonts.reading, /Georgia|serif/);
  assert.match(monoDesign.fonts.body, /monospace/);

  for (const preset of Object.keys(DESIGN_PRESETS)) {
    const design = resolveCanvasDesign({ preset, palette: preset });
    const light = canvasDesignTokenEntries(design);
    const dark = canvasDesignDarkTokenEntries(design);
    assert.doesNotThrow(() => validateDesignTokens(light, `${preset}-light`));
    assert.doesNotThrow(() => validateDesignTokens({ ...light, ...dark }, `${preset}-dark`));
  }

  const custom = resolveCanvasDesign({
    preset: "swiss-editorial",
    navigation: "command-strip",
    atmosphere: "blueprint-grid",
    radius: "sharp",
    typography: { heading: "cjk-serif", body: "cjk-sans" },
    darkColors: { canvas: "#0a0f18", brand: "#6ea4ff" }
  });
  assert.equal(custom.navigation, "command-strip");
  assert.equal(custom.atmosphere, "blueprint-grid");
  assert.equal(custom.radius, "0");
  const css = canvasDesignStyle(custom);
  assert.match(css, /html\[data-theme-mode="dark"\]/);
  assert.match(css, /#0a0f18/i);
});

test("Markdown parser supports escapes, multi-backticks, image-links, nested/task lists, alignment, alerts, and footnotes", () => {
  const md = [
    "Line one  ",
    "Line two with \\*escaped\\* and ``code with ` tick`` and _italic_ and foo_bar_baz.",
    "",
    "[![Badge](/img.webp)](https://example.org/docs) and [`kimi-k3`](https://example.org/k) and [Internal](/about/)[^n1]",
    "",
    "> [!WARNING]",
    "> Watch the cascade.",
    "",
    "- [x] Shipped",
    "- [ ] Next",
    "  - Nested child",
    "",
    "| Col A | Col B |",
    "| :--- | ---: |",
    "| Left | Right |",
    "",
    "[^n1]: Footnote body."
  ].join("\n");

  const { html, links } = renderMarkdown(md, { language: "en" });
  assert.match(html, /Line one<br>Line two/);
  assert.match(html, /\*escaped\*/);
  assert.match(html, /<code>code with ` tick<\/code>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /foo_bar_baz/);
  assert.match(html, /<a href="https:\/\/example\.org\/docs"[^>]*><img [^>]*src="\/img\.webp"/);
  assert.match(html, /<a href="https:\/\/example\.org\/k"[^>]*><code>kimi-k3<\/code><\/a>/);
  assert.match(html, /<aside class="ep-callout ep-callout--warning" role="note">/);
  assert.match(html, /class="ep-task-item".*checked/);
  assert.match(html, /<ul><li>Nested child<\/li><\/ul>/);
  assert.match(html, /style="text-align:right"/);
  assert.match(html, /id="fn-n1".*Footnote body\./);
  assert.deepEqual(links, ["/about/"]);
});

test("Theme template supports {{#unless}} and @first/@last loop flags", () => {
  const tpl = "{{#unless hidden}}{{#each items}}{{#if @first}}[{{/if}}{{this}}{{#if @last}}]{{else}},{{/if}}{{/each}}{{else}}OFF{{/unless}}";
  assert.equal(renderTemplate(tpl, { hidden: false, items: ["a", "b", "c"] }), "[a,b,c]");
  assert.equal(renderTemplate(tpl, { hidden: true, items: ["a"] }), "OFF");
});

test("Config validator rejects malformed configuration with clear messages", () => {
  assert.throws(() => validateSiteConfig(null), /plain object/);
  assert.throws(() => validateSiteConfig({}), /requires a site object/);
  assert.throws(() => validateSiteConfig({ site: { url: "ftp://bad" } }), /valid http\(s\) origin/);
  assert.throws(() => validateSiteConfig({ site: { title: "Ok" }, build: { concurrency: 0 } }), /between 1 and 64/);
  assert.doesNotThrow(() => validateSiteConfig({ site: { title: "Ok", url: "https://example.org" } }));
});

test("GLB disassembly setExplode shifts multi-part models radially and restores cleanly to rest pose", async () => {
  const window = {};
  const document = {
    readyState: "loading",
    querySelector() { return null; },
    addEventListener() {},
    documentElement: { style: { setProperty() {} }, getAttribute() {} }
  };
  for (const file of ["glb", "manager"]) {
    const src = await readFile(new URL(`../src/components/spatial/${file}.js`, import.meta.url), "utf8");
    runInNewContext(src, { window, document, TextDecoder });
  }
  const bytes = await readFile(new URL("../static/models/desk-fan.glb", import.meta.url));
  const model = window.EdgePress3D.parseGLB(Uint8Array.from(bytes).buffer);
  assert.ok(model.getParts().length > 1);
  const rest = model.meshes[0].geometry.vertices[0].slice();
  model.setExplode(0.8);
  const exploded = model.meshes[0].geometry.vertices[0].slice();
  assert.notDeepEqual(exploded, rest);
  model.setExplode(0);
  const restored = model.meshes[0].geometry.vertices[0].slice();
  restored.forEach((v, i) => assert.ok(Math.abs(v - rest[i]) < 1e-5));
});

test("Spatial views are scene data on a single surface and the saver defers managed players", async () => {
  const {renderMarkdown}=await import("../src/content.js");
  const {html}=renderMarkdown('{% object3d shape="mobius" hud=true views=[{"label":"Top","rx":1.2}] /%}');
  assert.match(html,/data-ep-views=".*Top.*1\.2/);
  assert.doesNotMatch(html,/<button|data-ep-3d-view|role="(?:radio|button|slider)"/);
  assert.throws(()=>renderMarkdown('{% object3d hotspots=[{"pos":[0,1]}] /%}'),/hotspots/);

  const saverSrc = await readFile(new URL("../src/components/data-saver/manager.js", import.meta.url), "utf8");
  const attrs = new Map();
  const sourceAttrs = new Map();
  const video = {
    dataset: { epPlayer: "true", epPlayerMode: "custom", epMediaPoster: "/poster.jpg" },
    matches: (sel) => sel.includes("video"),
    closest: () => video,
    hasAttribute: (k) => attrs.has(k),
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k)
  };
  const source = {
    dataset: { epMediaSrc: "/clip.mp4" },
    matches: () => false,
    closest: () => video,
    hasAttribute: (k) => sourceAttrs.has(k),
    setAttribute: (k, v) => sourceAttrs.set(k, v),
    removeAttribute: (k) => sourceAttrs.delete(k)
  };
  const meta = { content: Buffer.from(JSON.stringify({ mediaDeferred: "Deferred", dataSaverManualLoad: "Load", loadFullVersion: "Full", mediaFailed: "Fail", mediaRetry: "Retry" })).toString("base64") };
  const document = {
    readyState: "complete",
    querySelector: (sel) => sel.includes("ep-data-saver-config") ? meta : null,
    querySelectorAll: () => [video, source]
  };
  const window = { EdgePressLoading: { ready: Promise.resolve("normal") }, addEventListener() {} };
  runInNewContext(saverSrc, { document, window, atob: (s) => Buffer.from(s, "base64").toString("binary"), TextDecoder, Uint8Array });
  await window.EdgePressLoading.ready;
  assert.equal(attrs.get("poster"), "/poster.jpg", "poster restores eagerly in normal mode");
  assert.equal(sourceAttrs.has("src"), false, "managed video source stays deferred until user interaction");
});

test("Exhibition homeFeed, archive, and gallery categoryPages emit frameless visual plates without lists, badges, or kickers", async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { buildSite } = await import("../src/build.js");
  const dir = await mkdtemp(join(tmpdir(), "ep-exhibition-"));
  try {
    await mkdir(join(dir, "content/posts"), { recursive: true });
    await mkdir(join(dir, "content/pages/home"), { recursive: true });
    await mkdir(join(dir, "content/pages/categories/notes"), { recursive: true });
    await writeFile(join(dir, "content/pages/home/en.md"), "---\ntitle: Gallery\nlang: en\nhomepage: true\n---\n\n# Studio\n\nQuiet image first architecture\n");
    await writeFile(join(dir, "content/pages/categories/notes/en.md"), "---\ntitle: Notes\nlang: en\ncategory: notes\nurl: /categories/notes/\n---\n\n## Articles\n");
    await writeFile(join(dir, "content/posts/first.md"), "---\ntitle: First Plate\ndate: 2026-12-30\nlang: en\ncategory: notes\n---\n\nBody text.\n");
    await buildSite({
      site: { title: "Gallery", language: "en", url: "https://gallery.example", postKicker: false },
      theme: { name: "canvas" },
      homeFeed: { presentation: "exhibition", kicker: false, coverPool: ["/gallery/plate-1.webp"] },
      archive: { presentation: "monograph", kicker: false, coverPool: ["/gallery/plate-1.webp"] },
      build: {
        contentDir: "content",
        pagesDir: "content/pages",
        outputDir: "dist",
        categoryPages: { directory: "categories", heading: "## Articles", presentation: "gallery", coverPool: ["/gallery/plate-1.webp"] }
      },
      components: { search: false, consent: false, toc: false, dataSaver: false }
    }, dir);
    const home = await readFile(join(dir, "dist/index.html"), "utf8");
    const archive = await readFile(join(dir, "dist/archives/index.html"), "utf8");
    const cat = await readFile(join(dir, "dist/categories/notes/index.html"), "utf8");
    for (const html of [home, archive, cat]) {
      assert.doesNotMatch(html, /role="list"/);
      assert.doesNotMatch(html, /<ul\b|<ol\b|<table\b/i);
      assert.doesNotMatch(html, /ep-section-kicker|ep-page-kicker|ep-badge/);
      assert.match(html, /\/gallery\/plate-1\.webp/);
    }
    assert.match(home, /ep-exhibition--exhibition/);
    assert.match(archive, /ep-exhibition--monograph/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
