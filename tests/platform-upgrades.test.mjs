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
