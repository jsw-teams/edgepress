import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import siteConfig from "../site.config.js";
import { DESIGN_PRESETS } from "../src/design-system.js";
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
    const index = await readFile(join(outputDir, "design-lab", "index.html"), "utf8");
    assert.equal((index.match(/href="\/design-lab\/[a-z0-9-]+\/"/g) || []).length, 60);
    for (const preset of Object.values(DESIGN_PRESETS)) {
      const html = await readFile(join(outputDir, "design-lab", preset.id, "index.html"), "utf8");
      assert.match(html, new RegExp(`data-ep-design="${preset.id}"`));
      assert.match(html, /<main\b/);
      assert.match(html, /id="main-content"/);
      assert.doesNotMatch(html, /visual editor|drag.?and.?drop builder|timeline editor/i);
    }
    const motion = await readFile(join(outputDir, "design-lab", "kinetic-typography", "index.html"), "utf8");
    assert.match(motion, /ep-experience\.[a-f0-9]+\.js/);
    const infinite = await readFile(join(outputDir, "design-lab", "infinite-atelier", "index.html"), "utf8");
    assert.match(infinite, /ep-experience\.[a-f0-9]+\.js/);
    assert.match(infinite, /ep-layout--infinite-canvas/);
    const staticPage = await readFile(join(outputDir, "design-lab", "public-information", "index.html"), "utf8");
    assert.doesNotMatch(staticPage, /ep-experience\.[a-f0-9]+\.js|ep-spatial\.[a-f0-9]+\.js/);
    const model = await readFile(join(outputDir, "design-lab", "cobalt-engineering", "index.html"), "utf8");
    assert.match(model, /ep-glb\.[a-f0-9]+\.js/);
    assert.match(model, /desk-fan\.glb/);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
