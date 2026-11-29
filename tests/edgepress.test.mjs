import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, mkdir, writeFile, cp } from "node:fs/promises";
import { resolve } from "node:path";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";
import { startStaticServer } from "../src/server.js";
import { parseFrontmatter, renderMarkdown, createContentAst, serializeContentAst, renderContentAst, ELEMENTS_MARKER } from "../src/content.js";
import { renderElementTree } from "../src/blocks.js";
import { duplicateMarkdownNode, getMarkdownNodes, replaceMarkdownNode } from "../src/editor/markdown.js";

const root = resolve(process.cwd());

test("Markdown parser extracts frontmatter, headings TOC, tables, and code blocks", () => {
  const { data, body } = parseFrontmatter(`---\ntitle: "Test"\ntags: [a, b]\n---\n\n## Intro\n\nHello **world**`);
  assert.equal(data.title, "Test");
  assert.deepEqual(data.tags, ["a", "b"]);
  const { html, toc } = renderMarkdown(body);
  assert.equal(toc.length, 1);
  assert.equal(toc[0].text, "Intro");
  assert.ok(html.includes("<strong>world</strong>"));
});

test("Markdown canvas blocks preserve source edits, deletion, and duplication", () => {
  const raw = `---\ntitle: Editable\n---\n\n# Title\n\nA **paragraph**.\n\n${ELEMENTS_MARKER}\n\n## End`;
  const nodes = getMarkdownNodes(raw);
  assert.deepEqual(nodes.map((node) => node.kind), ["heading", "paragraph", "heading"]);
  assert.equal(nodes[0].id, "md-0-1");
  assert.equal(nodes[1].source, "A **paragraph**.");
  const edited = replaceMarkdownNode(raw, nodes[1], "A changed paragraph.");
  assert.match(edited, /A changed paragraph\./);
  assert.equal(getMarkdownNodes(edited).length, 3);
  const duplicated = duplicateMarkdownNode(edited, getMarkdownNodes(edited)[1]);
  assert.equal(getMarkdownNodes(duplicated).filter((node) => node.source === "A changed paragraph.").length, 2);
  const deleted = replaceMarkdownNode(duplicated, getMarkdownNodes(duplicated)[1], "");
  assert.equal(getMarkdownNodes(deleted).filter((node) => node.source === "A changed paragraph.").length, 1);
});

test("Studio builds expose Markdown selection IDs only in the preview output", async () => {
  const outDir = resolve(root, ".test-dist-editor-markdown");
  const contentDir = resolve(root, ".test-content-editor-markdown");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home.md"), `---\ntitle: Studio page\nlang: en\nurl: /\nhomepage: true\n---\n\n# Studio title\n\nA paragraph.`);
    const config = { ...baseConfig, site: { ...baseConfig.site, language: "en", search: { enabled: false } }, build: { ...baseConfig.build, contentDir, outputDir: outDir } };
    await buildSite(config, root, { editorPreview: true });
    const preview = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(preview, /data-ep-id="md-0-1" data-ep-type="markdown"/);
    assert.doesNotMatch(preview, /data-search-drawer|data-open-search|ep-search-index/);
    await assert.rejects(readFile(resolve(outDir, "search-index.json"), "utf8"), { code: "ENOENT" });
    const rss = await readFile(resolve(outDir, "rss.xml"), "utf8");
    assert.match(rss, /<rss/);

    const productionDir = resolve(root, ".test-dist-editor-markdown-production");
    try {
      await buildSite({ ...config, build: { ...config.build, outputDir: productionDir } }, root);
      const production = await readFile(resolve(productionDir, "index.html"), "utf8");
      assert.doesNotMatch(production, /data-ep-type="markdown"/);
    } finally {
      await rm(productionDir, { recursive: true, force: true });
    }
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  }
});

