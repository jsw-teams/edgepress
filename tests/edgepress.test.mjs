import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { runInNewContext } from "node:vm";
import baseConfig from "../site.config.js";
import { parseFrontmatter, parseYaml, renderMarkdown } from "../src/content.js";
import { buildSite } from "../src/build.js";

test("frontmatter, standard Markdown, and Markdoc components render safely", () => {
  const parsed = parseFrontmatter('---\ntitle: "A title"\ntags:\n  - one\n  - two\n---\n\n# Hello');
  assert.equal(parsed.data.title, "A title");
  assert.deepEqual(parsed.data.tags, ["one", "two"]);
  assert.match(parsed.body, /# Hello/);

  const structured = parseFrontmatter('---\r\nitems:\r\n  - title: "First"\r\n    tags: [one, two]\r\n  - title: Second\r\n---\r\nText');
  assert.deepEqual(structured.data.items, [{ title: "First", tags: ["one", "two"] }, { title: "Second" }]);
  assert.deepEqual(parseYaml("projects:\n  - name: Notes"), { projects: [{ name: "Notes" }] });

  const rendered = renderMarkdown('{% slot name="hero" %}\n# Welcome\n{% /slot %}\n\nA <script>alert(1)</script> paragraph.\n\n{% badge label="Ready" tone="success" /%}');
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(rendered.html, /class="ep-badge ep-badge--success"/);
  assert.match(rendered.slots.hero, /<h1 id="welcome">Welcome<\/h1>/);
  assert.throws(() => renderMarkdown('{% entry onclick="run" %}\nContent\n{% /entry %}'), /entry|attribute/i);
  assert.throws(() => renderMarkdown('{% button label="Open" href="javascript:alert(1)" /%}'), /Unsafe URL|href/i);
});

test("nested Markdoc components render named slots and theme blocks", () => {
  const source = '{% collection id="projects" layout="grid" cols=3 gap="large" surface="raised" %}\n' +
    '{% slot name="items" %}\n' +
    '{% entry id="field-notes" variant="featured" ratio="7:5" %}\n' +
    '{% slot name="eyebrow" %}\n{% icon name="code" /%} {% badge label="Open source" tone="brand" /%}\n{% /slot %}\n' +
    '{% slot name="body" %}\n### Field notes\nReadable Markdown.\n{% /slot %}\n' +
    '{% slot name="actions" %}\n{% button label="View notes" href="/notes/" variant="primary" /%}\n{% /slot %}\n' +
    '{% /entry %}\n{% /slot %}\n{% /collection %}';
  const { html } = renderMarkdown(source);
  assert.match(html, /ep-block--collection ep-layout--grid/);
  assert.match(html, /ep-block__slot ep-block__slot--body/);
  assert.match(html, /data-ep-cols="3"/);
  assert.match(html, /data-ep-ratio="7:5"/);
  assert.match(html, /ep-ratio-7-5/);
  assert.match(html, /ep-block__slot--eyebrow/);
  assert.match(html, /data-ep-icon=/);
  assert.match(html, /ep-button--primary/);
  assert.match(renderMarkdown('{% collection layout="stack" %}\n{% entry %}\n{% details label="More" %}\nText\n{% /details %}\n{% /entry %}\n{% /collection %}').html, /<details/);

  const custom = renderMarkdown('{% pullquote %}\nA quotation.\n{% /pullquote %}', { themeBlocks: { pullquote: { tag: "blockquote", className: "journal-pullquote" } } });
  assert.match(custom.html, /<blockquote class="ep-block ep-block--pullquote ep-layout--pullquote journal-pullquote"/);
  const split = renderMarkdown('{% section layout="split" %}\n{% slot name="body" %}\n# Main\n\nIntro\n{% /slot %}\n{% slot name="aside" %}\n## Context\n\nAside\n{% /slot %}\n{% /section %}').html;
  assert.match(split, /ep-layout__primary[^>]*>[\s\S]*<h1/);
  assert.match(split, /ep-layout__secondary[^>]*>[\s\S]*<h2/);
  assert.throws(() => renderMarkdown('{% hero %}\nText\n{% /hero %}'), /tag|unknown/i);
  assert.throws(() => renderMarkdown('{% notice tone="danger" /%}', { themeBlocks: { notice: { attributes: { tone: { type: "enum", values: ["note", "warning"] } } } }), /notice|tone|value/i);
});

test("tabs, disclosures, and typed mounts compile to accessible safe markup", () => {
  const source = '{% tabs id="course-sections" label="Course content" %}\n' +
    '{% panel label="Overview" %}\n## Overview\nContent\n{% /panel %}\n' +
    '{% panel label="Practice" %}\n## Practice\nContent\n{% /panel %}\n{% /tabs %}\n' +
    '{% accordion %}\n{% entry title="First" %}\nAnswer\n{% /entry %}\n' +
    '{% entry title="Second" %}\nAnswer\n{% /entry %}\n{% /accordion %}\n' +
    '{% details label="More" %}\nFurther reading\n{% /details %}\n' +
    '{% mount widget="course-progress" label="Course progress" track="language" maxUnits=12 /%}';
  const { html } = renderMarkdown(source);
  assert.match(html, /role="tablist" aria-label="Course content"/);
  assert.match(html, /role="tabpanel"/);
  assert.match(html, /<details class="ep-block__entry">/);
  assert.match(html, /<summary[^>]*>First<\/summary>/);
  assert.match(html, /data-ep-mount="course-progress"/);
  assert.match(html, /data-ep-props="\{&quot;track&quot;:&quot;language&quot;,&quot;maxUnits&quot;:12\}"/);
  assert.throws(() => renderMarkdown('{% mount label="Missing" /%}'), /requires a valid widget name/);
  assert.throws(() => renderMarkdown('{% mount widget="upload" onload="run" /%}'), /onload|attribute/i);
});

test("tilde code fences are preserved and code is escaped", () => {
  const { html } = renderMarkdown("~~~js\nconst html = '<script>';\n~~~");
  assert.match(html, /language-js/);
  assert.match(html, /&lt;script&gt;/);
});

test("the slow-load notice waits for an explicit weak-network or data-saving signal", async () => {
  const source = await readFile(new URL("../src/plugins/data-saver/bootstrap.js", import.meta.url), "utf8");
  const execute = (saveData, effectiveType) => {
    const timers = [];
    const children = [];
    const config = {
      siteId: "fixture.example", mode: "auto", fallbackAfterMs: 1,
      loadingFallbackTitle: "Still loading", loadingFallbackMessage: "Taking longer",
      tryDataSaver: "Use less data"
    };
    const meta = { content: Buffer.from(JSON.stringify(config)).toString("base64") };
    const element = (tag) => ({ tag, children: [], dataset: {}, addEventListener() {}, setAttribute() {}, append(...nodes) { this.children.push(...nodes); }, remove() {} });
    const body = { append(node) { children.push(node); } };
    runInNewContext(source, {
      atob, TextDecoder,
      document: {
        readyState: "loading", body, documentElement: { dataset: {} },
        querySelector: (selector) => selector === 'meta[name="ep-data-saver-config"]' ? meta : null,
        createElement: element
      },
      navigator: { connection: { saveData, effectiveType } },
      window: { addEventListener() {} },
      localStorage: { getItem() { return null; }, setItem() {} },
      location: { hostname: "fixture.example", reload() {} },
      setTimeout(callback) { timers.push(callback); }
    });
    for (const timer of timers) timer();
    return children;
  };
  assert.equal(execute(false, "4g").length, 0);
  assert.equal(execute(true, "4g").length, 1);
  assert.equal(execute(false, "2g").length, 1);
});

test("static build keeps SEO, language alternates, media previews, and no editor payload", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-markdown-build-"));
  const contentDir = join(root, "content");
  const themesDir = join(root, "themes");
  const outputDir = join(root, "dist");
  const cacheDir = join(root, ".edgepress");
  try {
    await mkdir(join(contentDir, "pages"), { recursive: true });
    await cp(resolve("themes/default"), join(themesDir, "default"), { recursive: true });
    await writeFile(join(contentDir, "pages", "home-en.md"), [
      "---", "title: Field notes", "lang: en", "url: /", "homepage: true", "translationKey: home", "description: A site made of Markdown.", "---", "",
      "# Field notes", "", "![A clear mountain path](/trail.webp)", "", "{% mount widget=\"map\" label=\"Map\" endpoint=\"https://maps.example.test\" /%}"
    ].join("\n"));
    await writeFile(join(contentDir, "pages", "home-zh.md"), [
      "---", "title: 田野筆記", "lang: zh-TW", "url: /zh-tw/", "homepage: true", "translationKey: home", "description: 以 Markdown 編寫的網站。", "---", "",
      "# 田野筆記", "", "內容持續更新。"
    ].join("\n"));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, title: "Fixture", url: "https://fixture.example", language: "en", description: "A test site" },
      theme: { name: "default" },
      i18n: { defaultLanguage: "en", autoDetect: true },
      plugins: { search: { enabled: false }, rss: { enabled: false }, sitemap: { enabled: true }, toc: { enabled: false } },
      privacy: { consent: { enabled: false }, dataSaver: { enabled: true, mode: "auto" } },
      build: { ...baseConfig.build, contentDir, themesDir, outputDir, cacheDir, staticDir: null, assetsDir: null, incremental: false }
    };
    await buildSite(config, root);
    const home = await readFile(join(outputDir, "index.html"), "utf8");
    assert.match(home, /<a class="ep-skip-link" href="#main-content">Skip to main content<\/a>/);
    assert.match(await readFile(join(outputDir, "zh-tw", "index.html"), "utf8"), /跳至主要內容/);
    assert.match(home, /<link rel="canonical" href="https:\/\/fixture\.example\//);
    assert.match(home, /property="og:title" content="Field notes"/);
    assert.match(home, /application\/ld\+json/);
    assert.match(home, /hreflang="zh-TW"/);
    assert.match(home, /data-ep-mount="map"/);
    assert.match(home, /data-ep-media-src="\/trail\.webp"/);
    assert.match(home, /ep-data-saver-bootstrap\.[a-f0-9]+\.js/);
    assert.doesNotMatch(home, /__edgepress\/(?:edit|api)|editor\.js|bootstrap\.min\.css|site\.plugins\.json/);
    assert.match(await readFile(join(outputDir, "sitemap.xml"), "utf8"), /https:\/\/fixture\.example\/zh-tw\//);
    assert.match(await readFile(join(outputDir, "llms.txt"), "utf8"), /Field notes/);
    const assets = await readdir(join(outputDir, "assets"));
    assert.ok(assets.some((name) => name.startsWith("ep-data-saver-") && name.endsWith(".js")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
