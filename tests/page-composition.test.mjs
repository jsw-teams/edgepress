import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSite } from "../src/build.js";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "edgepress-compose-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "package.json"), '{"type":"module"}');
  const contentDir = join(root, "content");
  const outputDir = join(root, "dist");
  const themesDir = join(root, "themes");
  await mkdir(join(contentDir, "posts"), { recursive: true });
  await mkdir(join(contentDir, "pages"), { recursive: true });
  await mkdir(themesDir, { recursive: true });
  await cp(resolve("themes/canvas"), join(themesDir, "canvas"), { recursive: true });
  const write = (kind, file, content) => writeFile(join(contentDir, kind, file + ".md"), content);
  const html = (...parts) => readFile(join(outputDir, ...parts, "index.html"), "utf8");
  const config = {
    site: { title: "Composition", language: "en", url: "https://compose.example" },
    components: { consent: false, search: false, rss: false, sitemap: false, toc: { enabled: true } },
    theme: { name: "canvas" },
    build: { contentDir, outputDir, themesDir, cacheDir: join(root, "cache"), incremental: true }
  };
  return { root, write, html, config, themesDir };
}

test("Canvas omits the empty sidebar, preserving the article TOC and author and theme extension slots", async (t) => {
  const { root, write, html, config, themesDir } = await fixture(t);
  await write("pages", "empty-toc", "---\ntitle: Landing section\nurl: /no-toc/\ntoc: true\n---\n\n## Landing section\n\nNo surviving heading.\n");
  await write("posts", "long", "---\ntitle: Reading with contents\nurl: /long/\n---\n\nAuthor introduction.\n\n## Section one\n\nExample prose.\n");
  await write("pages", "sidebar", "---\ntitle: Document sidebar\nurl: /sidebar/\n---\n\n{% slot name=\"sidebar\" %}\nSidebar chosen by author.\n{% /slot %}\n\nDocument content.\n");
  await write("pages", "hook", "---\ntitle: Hook sidebar\nurl: /hook/\n---\n\nNo author-side slot.\n");
  await mkdir(join(themesDir, "derived"));
  await writeFile(join(themesDir, "derived", "theme.json"), JSON.stringify({ name: "derived", version: "1.0.0", extends: "canvas" }));
  await writeFile(join(themesDir, "derived", "theme.hooks.js"), "export default { provideSlots({page}) { return page.title === 'Hook sidebar' ? { sidebar: '<p>Theme hook sidebar.</p>' } : page.title === 'Landing section' ? { sidebar: '  <!-- empty hook -->\\n' } : {}; } };");
  await buildSite({ ...config, theme: { name: "derived" } }, root);
  const empty = await html("no-toc");
  assert.match(empty, /class="ep-article-layout ep-page-layout--long-read"/);
  assert.doesNotMatch(empty, /class="ep-page-aside"|data-ep-toc|ep-toc\.[0-9a-f]+\.(js|css)/);
  assert.match(empty, /<h1>Landing section<\/h1>[\s\S]*No surviving heading/);
  const long = await html("long");
  assert.match(long, /class="ep-article-layout ep-page-layout--long-read"/);
  assert.doesNotMatch(long, /ep-article-layout--with-sidebar/);
  assert.match(long, /<main\b[\s\S]*data-ep-toc[\s\S]*<article\b[\s\S]*<\/main>/);
  const longBody = long.slice(long.indexOf("<body"));
  assert.equal((longBody.match(/data-ep-toc\b/g) || []).length, 1);
  assert.match(long, /<h1>Reading with contents<\/h1>[\s\S]*Author introduction\./);
  assert.match(await html("sidebar"), /class="ep-page-aside"[^>]*>[\s\S]*?Sidebar chosen by author/);
  assert.match(await html("hook"), /class="ep-page-aside"[^>]*>[\s\S]*?Theme hook sidebar/);
});