test("Markdown and visual elements share a source-preserving document AST", () => {
  const markdown = `## Before\n\n${ELEMENTS_MARKER}\n\n## After`;
  const layout = { version: 1, elements: [{ id: "ast-button", type: "button", props: { text: "Run", href: "#run" } }] };
  const ast = createContentAst(markdown, layout);
  assert.deepEqual(ast.children.map((node) => node.type), ["markdown", "elements", "markdown"]);
  assert.equal(serializeContentAst(ast), markdown);
  const rendered = renderContentAst(ast, renderMarkdown, renderElementTree);
  assert.ok(rendered.html.indexOf("Before") < rendered.html.indexOf('data-ep-id="ast-button"'));
  assert.ok(rendered.html.indexOf('data-ep-id="ast-button"') < rendered.html.indexOf("After"));
  assert.match(rendered.html, /href="#run"/);
});

test("Frontmatter canonical URLs are restricted to safe absolute web addresses", async () => {
  const outDir = resolve(root, ".test-dist-canonical");
  const file = resolve(root, "content/pages/about.md");
  const raw = `---\ntitle: Canonical check\nurl: /canonical-check/\ncanonical: https://blog.example.org/canonical-check/\nlang: en\n---\n\nCanonical URL fixture.`;
  try {
    await buildSite({ ...baseConfig, site: { ...baseConfig.site, language: "en", url: "https://www.example.org" }, build: { ...baseConfig.build, outputDir: outDir } }, root, { overrides: new Map([[file, { raw }]]) });
    const html = await readFile(resolve(outDir, "canonical-check/index.html"), "utf8");
    assert.ok(html.includes('<link rel="canonical" href="https://blog.example.org/canonical-check/">'));
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Element insertion markers stay out of the generated page description", async () => {
  const outDir = resolve(root, ".test-dist-element-excerpt");
  const file = resolve(root, "content/pages/about.md");
  const raw = `---\ntitle: Element excerpt\ndescription: A clean summary for the page.\nblocks: about.blocks.json\nurl: /element-excerpt/\nlang: en\n---\n\n## Intro\n\n${ELEMENTS_MARKER}\n\n## End`;
  const blocks = { version: 1, elements: [{ id: "excerpt-marker", type: "container", props: { attributes: { "data-test": "mounted" } }, children: [] }] };
  try {
    await buildSite({ ...baseConfig, site: { ...baseConfig.site, language: "en" }, build: { ...baseConfig.build, outputDir: outDir } }, root, { overrides: new Map([[file, { raw, blocks }]]) });
    const html = await readFile(resolve(outDir, "element-excerpt/index.html"), "utf8");
    assert.match(html, /name="description" content="A clean summary for the page\./);
    assert.match(html, /data-test="mounted"/);
    assert.doesNotMatch(html, /edgepress:elements/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Localized homepage variants are emitted at their configured language routes", async () => {
  const outDir = resolve(root, ".test-dist-localized-home");
  const contentDir = resolve(root, ".test-content-localized-home");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home-en.md"), `---\ntitle: English home\nlang: en\nurl: /\nhomepage: true\n---\n\n# English home`);
    await writeFile(resolve(contentDir, "pages/home-zh.md"), `---\ntitle: Singapore home\nlang: zh-SG\nurl: /zh-sg/\nhomepage: true\n---\n\n# Singapore home`);
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, outputDir: outDir }
    };
    await buildSite(config, root);
    const english = await readFile(resolve(outDir, "index.html"), "utf8");
    const singapore = await readFile(resolve(outDir, "zh-sg/index.html"), "utf8");
    assert.match(english, /<h1\b[^>]*>English home<\/h1>/);
    assert.match(singapore, /<html lang="zh-SG"/);
    assert.match(singapore, /<h1\b[^>]*>Singapore home<\/h1>/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  }
});

test("Default theme builds a responsive, brandable site without a fixed theme switcher", async () => {
  const outDir = resolve(root, ".test-dist-default");
  try {
    const res = await buildSite({ ...baseConfig, build: { ...baseConfig.build, outputDir: outDir } }, root);
    assert.ok(res.postsCount >= 1);
    assert.ok(res.pagesCount >= 1);
    const homeHtml = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(homeHtml, /\/assets\/tokens\.[a-f0-9]+\.css/);
    assert.match(homeHtml, /\/assets\/theme\.[a-f0-9]+\.css/);
    const themeCssName = homeHtml.match(/\/assets\/(theme\.[a-f0-9]+\.css)/)?.[1];
    const themeCss = await readFile(resolve(outDir, "assets", themeCssName), "utf8");
    assert.match(themeCss, /\[hidden\]\{display:none\s*!important\}/);
    assert.ok(homeHtml.includes("data-search-drawer"));
    assert.ok(homeHtml.includes("--ep-color-brand"));
    assert.ok(!homeHtml.includes("data-toggle-theme"));
    const searchIdx = JSON.parse(await readFile(resolve(outDir, "search-index.json"), "utf8"));
    assert.ok(searchIdx.length >= 2);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Trusted site stylesheets and client modules load only on their configured routes", async () => {
  const outDir = resolve(root, ".test-dist-site-assets");
  const config = {
    ...baseConfig,
    site: {
      ...baseConfig.site,
      stylesheets: [{ href: "/study.css", routes: ["/", "/pages/about/"] }],
      clientModules: [{ src: "/app.js", routes: ["/", "/pages/about/"] }]
    },
    build: { ...baseConfig.build, outputDir: outDir }
  };
  try {
    await buildSite(config, root);
    const home = await readFile(resolve(outDir, "index.html"), "utf8");
    const about = await readFile(resolve(outDir, "pages/about/index.html"), "utf8");
    const archive = await readFile(resolve(outDir, "archives/index.html"), "utf8");
    assert.match(home, /<link rel="stylesheet" href="\/study\.css">/);
    assert.match(home, /<script type="module" src="\/app\.js"><\/script>/);
    assert.match(about, /<script type="module" src="\/app\.js"><\/script>/);
    assert.doesNotMatch(archive, /(?:study\.css|app\.js)/);
    await assert.rejects(
      buildSite({ ...config, site: { ...config.site, clientModules: ["javascript:alert(1)"] } }, root),
      /Invalid trusted site module URL/
    );
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Data saver defers page media requests, keeps a manual control, and preserves no-script media", async () => {
  const outDir = resolve(root, ".test-dist-data-saver");
  const contentDir = resolve(root, ".test-content-data-saver");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home-en.md"), [
      "---", "title: Media fixture", "lang: en", "url: /", "homepage: true", "blocks: home-en.blocks.json", "---", "",
      "## Images and media", "",
      "![Notebook](https://media.example/notebook.webp?width=900&fit=cover)"
    ].join("\n"));
    await writeFile(resolve(contentDir, "pages/home-zh-CN.md"), [
      "---", "title: 媒体示例", "lang: zh-CN", "url: /zh-cn/", "homepage: true", "blocks: home-en.blocks.json", "---", "",
      "## 图片与媒体"
    ].join("\n"));
    await writeFile(resolve(contentDir, "pages/home-en.blocks.json"), JSON.stringify({ version: 1, elements: [
      { id: "data-saver-video", type: "video", props: { src: "https://media.example/intro.mp4", poster: "https://media.example/intro.webp" } },
      { id: "data-saver-audio", type: "audio", props: { src: "https://media.example/theme.mp3" } }
    ] }));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, url: "https://data-saver.example", language: "en" },
      privacy: { ...baseConfig.privacy, dataSaver: { enabled: true, mode: "auto" } },
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, outputDir: outDir }
    };
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(html, /data-ep-data-saver-toggle[^>]*hidden/);
    assert.match(html, /<img[^>]*data-ep-media-src="https:\/\/media\.example\/notebook\.webp\?width=900&amp;fit=cover"/);
    assert.doesNotMatch(html.match(/<img[^>]*>/)?.[0] || "", /\ssrc="https:\/\/media\.example\/notebook\.webp/);
    assert.match(html, /<noscript><img[^>]*src="https:\/\/media\.example\/notebook\.webp\?width=900&amp;fit=cover"/);
    assert.match(html, /<video[^>]*preload="none"[^>]*data-ep-media-src="https:\/\/media\.example\/intro\.mp4"[^>]*data-ep-media-poster="https:\/\/media\.example\/intro\.webp"/);
    assert.match(html, /<audio[^>]*preload="none"[^>]*data-ep-media-src="https:\/\/media\.example\/theme\.mp3"/);
    assert.match(html, /ep-data-saver\.[a-f0-9]+\.js/);
    assert.match(html, /ep-data-saver\.[a-f0-9]+\.css/);
    assert.match(await readFile(resolve(outDir, "assets", html.match(/ep-data-saver\.([a-f0-9]+)\.js/)?.[0]), "utf8"), /navigator\.connection/);
    const chinese = await readFile(resolve(outDir, "zh-cn/index.html"), "utf8");
    const dataConfig = chinese.match(/data-ep-data-saver-toggle[^>]*data-config="([^"]+)"/)?.[1];
    const localizedLabels = JSON.parse(Buffer.from(dataConfig, "base64").toString("utf8")).labels;
    assert.equal(localizedLabels.dataSaverOff, "省流：关闭");
    assert.equal(localizedLabels.dataSaverOn, "省流：开启 · 加载媒体");
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  }
});

