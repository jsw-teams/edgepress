import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, rm, mkdir, writeFile, mkdtemp } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";
import { ELEMENTS_MARKER } from "../src/content.js";

const repositoryRoot = resolve(process.cwd());

test("Motion assets are emitted only for animated pages and are removed when no animation remains", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-motion-build-"));
  const contentDir = join(siteDir, "content");
  const outputDir = join(siteDir, "dist");
  const cacheDir = join(siteDir, ".edgepress");
  const pageFile = join(contentDir, "posts", "motion.md");
  const blocksFile = join(contentDir, "posts", "motion.blocks.json");
  const config = {
    ...baseConfig,
    plugins: {
      search: { enabled: false },
      consent: { enabled: false },
      rss: { enabled: false },
      sitemap: { enabled: false },
      toc: { enabled: false },
      dataSaver: { enabled: false }
    },
    site: { ...baseConfig.site, language: "en", url: "https://motion.example.test" },
    build: {
      ...baseConfig.build,
      contentDir: "content",
      themesDir: resolve(repositoryRoot, "themes"),
      outputDir: "dist",
      cacheDir: ".edgepress"
    }
  };
  const animation = {
    trigger: { type: "manual" },
    playback: { speed: 1, repeat: 1, direction: "normal", fill: "both", easing: "linear" },
    timeline: {
      duration: 400,
      tracks: [{
        target: "self",
        property: "opacity",
        start: 30,
        duration: 240,
        keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }]
      }]
    }
  };

  try {
    await mkdir(join(contentDir, "pages"), { recursive: true });
    await mkdir(join(contentDir, "posts"), { recursive: true });
    await writeFile(join(contentDir, "pages", "home.md"), [
      "---", "title: Static home", "lang: en", "url: /", "homepage: true", "---", "",
      "# Static home", ""
    ].join("\n"));
    await writeFile(pageFile, [
      "---", "title: Motion page", "date: 2026-11-29", "lang: en", "url: /posts/motion/", "blocks: motion.blocks.json", "---", "",
      "# Motion page", "", ELEMENTS_MARKER, ""
    ].join("\n"));
    await writeFile(blocksFile, JSON.stringify({ version: 1, elements: [{ id: "motion-box", type: "container", animation }] }));

    await buildSite(config, siteDir);
    const home = await readFile(join(outputDir, "index.html"), "utf8");
    const animated = await readFile(join(outputDir, "posts", "motion", "index.html"), "utf8");
    assert.doesNotMatch(home, /ep-motion\.[a-f0-9]+\.js|ep-animations\.[a-f0-9]+\.js/);
    const motionAsset = animated.match(/src="\/assets\/(ep-motion\.[a-f0-9]+\.js)"/)?.[1];
    const runtimeAsset = animated.match(/src="\/assets\/(ep-animations\.[a-f0-9]+\.js)"/)?.[1];
    assert.ok(motionAsset, "animated page should load the fingerprinted Motion runtime");
    assert.ok(runtimeAsset, "animated page should load the EdgePress animation runtime");
    assert.ok(animated.indexOf(motionAsset) < animated.indexOf(runtimeAsset), "Motion must execute before the animation runtime");
    assert.match(await readFile(join(outputDir, "assets", motionAsset), "utf8"), /Motion/);
    assert.equal((await readdir(join(outputDir, "assets"))).filter((name) => name.startsWith("ep-motion.")).length, 1);

    await writeFile(blocksFile, JSON.stringify({ version: 1, elements: [{ id: "motion-box", type: "container" }] }));
    await buildSite(config, siteDir);
    const withoutAnimation = await readFile(join(outputDir, "posts", "motion", "index.html"), "utf8");
    assert.doesNotMatch(withoutAnimation, /ep-motion\.[a-f0-9]+\.js|ep-animations\.[a-f0-9]+\.js/);
    assert.equal((await readdir(join(outputDir, "assets"))).some((name) => name.startsWith("ep-motion.")), false);
  } finally {
    await rm(siteDir, { recursive: true, force: true });
  }
});