test("page design.layout changes the rendered page layout class and page rules cover the full layout registry", async (t) => {
  const { root, write, html, config } = await fixture(t);
  await write("pages", "spatial", "---\ntitle: Spatial guide\nurl: /spatial/\ndesign:\n  preset: modern-product\n  layout: orbital\n---\n\n## Central object\n\nA central reading section.\n\n## Related object\n\nA related section.\n");
  await buildSite(config, root);
  const output = await html("spatial");
  assert.match(output, /data-ep-design-layout="orbital"/);
  assert.match(output, /class="ep-article-layout ep-page-layout--orbital"/);
  const css = await readFile(resolve("themes/canvas/assets/design-presets.css"), "utf8");
  for (const layout of ["long-read", "editorial-columns", "newspaper", "swiss-grid", "free-composition", "marginalia", "full-bleed-story", "zine-spread", "book-pages", "comic-panels", "scroll-chapters", "horizontal-sequence", "hybrid-story", "storyboard", "continuous-scroll", "timeline", "media-chapters", "data-story", "experiment", "branching-story", "depth-layers", "exhibition", "infinite-canvas", "spatial-map", "isometric", "architectural-section", "assembly", "knowledge-network", "organic-composition", "orbital", "project-index", "archive", "encyclopedia", "research-desk", "engineering-console", "public-entry", "task-flow", "dual-screen", "inline-expansion", "constraint-canvas"]) {
    assert.match(css, new RegExp(`\\.ep-article-layout\\.ep-page-layout--${layout}\\b`), `${layout} must have page-level rendering behavior`);
  }
});

test("only Canvas's implicit recent feed yields to an unfiltered native authored post index", async (t) => {
  const { root, write, html, config } = await fixture(t);
  await write("posts", "one", "---\ntitle: First source post\nurl: /first-post/\ncategory: introductions\n---\n\nAn example post.\n");
  const header = "---\ntitle: Index\nurl: /\nhomepage: true\n---\n\n# Index\n\n";
  const collection = '{% collection id="articles" from="posts" layout="list" /%}';
  await write("pages", "home", header + collection);
  await buildSite(config, root);
  const original = await html();
  assert.equal((original.match(/href="\/first-post\/"/g) || []).length, 1);
  assert.doesNotMatch(original, /class="ep-home-feed"/);

  await write("posts", "two", "---\ntitle: Second source post\nurl: /second-post/\ncategory: other\n---\n\nAn added post.\n");
  await buildSite(config, root);
  assert.equal(((await html()).match(/href="\/second-post\/"/g) || []).length, 1, "index refreshes even with unchanged home source");

  await buildSite({ ...config, homeFeed: { enabled: true } }, root);
  assert.equal(((await html()).match(/href="\/first-post\/"/g) || []).length, 2, "explicitly enabled feed stays");
  await write("pages", "home", header + '{% collection id="articles" from="posts" category="introductions" layout="list" /%}');
  await buildSite(config, root);
  assert.match(await html(), /class="ep-home-feed"/, "a filtered list does not replace recent posts");
  await write("pages", "home", header + '[First source post](/first-post/)\n\n[Same link, different context](/first-post/)');
  await buildSite({ ...config, homeFeed: { enabled: false } }, root);
  assert.equal(((await html()).match(/href="\/first-post\/"/g) || []).length, 2, "intentional authored links stay unchanged");
});

test("plain body text is available for metadata but does not reappear in the Canvas page header", async (t) => {
  const { root, write, html, config } = await fixture(t);
  await write("pages", "plain", "---\ntitle: Plain guide\nurl: /plain/\n---\n\nInstructions belong in the body.\n");
  await write("pages", "authored", "---\ntitle: Authored guide\nurl: /authored/\ndescription: A deliberate deck.\n---\n\nA deliberate deck.\n\nDetails belong in the body.\n");
  await buildSite(config, root);
  const plain = await html("plain");
  assert.match(plain, /<meta name="description" content="Instructions belong in the body\."/);
  assert.match(plain, /<header class="ep-page-header"><div><h1>Plain guide<\/h1><\/div><\/header>\s*<p>Instructions belong in the body\.<\/p>/);
  const authored = await html("authored");
  assert.match(authored, /<header class="ep-page-header"><div><h1>Authored guide<\/h1><p>A deliberate deck\.<\/p><\/div><\/header>\s*<p>Details belong in the body\.<\/p>/);
});