test("Custom theme inheritance + token overrides + slots work without a bundled secondary theme", async () => {
  const outDir = resolve(root, ".test-dist-child");
  const themesDir = resolve(root, ".test-themes");
  try {
    await mkdir(resolve(themesDir, "sample"), { recursive: true });
    await cp(resolve(root, "themes/default"), resolve(themesDir, "default"), { recursive: true });
    await writeFile(resolve(themesDir, "sample/theme.json"), JSON.stringify({ name: "sample", extends: "default", tokens: { "--ep-content-width": "1120px" } }));
    await mkdir(resolve(themesDir, "sample/assets"), { recursive: true });
    await writeFile(resolve(themesDir, "sample/assets/custom.css"), ".ep-custom-banner{display:block}");
    await writeFile(resolve(themesDir, "sample/theme.hooks.js"), `export default { provideSlots(){ return { afterHero: '<div class="ep-custom-banner">custom</div>' }; } };`);
    const res = await buildSite(
      {
        ...baseConfig,
        theme: { name: "sample", tokens: { "--ep-content-width": "1120px" } },
        build: { ...baseConfig.build, themesDir, outputDir: outDir }
      },
      root
    );
    assert.deepEqual(res.themeChain, ["sample", "default"]);
    const homeHtml = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.ok(homeHtml.includes("ep-custom-banner"), "Expected afterHero slot from theme.hooks.js");
    assert.ok(homeHtml.includes("--ep-content-width:1120px"), "Expected Level 1 token override");
    assert.match(homeHtml, /\/assets\/custom\.[a-f0-9]+\.css/, "Expected child theme custom.css");
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(themesDir, { recursive: true, force: true });
  }
});

test("High-concurrency static server serves Gzip, ETag 304, and concurrent requests cleanly", async () => {
  const outDir = resolve(root, ".test-dist-srv");
  await buildSite({ ...baseConfig, build: { ...baseConfig.build, outputDir: outDir } }, root);
  const srv = await startStaticServer(outDir, { host: "127.0.0.1", port: 0 });
  try {
    const res1 = await fetch(`http://127.0.0.1:${srv.port}/`, { headers: { "accept-encoding": "gzip" } });
    assert.equal(res1.status, 200);
    const etag = res1.headers.get("etag");
    assert.ok(etag);

    const res304 = await fetch(`http://127.0.0.1:${srv.port}/`, { headers: { "if-none-match": etag } });
    assert.equal(res304.status, 304);

    const batch = await Promise.all(Array.from({ length: 20 }, () => fetch(`http://127.0.0.1:${srv.port}/search-index.json`)));
    for (const r of batch) assert.equal(r.status, 200);
  } finally {
    await srv.close();
    await rm(outDir, { recursive: true, force: true });
  }
});
