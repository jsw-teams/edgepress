import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import siteConfig from "../site.config.js";
import { DESIGN_PRESETS, CANVAS_LAYOUTS } from "../src/design-system.js";
import { buildSite } from "../src/build.js";

test("the Canvas design lab builds sixty distinct static pages with page-specific runtime assets", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "edgepress-showcase-"));
  try {
    const outputDir = join(temporary, "dist");
    const cacheDir = join(temporary, "cache");
    await buildSite({
      ...siteConfig,
      build: { ...siteConfig.build, outputDir, cacheDir, incremental: false }
    }, process.cwd());
    const rootCanonical = new URL("/", siteConfig.site.url).href;
    const homepage = await readFile(join(outputDir, "index.html"), "utf8");
    assert.ok(homepage.includes(`<link rel="canonical" href="${rootCanonical}">`));
    const sitemap = await readFile(join(outputDir, "sitemap.xml"), "utf8");
    assert.ok(sitemap.includes(`<loc>${rootCanonical}</loc>`));
    assert.ok(!sitemap.includes(`${new URL(siteConfig.site.url).origin}/pages/home/`));
    const index = await readFile(join(outputDir, "design-lab", "index.html"), "utf8");
    assert.equal((index.match(/href="\/design-lab\/[a-z0-9-]+\/"/g) || []).length, 60);
    for (const shelf of ["editorial", "field", "engineering", "experiments", "space", "archive"]) assert.match(index, new RegExp(`id="exhibition-${shelf}"`));
    const exercisedLayouts = new Set();
    for (const preset of Object.values(DESIGN_PRESETS)) {
      const html = await readFile(join(outputDir, "design-lab", preset.id, "index.html"), "utf8");
      assert.match(html, new RegExp(`data-ep-design="${preset.id}"`));
      const pageLayout = html.match(/class="ep-article-layout ep-page-layout--([a-z-]+)/)?.[1];
      if (pageLayout) exercisedLayouts.add(pageLayout);
      assert.match(html, /<main\b/);
      assert.match(html, /id="main-content"/);
      assert.doesNotMatch(html, /visual editor|drag.?and.?drop builder|timeline editor/i);
    }
    assert.deepEqual(Object.keys(CANVAS_LAYOUTS).filter((layout) => !exercisedLayouts.has(layout)), [], "all forty Canvas layouts must be exercised by at least one complete showcase page");
    const motion = await readFile(join(outputDir, "design-lab", "kinetic-typography", "index.html"), "utf8");
    assert.match(motion, /ep-experience\.[a-f0-9]+\.js/);
    const infinite = await readFile(join(outputDir, "design-lab", "infinite-atelier", "index.html"), "utf8");
    assert.match(infinite, /ep-experience\.[a-f0-9]+\.js/);
    assert.match(infinite, /ep-layout--infinite-canvas/);
    const network = await readFile(join(outputDir, "design-lab", "knowledge-atlas", "index.html"), "utf8");
    assert.match(network, /ep-layout--knowledge-network/);
    assert.match(network, /ep-experience\.[a-f0-9]+\.js/);
    const generated = await readFile(join(outputDir, "design-lab", "generative-geometry", "index.html"), "utf8");
    assert.match(generated, /ep-generative-field/);
    assert.match(generated, /ep-experience\.[a-f0-9]+\.js/);
    const asymmetric = await readFile(join(outputDir, "design-lab", "de-stijl", "index.html"), "utf8");
    assert.match(asymmetric, /--ep-item-col:1/);
    assert.match(asymmetric, /--ep-item-span:7/);
    const isometric = await readFile(join(outputDir, "design-lab", "isometric-world", "index.html"), "utf8");
    assert.match(isometric, /--ep-item-z:96px/);
    const archive = await readFile(join(outputDir, "design-lab", "digital-archive", "index.html"), "utf8");
    assert.match(archive, /EdgePress v2：Markdown 驱动的静态出版/);
    assert.doesNotMatch(archive, /2024 · 架构起点|2025 · 运行变化/);
    const gallery = await readFile(join(outputDir, "design-lab", "spatial-gallery", "index.html"), "utf8");
    assert.match(gallery, /desk-fan\.glb/);
    assert.match(gallery, /ep-spatial\.[a-f0-9]+\.js/);
    const staticPage = await readFile(join(outputDir, "design-lab", "public-information", "index.html"), "utf8");
    assert.doesNotMatch(staticPage, /ep-experience\.[a-f0-9]+\.js|ep-spatial\.[a-f0-9]+\.js/);
    const model = await readFile(join(outputDir, "design-lab", "cobalt-engineering", "index.html"), "utf8");
    assert.match(model, /ep-glb\.[a-f0-9]+\.js/);
    assert.match(model, /desk-fan\.glb/);
    const plugin = await readFile(join(outputDir, "pages", "plugin-guide", "index.html"), "utf8");
    assert.match(plugin, /data-ep-component="signal-field"/);
    assert.match(plugin, /data-signal-node="markdown"/);
    assert.match(plugin, /data-signal-from="markdown" data-signal-to="parser"/);
    assert.match(plugin, /data-signal-level/);
    assert.match(plugin, /ep-site-signal-field-runtime\.[a-f0-9]+\.js/);
    const pluginStyles = [...plugin.matchAll(/<link rel="stylesheet" href="(\/assets\/[^\"]+\.css)">/g)];
    const pluginCss = await Promise.all(pluginStyles.map(([, path]) => readFile(join(outputDir, path.slice(1)), "utf8")));
    assert.ok(pluginCss.some((source) => source.includes(".ep-signal-field__stage")), "the route-specific stylesheet bundle contains the live component styles");
    const ordinaryPage = await readFile(join(outputDir, "pages", "about", "index.html"), "utf8");
    assert.doesNotMatch(ordinaryPage, /ep-site-signal-field(?:-runtime)?\.[a-f0-9]+/);
    const ordinaryStyles = [...ordinaryPage.matchAll(/<link rel="stylesheet" href="(\/assets\/[^\"]+\.css)">/g)];
    const ordinaryCss = await Promise.all(ordinaryStyles.map(([, path]) => readFile(join(outputDir, path.slice(1)), "utf8")));
    assert.ok(ordinaryCss.every((source) => !source.includes(".ep-signal-field__stage")), "ordinary pages do not ship the plugin CSS");
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
