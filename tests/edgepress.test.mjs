import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, rm, mkdir, writeFile, cp, mkdtemp } from "node:fs/promises";
import { resolve, join, sep } from "node:path";
import { tmpdir } from "node:os";
import baseConfig from "../site.config.js";
import { buildSite } from "../src/build.js";
import { createBuiltInPlugins } from "../src/plugins/index.js";
import { startStaticServer } from "../src/server.js";
import { startEditorServer } from "../src/editor/server.js";
import { parseFrontmatter, renderMarkdown, createContentAst, serializeContentAst, renderContentAst, ELEMENTS_MARKER, NOTION_MARKER } from "../src/content.js";
import { renderElementTree } from "../src/blocks.js";
import { duplicateMarkdownNode, getMarkdownNodes, replaceMarkdownNode } from "../src/editor/markdown.js";
import { markdownSourceFromEditable } from "../src/editor/document-blocks.js";
import { loadTheme, renderTemplate } from "../src/theme-engine.js";
import { codeLanguageIcon, detectCodeLanguage, normalizeCodeLanguage } from "../src/editor/code-language.js";

const root = resolve(process.cwd());

test("Built-in plugins localize and normalize their settings", () => {
  const plugins = createBuiltInPlugins({
    site: { language: "ja-JP", url: "https://example.test" },
    plugins: { search: { enabled: true, maxResults: 99 }, rss: { enabled: true }, sitemap: { enabled: true }, toc: { enabled: true }, dataSaver: { enabled: true, mode: "low" } },
    privacy: { consent: { enabled: true, version: 4, expiryDays: 90, services: [
      { id: "site-metrics", title: "Site metrics", provider: "Example Metrics", category: "analytics", purpose: "Measure site visits.", src: "https://metrics.example.test/client.js" }
    ] } }
  });
  assert.deepEqual(Object.keys(plugins).sort(), ["consent", "dataSaver", "rss", "search", "sitemap", "toc"]);
  assert.equal(plugins.search.enabled, true);
  assert.equal(plugins.search.pageConfig("ja-JP", "ja-JP").open, "検索");
  assert.equal(plugins.search.pageConfig("ja-JP", "ja-JP").maxResults, 30);
  assert.equal(plugins.search.pageConfig("zh-TW", "zh-CN").indexUrl, "/search-index/zh-TW.json");
  assert.equal(plugins.consent.pageConfig("zh-CN").acceptAll, "全部接受");
  assert.equal(plugins.consent.pageConfig("ja-JP").essential, "必須");
  assert.equal(plugins.consent.pageConfig("en").version, 4);
  assert.equal(plugins.consent.pageConfig("en").services[0].id, "site-metrics");
  assert.match(plugins.consent.pageConfig("en").policyHash, /^[a-f0-9]{16}$/);
  assert.equal(plugins.consent.enabled, true);
  assert.equal(plugins.rss.enabled, true);
  assert.equal(plugins.sitemap.enabled, true);
  assert.equal(plugins.toc.enabled, true);
  assert.equal(plugins.toc.pageConfig("ja-JP").title, "目次");
  assert.equal(plugins.dataSaver.enabled, true);
  assert.equal(plugins.dataSaver.pageConfig("zh-CN", "https://example.test").dataSaverManualLoad, "加载媒体");
  assert.equal(plugins.dataSaver.mode, "low");
  assert.match(plugins.consent.pageConfig("ja-JP").gpc, /保存済みの目的別設定は保持/);
  const emptyConsent = createBuiltInPlugins({ site: { language: "en" }, privacy: { consent: { enabled: true, services: [], disclosures: [] } } });
  assert.equal(emptyConsent.consent.enabled, false);
});

test("theme helpers, code highlighting, and lifecycle hooks run through the supported customization API", async () => {
  const themeRoot = await mkdtemp(join(tmpdir(), "edgepress-theme-hooks-"));
  const themeDir = join(themeRoot, "custom");
  await mkdir(join(themeDir, "layouts", "partials"), { recursive: true });
  try {
    await writeFile(join(themeDir, "theme.json"), JSON.stringify({ name: "custom", version: "1" }));
    await writeFile(join(themeDir, "layouts", "base.html"), "<h1>{{page.title}}</h1><div>{{helper:label page.title}}</div><div>{{{helper:markup page.title}}}</div>");
    await writeFile(join(themeDir, "theme.hooks.js"), `export default {
      helpers: {
        label: (value) => \`<span>\${value}</span>\`,
        markup: (value) => \`<strong>\${value}</strong>\`
      },
      highlight: (code, language) => \`<span class="token-\${language}">\${code.replaceAll("<", "&lt;")}</span>\`,
      beforeBuild(context) { context.events.push("before"); },
      afterBuild(context) { context.events.push("after"); }
    };\n`);
    const theme = await loadTheme(themeRoot, "custom");
    const rendered = await theme.render("base", { page: { title: "<Site>" } });
    assert.match(rendered, /<h1>&lt;Site&gt;<\/h1>/);
    assert.match(rendered, /&lt;span&gt;&lt;Site&gt;&lt;\/span&gt;/);
    assert.match(rendered, /<strong><Site><\/strong>/);
    const highlighted = renderMarkdown("```js\nconst x = 1\n```", { highlight: theme.highlightCode });
    assert.match(highlighted.html, /class="token-js"/);
    const context = { events: [] };
    await theme.runHook("beforeBuild", context);
    await theme.runHook("afterBuild", context);
    assert.deepEqual(context.events, ["before", "after"]);
  } finally { await rm(themeRoot, { recursive: true, force: true }); }
});

test("edgepress d runs only the configured command from the site root and returns its status", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-deploy-"));
  const tempRoot = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(tempRoot), "deployment fixture must stay in the temp directory");
  const marker = join(siteDir, "deployment-ran.txt");
  const script = `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, process.cwd()); process.exitCode = 7;`;
  const config = {
    deploy: {
      command: [process.execPath, "--input-type=module", "-e", script]
    }
  };

  try {
    await writeFile(join(siteDir, "site.config.js"), `export default ${JSON.stringify(config)};\n`);
    for (const alias of ["d", "deploy"]) {
      const result = spawnSync(process.execPath, [resolve(root, "src/cli.js"), alias], {
        cwd: siteDir,
        encoding: "utf8",
        timeout: 15000
      });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 7);
      assert.equal(await readFile(marker, "utf8"), siteDir);
      assert.doesNotMatch(`${result.stdout}${result.stderr}`, /Cloudflare|ESA|secret|token/i);
    }
  } finally {
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("edgepress d requires an explicit deployment command", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-no-deploy-"));
  assert.ok(resolve(siteDir).startsWith(`${resolve(tmpdir())}${sep}`));

  try {
    await writeFile(join(siteDir, "site.config.js"), "export default {};\n");
    const result = spawnSync(process.execPath, [resolve(root, "src/cli.js"), "d"], {
      cwd: siteDir,
      encoding: "utf8",
      timeout: 15000
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /deploy\.command/);
  } finally {
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Markdown parser extracts frontmatter, headings TOC, tables, and code blocks", () => {
  const { data, body } = parseFrontmatter(`---\ntitle: "Test"\ntags: [a, b]\n---\n\n## Intro\n\nHello **world**`);
  assert.equal(data.title, "Test");
  assert.deepEqual(data.tags, ["a", "b"]);
  const { html, toc } = renderMarkdown(body);
  assert.equal(toc.length, 1);
  assert.equal(toc[0].text, "Intro");
  assert.ok(html.includes("<strong>world</strong>"));
});

test("Markdown layout directives derive responsive layouts and stable anchors from Markdown", () => {
  const source = [
    "::: hero #home-hero",
    "# A practical title {#home-title}",
    "",
    "A short explanation.",
    "",
    "---",
    "",
    "### Start here",
    "",
    "- [Read the guide](/guide/)",
    ":::",
    "",
    "::: cards #services",
    "## Choose a service",
    "",
    "- **[First service](/one/)** — One clear task.",
    "- **[Second service](/two/)** — Another clear task.",
    ":::"
  ].join("\n");
  const { html, toc } = renderMarkdown(source);
  assert.match(html, /class="ep-layout ep-layout--hero" id="home-hero"/);
  assert.match(html, /<h1 id="home-title">A practical title<\/h1>/);
  assert.match(html, /class="ep-layout-list ep-layout-list--cards"/);
  assert.match(html, /class="ep-layout-card"><strong><a href="\/one\/">First service<\/a><\/strong>/);
  assert.match(html, /class="ep-layout ep-layout--cards" id="services"/);
  assert.deepEqual(toc.map((item) => item.id), ["start-here", "choose-a-service"]);
});

test("Markdown layout directives reject unknown and unclosed layouts", () => {
  assert.throws(() => renderMarkdown("::: carousel\n- Item\n:::"), /Unknown Markdown layout/);
  assert.throws(() => renderMarkdown("::: cards\n- Item"), /has no closing/);
  assert.throws(() => renderMarkdown("::: hero unknown\n# Title\n:::"), /Unknown "unknown" variant/);
});

test("Markdown-derived feature, tile, timeline, metric, FAQ, action, and link layouts render semantic HTML", () => {
  const source = [
    "::: feature #guide-feature line",
    "## A useful guide",
    "The left column explains the task.",
    "---",
    "### In this guide",
    "- [First topic](/one/)",
    "- [Second topic](/two/)",
    ":::",
    "",
    "::: tiles #destinations featured",
    "## Choose a destination",
    "- **[One](/one/)** — First task.",
    "- **[Two](/two/)** — Second task.",
    ":::",
    "",
    "::: timeline #history compact",
    "## Recent changes",
    "1. **2026-01.** First change.",
    "2. **2026-02.** Second change.",
    ":::",
    "",
    "::: metrics #service-facts",
    "## Service facts",
    "| Item | Value | Note |",
    "| --- | ---: | --- |",
    "| Routes | 12 | Public pages |",
    ":::",
    "",
    "::: faq #questions flat",
    "## Questions",
    "### Does this use JavaScript?",
    "No. The disclosure uses native HTML.",
    "### Can answers contain links?",
    "Yes, [they can](/guide/).",
    ":::",
    "",
    "::: action #start-here brand",
    "## Start with a practical guide",
    "Choose one task and follow its steps.",
    "[Open the guide](/guide/)",
    ":::",
    "",
    "::: links #related-links rows",
    "## Related pages",
    "- [About](/about/) — Site information.",
    "- [Privacy](/privacy/) — Data handling.",
    ":::"
  ].join("\n");
  const { html, toc } = renderMarkdown(source);
  assert.match(html, /class="ep-layout ep-layout--feature ep-layout--variant-line" id="guide-feature"/);
  assert.match(html, /class="ep-layout-list ep-layout-list--tiles"/);
  assert.match(html, /class="ep-layout ep-layout--tiles ep-layout--variant-featured" id="destinations"/);
  assert.match(html, /class="ep-layout-list ep-layout-list--timeline"/);
  assert.match(html, /class="ep-table ep-layout-table--metrics"/);
  assert.match(html, /<details class="ep-faq-item"><summary id="does-this-use-javascript">Does this use JavaScript\?<\/summary><div class="ep-faq-answer"><p>No\./);
  assert.match(html, /class="ep-layout ep-layout--action ep-layout--variant-brand" id="start-here"/);
  assert.match(html, /class="ep-layout-list ep-layout-list--links"/);
  assert.ok(toc.some((item) => item.id === "does-this-use-javascript"));
});

test("Markdown paragraph editing preserves hard breaks and soft-wrapped lines", () => {
  const { html } = renderMarkdown("First line  \nsecond line\nthird line");
  assert.equal(html, "<p>First line<br>second line third line</p>");
});

test("Markdown document canvas preserves image content and alternative text", () => {
  const originalNode = globalThis.Node;
  globalThis.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };
  try {
    const image = { nodeType: 1, tagName: "IMG", childNodes: [], getAttribute: (name) => ({ src: "/media/a%20b.png", alt: "Accessible image" })[name] || "" };
    const paragraph = { nodeType: 1, tagName: "P", childNodes: [image] };
    assert.equal(markdownSourceFromEditable(paragraph, "paragraph", ""), "![Accessible image](/media/a%20b.png)");
    const sentence = { nodeType: 1, tagName: "P", childNodes: [{ nodeType: 3, nodeValue: "A sentence." }] };
    assert.equal(markdownSourceFromEditable(sentence, "paragraph", ""), "A sentence.");
  } finally {
    if (originalNode === undefined) delete globalThis.Node;
    else globalThis.Node = originalNode;
  }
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

test("Markdown canvas keeps layout directives with explicit anchors as one source block", () => {
  const source = "::: cards #services\n## Choose a service\n\n- [Read the guide](/guide/)\n:::\n\n## After the cards";
  const nodes = getMarkdownNodes(source);
  assert.deepEqual(nodes.map((node) => node.kind), ["directive", "heading"]);
  assert.equal(nodes[0].source, "::: cards #services\n## Choose a service\n\n- [Read the guide](/guide/)\n:::");
});

test("Studio builds expose Markdown selection IDs only in the preview output", async () => {
  const outDir = resolve(root, ".test-dist-editor-markdown");
  const contentDir = resolve(root, ".test-content-editor-markdown");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home.md"), `---\ntitle: Studio page\nlang: en\nurl: /\nhomepage: true\n---\n\n# Studio title\n\nA paragraph.`);
    const config = { ...baseConfig, plugins: { ...baseConfig.plugins, search: { enabled: false } }, site: { ...baseConfig.site, language: "en", search: { enabled: false } }, build: { ...baseConfig.build, contentDir, outputDir: outDir } };
    await buildSite(config, root, { editorPreview: true });
    const preview = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(preview, /data-ep-id="md-0-1" data-ep-type="markdown"/);
    assert.doesNotMatch(preview, /data-search-drawer|data-open-search|ep-search-config|ep-search-index/);
    assert.doesNotMatch(preview, /ep-search\.[a-f0-9]+\.(?:js|css)/);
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
  assert.equal(ast.children[1].children[0].id, "ast-button", "visual blocks are part of the shared AST, not a separate editor tree");
  const rendered = renderContentAst(ast, renderMarkdown, renderElementTree);
  assert.ok(rendered.html.indexOf("Before") < rendered.html.indexOf('data-ep-id="ast-button"'));
  assert.ok(rendered.html.indexOf('data-ep-id="ast-button"') < rendered.html.indexOf("After"));
  assert.match(rendered.html, /href="#run"/);

  const combined = createContentAst(`${NOTION_MARKER}${ELEMENTS_MARKER}`, {
    elements: [{ id: "combined-visual", type: "text", props: { text: "Visual" }, children: [] }],
    notion: { blocks: [{ id: "combined-notion", type: "paragraph", paragraph: { rich_text: [] } }] }
  });
  assert.deepEqual(combined.children.map((node) => node.type), ["notion", "elements"]);
  assert.equal(combined.children[0].children[0].id, "combined-notion");
  assert.equal(combined.children[1].children[0].id, "combined-visual");
});

test("code language picker metadata detects common source languages", () => {
  assert.equal(detectCodeLanguage("const answer = 42;\nconsole.log(answer);"), "javascript");
  assert.equal(detectCodeLanguage("def answer():\n    return 42"), "python");
  assert.equal(detectCodeLanguage('{"answer": 42}'), "json");
  assert.equal(normalizeCodeLanguage("js"), "javascript");
  assert.equal(codeLanguageIcon("javascript"), "brand-javascript");
  assert.equal(detectCodeLanguage("a short note"), "plain text");
});

test("Tabler icon elements and the optional Bootstrap stylesheet build as local static assets", async () => {
  const outDir = resolve(root, ".test-dist-design-libraries");
  const cacheDir = resolve(root, ".test-cache-design-libraries");
  const contentDir = resolve(root, ".test-content-design-libraries");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home-en.md"), [
      "---", "title: Design library fixture", "lang: en", "url: /", "homepage: true", "blocks: home-en.blocks.json", "---", "", "# Local design assets"
    ].join("\n"));
    await writeFile(resolve(contentDir, "pages/home-en.blocks.json"), JSON.stringify({ version: 1, elements: [
      { id: "fixture-upload-icon", type: "icon", props: { name: "upload", className: "me-2", size: 20 }, children: [] },
      { id: "fixture-classed-copy", type: "text", props: { text: "Local only", className: "fw-semibold" }, children: [] }
    ] }));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, title: "Design library fixture", language: "en", url: "https://design-assets.example" },
      designSystem: { stylesheets: ["bootstrap"] },
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, staticDir: null, assetsDir: null, outputDir: outDir, cacheDir }
    };
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(html, /href="\/assets\/ep-bootstrap\.[a-f0-9]{12}\.css"/);
    assert.match(html, /<span class="ep-element ep-element--icon ep-icon me-2 ti ti-upload"[^>]*aria-hidden="true"[^>]*style="font-size:20px"><\/span>/);
    assert.match(html, /class="ep-element ep-element--text fw-semibold"/);
    assert.doesNotMatch(html, /data-ep-icon=/);
    assert.doesNotMatch(html, /https?:\/\/(?:cdn|unpkg|jsdelivr)\./i);
    const bootstrapName = html.match(/ep-bootstrap\.[a-f0-9]{12}\.css/)?.[0];
    const iconName = html.match(/ep-tabler-icons\.[a-f0-9]{64}\.css/)?.[0];
    assert.ok((await readFile(resolve(outDir, "assets", bootstrapName), "utf8")).includes(".container"));
    assert.match(await readFile(resolve(outDir, "assets", iconName), "utf8"), /\.ti-upload::before\{content:/);
    assert.doesNotMatch(html, /<svg\b/i);
    const bootstrapCss = await readFile(resolve(outDir, "assets", bootstrapName), "utf8");
    assert.match(bootstrapCss, /\/\*!/);
    assert.match(await readFile(resolve(outDir, "assets", "ep-bootstrap.LICENSE"), "utf8"), /The MIT License/);
    assert.match(await readFile(resolve(outDir, "assets", "ep-tabler-icons.LICENSE"), "utf8"), /MIT License/);

    const noLibraryOut = resolve(root, ".test-dist-design-libraries-disabled");
    const noLibraryCache = resolve(root, ".test-cache-design-libraries-disabled");
    const invalidOut = resolve(root, ".test-dist-design-libraries-invalid");
    const invalidCache = resolve(root, ".test-cache-design-libraries-invalid");
    try {
      await buildSite({
        ...config,
        designSystem: { stylesheets: [] },
        build: { ...config.build, outputDir: noLibraryOut, cacheDir: noLibraryCache }
      }, root);
      const noLibraryHtml = await readFile(resolve(noLibraryOut, "index.html"), "utf8");
      assert.doesNotMatch(noLibraryHtml, /ep-bootstrap\./);
      assert.match(noLibraryHtml, /class="ep-element ep-element--icon ep-icon me-2 ti ti-upload"/);
      await writeFile(resolve(contentDir, "pages/home-en.blocks.json"), JSON.stringify({ version: 1, elements: [
        { id: "fixture-invalid-icon", type: "icon", props: { name: "not-a-tabler-icon" }, children: [] }
      ] }));
      await assert.rejects(() => buildSite({
        ...config,
        build: { ...config.build, outputDir: invalidOut, cacheDir: invalidCache }
      }, root), /Unknown Tabler icon: not-a-tabler-icon/);
    } finally {
      await Promise.all([rm(noLibraryOut, { recursive: true, force: true }), rm(noLibraryCache, { recursive: true, force: true }), rm(invalidOut, { recursive: true, force: true }), rm(invalidCache, { recursive: true, force: true })]);
    }
  } finally {
    await Promise.all([rm(outDir, { recursive: true, force: true }), rm(cacheDir, { recursive: true, force: true }), rm(contentDir, { recursive: true, force: true })]);
  }
});

test("responsive element styles override desktop styles through the generated CSS cascade", () => {
  const rendered = renderElementTree({
    version: 1,
    design: { breakpoints: { mobile: 640, tablet: 960 } },
    elements: [{
      id: "responsive-hero",
      type: "container",
      props: { style: { display: "grid", gridTemplateColumns: "1fr 2fr", gap: "2rem" } },
      responsive: { mobile: { style: { gridTemplateColumns: "1fr", gap: "1rem" } } }
    }]
  });
  const css = rendered.html.match(/<style data-ep-responsive>([\s\S]*?)<\/style>/)?.[1] || "";
  assert.match(css, /\[data-ep-id="responsive-hero"\]\{display:grid;grid-template-columns:1fr 2fr;gap:2rem\}/);
  assert.match(css, /@media \(max-width:640px\)\{\[data-ep-id="responsive-hero"\]\{grid-template-columns:1fr;gap:1rem\}\}/);
  assert.ok(css.indexOf("@media") > css.indexOf("grid-template-columns:1fr 2fr"));
  assert.doesNotMatch(rendered.html, /style="[^"]*grid-template-columns/);
});

test("reusable component defaults are applied before the build validates their Markdown-linked output", async () => {
  const outDir = resolve(root, ".test-dist-component-defaults");
  const cacheDir = resolve(root, ".test-cache-component-defaults");
  const contentDir = resolve(root, ".test-content-component-defaults");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await mkdir(resolve(contentDir, "components"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home.md"), "---\ntitle: Component check\nlang: en\nurl: /\nhomepage: true\nblocks: home.blocks.json\n---\n\n<!-- edgepress:elements -->\n");
    await writeFile(resolve(contentDir, "components/resource-link.json"), JSON.stringify({
      version: 1,
      parameters: { label: "Read the guide", href: "/guide/" },
      elements: [{ id: "resource-link", type: "link", props: { text: "{{label}}", href: "{{href}}" }, children: [] }]
    }));
    await writeFile(resolve(contentDir, "pages/home.blocks.json"), JSON.stringify({ version: 1, elements: [
      { id: "resource-link-instance", type: "component", props: { component: "resource-link" }, children: [] }
    ] }));
    await buildSite({
      ...baseConfig,
      site: {
        ...baseConfig.site,
        title: "Component check",
        language: "en",
        url: "https://components.example",
        footer: "",
        footerHtml: '<div class="site-filing">Filing information</div>',
        footerLinks: [{ label: "Privacy policy", url: "/privacy-policy/" }]
      },
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, staticDir: null, assetsDir: null, outputDir: outDir, cacheDir }
    }, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(html, /href="\/guide\/">Read the guide<\/a>/);
    assert.match(html, /<footer class="ep-footer">/);
    assert.match(html, /class="site-filing">Filing information/);
    assert.match(html, /href="\/privacy-policy\/">Privacy policy<\/a>/);
  } finally {
    await Promise.all([rm(outDir, { recursive: true, force: true }), rm(cacheDir, { recursive: true, force: true }), rm(contentDir, { recursive: true, force: true })]);
  }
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

test("Build omits absolute URL artifacts when the site URL is missing or invalid", async () => {
  const outputDirs = [resolve(root, ".test-dist-no-site-url"), resolve(root, ".test-dist-invalid-site-url")];
  const cacheDirs = [resolve(root, ".test-cache-no-site-url"), resolve(root, ".test-cache-invalid-site-url")];
  const contentDir = resolve(root, ".test-content-no-site-url");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await mkdir(resolve(contentDir, "posts"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home.md"), "---\ntitle: URL-less home\nlang: en\nurl: /\nhomepage: true\n---\n\n# URL-less home\n");
    await writeFile(resolve(contentDir, "posts/story.md"), "---\ntitle: URL-less story\ndate: 2026-10-10\nlang: en\nurl: /posts/story/\n---\n\n## Story\n\nA story without a published host.\n");
    const site = { ...baseConfig.site, language: "en" };
    delete site.url;
    const base = {
      ...baseConfig,
      site,
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, outputDir: outputDirs[0], cacheDir: cacheDirs[0] }
    };
    await buildSite(base, root);
    const home = await readFile(resolve(outputDirs[0], "index.html"), "utf8");
    const story = await readFile(resolve(outputDirs[0], "posts/story/index.html"), "utf8");
    assert.doesNotMatch(home, /<link rel="canonical"|rel="alternate" type="application\/rss\+xml"|rss\.xml|sitemap\.xml/);
    assert.doesNotMatch(story, /<link rel="canonical"/);
    assert.doesNotMatch(story, /rss\.xml|sitemap\.xml/);
    assert.ok(JSON.parse(await readFile(resolve(outputDirs[0], "search-index.json"), "utf8")).some((doc) => doc.url === "/posts/story/"));
    await assert.rejects(readFile(resolve(outputDirs[0], "rss.xml"), "utf8"), { code: "ENOENT" });
    await assert.rejects(readFile(resolve(outputDirs[0], "sitemap.xml"), "utf8"), { code: "ENOENT" });
    await assert.rejects(readFile(resolve(outputDirs[0], "rss/en.xml"), "utf8"), { code: "ENOENT" });

    await buildSite({
      ...base,
      site: { ...site, url: "ftp://not-a-site.example" },
      build: { ...base.build, outputDir: outputDirs[1], cacheDir: cacheDirs[1] }
    }, root);
    const invalid = await readFile(resolve(outputDirs[1], "index.html"), "utf8");
    assert.doesNotMatch(invalid, /<link rel="canonical"|rss\.xml|sitemap\.xml/);
    await assert.rejects(readFile(resolve(outputDirs[1], "rss.xml"), "utf8"), { code: "ENOENT" });
    await assert.rejects(readFile(resolve(outputDirs[1], "sitemap.xml"), "utf8"), { code: "ENOENT" });
  } finally {
    for (const path of [...outputDirs, ...cacheDirs, contentDir]) await rm(path, { recursive: true, force: true });
  }
});

test("RSS and Sitemap files are directly available while page links stay hidden by default", async () => {
  const outputDirs = [resolve(root, ".test-dist-rss-off"), resolve(root, ".test-dist-sitemap-off")];
  const cacheDirs = [resolve(root, ".test-cache-rss-off"), resolve(root, ".test-cache-sitemap-off")];
  try {
    await buildSite({
      ...baseConfig,
      plugins: { ...baseConfig.plugins, rss: { enabled: false }, sitemap: { enabled: true } },
      build: { ...baseConfig.build, outputDir: outputDirs[0], cacheDir: cacheDirs[0] }
    }, root);
    const rssOffHome = await readFile(resolve(outputDirs[0], "index.html"), "utf8");
    assert.doesNotMatch(rssOffHome, /application\/rss\+xml|href="\/rss\.xml"|href="\/rss\//);
    assert.doesNotMatch(rssOffHome, /href="\/sitemap\.xml"/);
    await assert.rejects(readFile(resolve(outputDirs[0], "rss.xml"), "utf8"), { code: "ENOENT" });
    assert.match(await readFile(resolve(outputDirs[0], "sitemap.xml"), "utf8"), /<urlset/);

    await buildSite({
      ...baseConfig,
      plugins: { ...baseConfig.plugins, rss: { enabled: true, showLink: true }, sitemap: { enabled: false } },
      build: { ...baseConfig.build, outputDir: outputDirs[1], cacheDir: cacheDirs[1] }
    }, root);
    const sitemapOffHome = await readFile(resolve(outputDirs[1], "index.html"), "utf8");
    assert.match(sitemapOffHome, /application\/rss\+xml|href="\/rss\.xml"/);
    assert.doesNotMatch(sitemapOffHome, /href="\/sitemap\.xml"/);
    assert.match(await readFile(resolve(outputDirs[1], "rss.xml"), "utf8"), /<rss/);
    await assert.rejects(readFile(resolve(outputDirs[1], "sitemap.xml"), "utf8"), { code: "ENOENT" });
  } finally {
    for (const path of [...outputDirs, ...cacheDirs]) await rm(path, { recursive: true, force: true });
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
    await mkdir(resolve(contentDir, "posts"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home-en.md"), `---\ntitle: English home\nlang: en\nurl: /\nhomepage: true\n---\n\n# English home`);
    await writeFile(resolve(contentDir, "pages/home-zh.md"), `---\ntitle: Singapore home\nlang: zh-SG\nurl: /zh-sg/\nhomepage: true\n---\n\n# Singapore home`);
    await writeFile(resolve(contentDir, "posts/story-en.md"), `---\ntitle: English story\nlang: en\nurl: /2026/11/story/\ntranslationKey: story\ndate: 2026-11-01\nsummary: English sample\n---\n\n# English story`);
    await writeFile(resolve(contentDir, "posts/story-zh.md"), `---\ntitle: Singapore story\nlang: zh-SG\nurl: /zh-sg/2026/11/story/\ntranslationKey: story\ndate: 2026-11-01\nsummary: Singapore sample\n---\n\n# Singapore story`);
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      i18n: {
        defaultLanguage: "en",
        languageSelector: true,
        languageNames: { en: "English", "zh-SG": "简体中文" },
        languageSelectorLabel: { en: "Language", "zh-SG": "语言" }
      },
      build: { ...baseConfig.build, contentDir, outputDir: outDir }
    };
    await buildSite(config, root);
    const english = await readFile(resolve(outDir, "index.html"), "utf8");
    const singapore = await readFile(resolve(outDir, "zh-sg/index.html"), "utf8");
    const englishArchive = await readFile(resolve(outDir, "archives/index.html"), "utf8");
    const singaporeArchive = await readFile(resolve(outDir, "zh-sg/archives/index.html"), "utf8");
    const sitemap = await readFile(resolve(outDir, "sitemap.xml"), "utf8");
    assert.match(english, /<h1\b[^>]*>English home<\/h1>/);
    assert.match(singapore, /<html lang="zh-SG"/);
    assert.match(singapore, /<h1\b[^>]*>Singapore home<\/h1>/);
    assert.match(english, /class="ep-language-switch-link" href="\/zh-sg\/" hreflang="zh-SG"/);
    assert.match(singapore, /class="ep-language-switch-link" href="\/" hreflang="en"/);
    assert.match(englishArchive, /English story/);
    assert.doesNotMatch(englishArchive, /Singapore story/);
    assert.match(singaporeArchive, /Singapore story/);
    assert.doesNotMatch(singaporeArchive, /English story/);
    assert.match(englishArchive, /class="ep-language-switch-link" href="\/zh-sg\/archives\/" hreflang="zh-SG"/);
    assert.match(singaporeArchive, /class="ep-language-switch-link" href="\/archives\/" hreflang="en"/);
    assert.match(sitemap, /https:\/\/example\.org\/zh-sg\/archives\//);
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
    assert.doesNotMatch(homeHtml, /ep-skip-link|Skip to main content|跳转到正文/);
    assert.match(homeHtml, /\/assets\/tokens\.[a-f0-9]+\.css/);
    assert.match(homeHtml, /\/assets\/theme\.[a-f0-9]+\.css/);
    const themeCssName = homeHtml.match(/\/assets\/(theme\.[a-f0-9]+\.css)/)?.[1];
    const themeCss = await readFile(resolve(outDir, "assets", themeCssName), "utf8");
    assert.match(themeCss, /\[hidden\]\{display:none\s*!important\}/);
    const accessibilityCssName = homeHtml.match(/href="\/assets\/(ep-accessibility\.[a-f0-9]+\.css)"/)?.[1];
    assert.ok(accessibilityCssName, "all pages receive the accessibility baseline");
    const accessibilityCss = await readFile(resolve(outDir, "assets", accessibilityCssName), "utf8");
    assert.doesNotMatch(accessibilityCss, /ep-skip-link/);
    assert.match(accessibilityCss, /focus-visible/);
    assert.match(accessibilityCss, /forced-colors/);
    assert.doesNotMatch(accessibilityCss, /prefers-reduced-motion/);
    assert.match(homeHtml, /meta name="ep-search-config"/);
    assert.doesNotMatch(homeHtml, /data-search-drawer|data-open-search|ep-search-input/);
    assert.doesNotMatch(homeHtml, /data-ep-id="[^"]*(?:search|consent)[^"]*"/i);
    const searchScript = homeHtml.match(/src="\/assets\/(ep-search\.[a-f0-9]+\.js)"/);
    const searchStyle = homeHtml.match(/href="\/assets\/(ep-search\.[a-f0-9]+\.css)"/);
    assert.ok(searchScript, "search runtime is registered as a fingerprinted plugin asset");
    assert.ok(searchStyle, "search stylesheet is registered as a fingerprinted plugin asset");
    const searchRuntime = await readFile(resolve(outDir, "assets", searchScript[1]), "utf8");
    assert.match(searchRuntime, /ArrowDown|ArrowUp/);
    assert.match(searchRuntime, /loadError|ui\.retry/);
    assert.match(searchRuntime, /aria-modal/);
    assert.doesNotMatch(homeHtml, /ep-consent-config|ep-consent\.[a-f0-9]+\.(?:js|css)|ep-consent-noscript/);
    assert.doesNotMatch(homeHtml, /data-edgepress-consent/);
    assert.doesNotMatch(homeHtml, /meta name="ep-consent-config"/);
    assert.doesNotMatch(homeHtml, /ep-toc-config|ep-toc\.[a-f0-9]+\.(?:js|css)|ep-data-saver-config|ep-data-saver(?:-bootstrap)?\.[a-f0-9]+\.(?:js|css)/);
    assert.ok(homeHtml.includes("--ep-color-brand"));
    assert.ok(!homeHtml.includes("data-toggle-theme"));
    const searchIdx = JSON.parse(await readFile(resolve(outDir, "search-index.json"), "utf8"));
    assert.ok(searchIdx.length >= 2);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Custom themes can bundle declared Tabler font icons without inline SVG", async () => {
  const outDir = resolve(root, ".test-dist-theme-icons");
  const cacheDir = resolve(root, ".test-cache-theme-icons");
  const config = {
    ...baseConfig,
    theme: { ...baseConfig.theme, icons: ["book", "camera"] },
    build: { ...baseConfig.build, outputDir: outDir, cacheDir }
  };
  try {
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.doesNotMatch(html, /<svg\b/i);
    const stylesheet = html.match(/href="\/assets\/(ep-tabler-icons\.[a-f0-9]+\.css)"/)?.[1];
    assert.ok(stylesheet, "a theme icon declaration emits the Tabler font stylesheet");
    const css = await readFile(resolve(outDir, "assets", stylesheet), "utf8");
    assert.match(css, /\.ti-book::before/);
    assert.match(css, /\.ti-camera::before/);
    const manifest = JSON.parse(await readFile(resolve(cacheDir, "runtime-assets.json"), "utf8"));
    assert.ok(manifest.some((name) => name.endsWith(".woff2")), "the matching font subset is emitted");
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("Build emits customizable static error pages without editor or client runtimes", async () => {
  const outDir = resolve(root, ".test-dist-static-errors");
  const cacheDir = resolve(root, ".test-cache-static-errors");
  try {
    await buildSite({
      ...baseConfig,
      site: {
        ...baseConfig.site,
        language: "zh-CN",
        errors: {
          "404": {
            title: { "zh-CN": "找不到这篇内容" },
            message: { "zh-CN": "链接可能已经更新。" },
            content: "你可以返回首页，或查看 [近期文章](/archives/)。\n\n<script>alert(1)</script>"
          },
          "403": "需要获得访问权限。",
          "5xx": {
            title: "服务正在恢复",
            message: "请稍后重试。",
            content: "```text\nretry later\n```"
          }
        }
      },
      build: { ...baseConfig.build, outputDir: outDir, cacheDir }
    }, root);

    const missing = await readFile(resolve(outDir, "404.html"), "utf8");
    assert.match(missing, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(missing, /<h1>找不到这篇内容<\/h1>/);
    assert.match(missing, /链接可能已经更新/);
    assert.match(missing, /href="\/archives\/"/);
    assert.match(missing, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(missing, /<script(?:\s|>)/i);
    assert.doesNotMatch(missing, /__edgepress|\/_edgepress|rel="canonical"/);

    const forbidden = await readFile(resolve(outDir, "403.html"), "utf8");
    assert.match(forbidden, /需要获得访问权限/);
    for (const code of ["5xx", "500", "502", "503", "504"]) {
      const html = await readFile(resolve(outDir, `${code}.html`), "utf8");
      assert.match(html, /服务正在恢复/);
      assert.match(html, /retry later/);
      assert.doesNotMatch(html, /data-copy-code|data-ep-icon|<script(?:\s|>)/i);
    }
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("Consent is optional and disabled builds omit its runtime, styles, and fallback", async () => {
  const outDir = resolve(root, ".test-dist-consent-disabled");
  try {
    await mkdir(resolve(outDir, "assets"), { recursive: true });
    await writeFile(resolve(outDir, "assets/ep-consent.000000000000.js"), "old consent runtime");
    await writeFile(resolve(outDir, "assets/ep-consent.000000000000.css"), "old consent styles");
    const config = {
      ...baseConfig,
      plugins: { ...baseConfig.plugins, consent: { enabled: false } },
      privacy: { ...baseConfig.privacy, consent: { enabled: false } },
      build: { ...baseConfig.build, outputDir: outDir }
    };
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.doesNotMatch(html, /ep-consent-config|ep-consent\.[a-f0-9]+\.(?:js|css)|ep-consent-noscript/);
    await assert.rejects(readFile(resolve(outDir, "assets/ep-consent.000000000000.js"), "utf8"), { code: "ENOENT" });
    await assert.rejects(readFile(resolve(outDir, "assets/ep-consent.000000000000.css"), "utf8"), { code: "ENOENT" });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Consent builds only configured purposes and invalidates choices when disclosures change", async () => {
  const outDir = resolve(root, ".test-dist-consent-configured");
  const config = {
    ...baseConfig,
    plugins: {
      ...baseConfig.plugins,
      consent: { enabled: true, services: [
        { id: "site-metrics", title: "Site metrics", provider: "Example Metrics", category: "analytics", purpose: "Measure site visits.", src: "https://metrics.example.test/client.js" }
      ] }
    },
    build: { ...baseConfig.build, outputDir: outDir }
  };
  try {
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    const payload = html.match(/<meta name="ep-consent-config" content="([^"]+)"/)?.[1];
    assert.ok(payload);
    const consent = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
    assert.equal(consent.policyHash.length, 16);
    assert.deepEqual([...new Set(consent.services.map((service) => service.category))], ["analytics"]);
    assert.doesNotMatch(html, /noCategoryServices|analyticsNotConfigured|noServices/);
    const runtimeName = html.match(/src="\/assets\/(ep-consent\.[a-f0-9]+\.js)"/)?.[1];
    assert.ok(runtimeName);
    const runtime = await readFile(resolve(outDir, "assets", runtimeName), "utf8");
    assert.match(runtime, /String\(stored\.policyHash \|\| ""\) === String\(config\.policyHash \|\| ""\)/);
    assert.match(runtime, /if \(!configured\.length\) continue/);
    assert.doesNotMatch(runtime, /analyticsNotConfigured|noCategoryServices/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Trusted site stylesheets and client modules load only on their configured routes", async () => {
  const outDir = resolve(root, ".test-dist-site-assets");
  const staticDir = await mkdtemp(join(tmpdir(), "edgepress-site-assets-"));
  const stylesheet = ".ep-study { color: #a75b39; background-image: url(\"./study-bg.webp\"); }";
  const moduleSource = "document.documentElement.dataset.siteModule = 'loaded';";
  const config = {
    ...baseConfig,
    site: {
      ...baseConfig.site,
      stylesheets: [{ href: "/study.css", routes: ["/", "/pages/about/"] }],
      clientModules: [{ src: "/app.js", routes: ["/", "/pages/about/"] }]
    },
    build: { ...baseConfig.build, staticDir, outputDir: outDir }
  };
  try {
    await writeFile(resolve(staticDir, "study.css"), stylesheet);
    await writeFile(resolve(staticDir, "app.js"), moduleSource);
    await writeFile(resolve(staticDir, "_headers"), "/\n  Cache-Control: no-store\n");
    await buildSite(config, root);
    const home = await readFile(resolve(outDir, "index.html"), "utf8");
    const about = await readFile(resolve(outDir, "pages/about/index.html"), "utf8");
    const archive = await readFile(resolve(outDir, "archives/index.html"), "utf8");
    const stylesheetUrl = home.match(/<link rel="stylesheet" href="(\/study\.[a-f0-9]{12}\.css)">/)?.[1];
    const moduleUrl = home.match(/<script type="module" src="(\/app\.[a-f0-9]{12}\.js)"><\/script>/)?.[1];
    assert.ok(stylesheetUrl, "site CSS references a content-hashed asset");
    assert.ok(moduleUrl, "site JavaScript references a content-hashed asset");
    assert.ok(about.includes(`src="${moduleUrl}"`));
    assert.equal(await readFile(resolve(outDir, stylesheetUrl.slice(1)), "utf8"), stylesheet);
    assert.equal(await readFile(resolve(outDir, moduleUrl.slice(1)), "utf8"), moduleSource);
    const headers = await readFile(resolve(outDir, "_headers"), "utf8");
    assert.match(headers, new RegExp(`${stylesheetUrl.replaceAll(".", "\\.")}\\n  Cache-Control: public, max-age=31536000, immutable`));
    assert.match(headers, new RegExp(`${moduleUrl.replaceAll(".", "\\.")}\\n  Cache-Control: public, max-age=31536000, immutable`));
    assert.doesNotMatch(archive, /(?:study\.css|app\.js)/);
    await assert.rejects(
      buildSite({ ...config, site: { ...config.site, clientModules: ["javascript:alert(1)"] } }, root),
      /Invalid trusted site module URL/
    );
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(staticDir, { recursive: true, force: true });
  }
});

test("static builds emit a valid branded favicon and preserve an explicit site favicon", async () => {
  const outDir = resolve(root, ".test-dist-favicon");
  const customOutDir = resolve(root, ".test-dist-custom-favicon");
  const staticDir = await mkdtemp(join(tmpdir(), "edgepress-static-favicon-"));
  try {
    await buildSite({ ...baseConfig, build: { ...baseConfig.build, outputDir: outDir } }, root);
    const generated = await readFile(resolve(outDir, "favicon.ico"));
    assert.equal(generated.readUInt16LE(0), 0);
    assert.equal(generated.readUInt16LE(2), 1);
    assert.equal(generated.readUInt16LE(4), 1);
    assert.equal(generated[6], 32);
    assert.equal(generated[7], 32);
    assert.equal(generated.readUInt32LE(18), 22);
    assert.match(await readFile(resolve(outDir, "index.html"), "utf8"), /<link rel="icon" href="\/favicon\.ico" type="image\/x-icon">/);

    await writeFile(resolve(staticDir, "favicon.ico"), generated);
    await buildSite({ ...baseConfig, build: { ...baseConfig.build, staticDir, outputDir: customOutDir } }, root);
    assert.deepEqual(await readFile(resolve(customOutDir, "favicon.ico")), generated);
  } finally {
    await Promise.all([rm(outDir, { recursive: true, force: true }), rm(customOutDir, { recursive: true, force: true }), rm(staticDir, { recursive: true, force: true })]);
  }
});

test("Data saver defers page media requests and emits its optional runtime", async () => {
  const outDir = resolve(root, ".test-dist-data-saver");
  const contentDir = resolve(root, ".test-content-data-saver");
  try {
    await mkdir(resolve(contentDir, "pages"), { recursive: true });
    await writeFile(resolve(contentDir, "pages/home-en.md"), [
      "---", "title: Media fixture", "lang: en", "url: /", "homepage: true", "blocks: home-en.blocks.json", "---", "",
      "## Images and media", "",
      "![Notebook](https://media.example/notebook.webp?width=900&fit=cover)", "",
      "![Local note](./media/notes.gif)"
    ].join("\n"));
    await writeFile(resolve(contentDir, "pages/home-zh-CN.md"), [
      "---", "title: 媒体示例", "lang: zh-CN", "url: /zh-cn/", "homepage: true", "blocks: home-en.blocks.json", "---", "",
      "## 图片与媒体"
    ].join("\n"));
    await writeFile(resolve(contentDir, "pages/home-en.blocks.json"), JSON.stringify({ version: 1, elements: [
      { id: "data-saver-video", type: "video", props: { src: "https://media.example/intro.mp4", poster: "https://media.example/intro.webp", accessibleName: "Introduction video" } },
      { id: "data-saver-audio", type: "audio", props: { src: "https://media.example/theme.mp3", accessibleName: "Theme music" } }
    ] }));
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, url: "https://data-saver.example", language: "en", logo: "https://media.example/brand.webp" },
      plugins: { ...baseConfig.plugins, dataSaver: { enabled: true, mode: "auto" } },
      i18n: { defaultLanguage: "en" },
      build: { ...baseConfig.build, contentDir, outputDir: outDir }
    };
    await buildSite(config, root);
    const html = await readFile(resolve(outDir, "index.html"), "utf8");
    assert.match(html, /meta name="ep-data-saver-config"/);
    const deferredImage = html.match(/<img[^>]*data-ep-media-src="https:\/\/media\.example\/notebook\.webp\?width=900&amp;fit=cover"[^>]*>/)?.[0] || "";
    assert.ok(deferredImage);
    assert.doesNotMatch(deferredImage, /\ssrc="https:\/\/media\.example\/notebook\.webp/);
    assert.match(html, /<img src="https:\/\/media\.example\/brand\.webp" alt="" data-ep-essential>/);
    assert.match(html, /<noscript><a class="ep-media-manual-link" href="https:\/\/media\.example\/notebook\.webp\?width=900&amp;fit=cover">Load media: Notebook<\/a><\/noscript>/);
    assert.match(html, /<noscript><a class="ep-media-manual-link" href="\.\/media\/notes\.gif">Load media: Local note<\/a><\/noscript>/);
    assert.match(html, /<video[^>]*preload="none"[^>]*data-ep-media-src="https:\/\/media\.example\/intro\.mp4"[^>]*data-ep-media-poster="https:\/\/media\.example\/intro\.webp"/);
    assert.match(html, /<audio[^>]*preload="none"[^>]*data-ep-media-src="https:\/\/media\.example\/theme\.mp3"/);
    assert.match(html, /ep-data-saver\.[a-f0-9]+\.js/);
    assert.match(html, /ep-data-saver\.[a-f0-9]+\.css/);
    assert.doesNotMatch(html, /data-ep-data-saver-toggle/);
    assert.match(html, /ep-data-saver-bootstrap\.[a-f0-9]+\.js/);
    assert.match(await readFile(resolve(outDir, "assets", html.match(/ep-data-saver\.[a-f0-9]+\.js/)?.[0]), "utf8"), /navigator\.connection/);
    const chinese = await readFile(resolve(outDir, "zh-cn/index.html"), "utf8");
    const dataConfig = chinese.match(/meta name="ep-data-saver-config" content="([^"]+)"/)?.[1];
    const localizedLabels = JSON.parse(Buffer.from(dataConfig, "base64").toString("utf8"));
    assert.equal(localizedLabels.dataSaverManualLoad, "加载媒体");
    assert.equal(localizedLabels.loadFullVersion, "加载完整版");
    assert.match(deferredImage, /class="[^"]*ep-media-deferred/);

    const disabledDir = resolve(root, ".test-dist-data-saver-disabled");
    const disabledCache = resolve(root, ".test-cache-data-saver-disabled");
    try {
      await buildSite({
        ...config,
        plugins: { ...config.plugins, dataSaver: { enabled: false, mode: "auto" } },
        build: { ...config.build, outputDir: disabledDir, cacheDir: disabledCache }
      }, root);
      const disabled = await readFile(resolve(disabledDir, "index.html"), "utf8");
      assert.doesNotMatch(disabled, /ep-data-saver-config|ep-data-saver(?:-bootstrap)?\.[a-f0-9]+\.(?:js|css)|data-ep-media-src/);
      assert.match(disabled, /<img[^>]*src="https:\/\/media\.example\/notebook\.webp\?width=900&amp;fit=cover"/);
    } finally {
      await rm(disabledDir, { recursive: true, force: true });
      await rm(disabledCache, { recursive: true, force: true });
    }
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  }
});

test("TOC is emitted only for author-enabled articles and stays outside Markdown elements", async () => {
  const outDir = resolve(root, ".test-dist-toc");
  const contentDir = resolve(root, ".test-content-toc");
  const cacheDir = resolve(root, ".test-cache-toc");
  try {
    await mkdir(resolve(contentDir, "posts"), { recursive: true });
    await writeFile(resolve(contentDir, "posts/toc-on.md"), [
      "---", "title: TOC enabled", "date: 2026-10-02", "lang: en", "url: /toc-on/", "toc: true", "---", "",
      "## First heading", "", "Text.", "", "### Nested heading", "", "More text."
    ].join("\n"));
    await writeFile(resolve(contentDir, "posts/toc-off.md"), [
      "---", "title: TOC disabled", "date: 2026-10-01", "lang: en", "url: /toc-off/", "---", "",
      "## Still has a heading", "", "Text."
    ].join("\n"));
    const config = {
      ...baseConfig,
      plugins: { search: { enabled: false }, consent: { enabled: false }, toc: { enabled: true }, dataSaver: { enabled: false } },
      privacy: { ...baseConfig.privacy, consent: { enabled: false } },
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir, outputDir: outDir, cacheDir }
    };
    await buildSite(config, root);
    const enabled = await readFile(resolve(outDir, "toc-on/index.html"), "utf8");
    const disabled = await readFile(resolve(outDir, "toc-off/index.html"), "utf8");
    assert.match(enabled, /meta name="ep-toc-config"/);
    assert.match(enabled, /ep-toc\.[a-f0-9]+\.js/);
    assert.match(enabled, /ep-toc\.[a-f0-9]+\.css/);
    assert.doesNotMatch(enabled, /class="ep-toc"/);
    assert.doesNotMatch(disabled, /ep-toc-config|ep-toc\.[a-f0-9]+\.(?:js|css)/);
    const tocScript = enabled.match(/src="\/assets\/(ep-toc\.[a-f0-9]+\.js)"/)?.[1];
    const tocRuntime = await readFile(resolve(outDir, "assets", tocScript), "utf8");
    assert.match(tocRuntime, /IntersectionObserver/);
    assert.match(tocRuntime, /scrollIntoView/);
    assert.match(tocRuntime, /aria-current/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("Studio plugin settings stay outside page metadata and reject invalid plugin values", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-plugin-settings-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "plugin settings fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home.md"), "---\ntitle: Settings fixture\nlang: en\nurl: /\nhomepage: true\n---\n\n# Settings fixture\n");
    const config = {
      ...baseConfig,
      plugins: { search: { enabled: true } },
      privacy: { consent: { enabled: false } },
      site: { ...baseConfig.site, language: "en", search: undefined },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const initialResponse = await fetch(`${baseUrl}/__edgepress/api/plugins`);
    const initial = await initialResponse.json();
    assert.equal((await fetch(`${baseUrl}/__edgepress/api/components`)).status, 404);
    assert.equal(initial.search.enabled, true);
    assert.equal(initial.rss.enabled, true);
    assert.equal(initial.sitemap.enabled, true);
    assert.equal(initial.rss.showLink, false);
    assert.equal(initial.sitemap.showLink, false);
    assert.equal(initial.toc.enabled, false);
    assert.deepEqual(initial.plugins.map((plugin) => plugin.name).sort(), ["consent", "search"]);
    const saveResponse = await fetch(`${baseUrl}/__edgepress/api/plugins`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ search: { enabled: false, maxResults: 12 }, consent: { enabled: true, version: 2, expiryDays: 90, showBanner: true }, rss: { enabled: false }, sitemap: { enabled: true }, toc: { enabled: true }, dataSaver: { enabled: true, mode: "low" } })
    });
    assert.equal(saveResponse.status, 200);
    const saved = await saveResponse.json();
    assert.equal(saved.settings.toc.enabled, true);
    assert.equal(saved.settings.rss.enabled, false);
    assert.equal(saved.settings.sitemap.enabled, true);
    assert.deepEqual(saved.plugins.map((plugin) => plugin.name).sort(), ["consent", "dataSaver", "rss", "search", "sitemap", "toc"]);
    assert.match(await readFile(resolve(siteDir, "site.plugins.json"), "utf8"), /"dataSaver"/);
    const rssOff = await readFile(resolve(siteDir, "site.plugins.json"), "utf8");
    assert.match(rssOff, /"rss":\s*\{\s*"enabled": false/);
    assert.match(rssOff, /"sitemap":\s*\{\s*"enabled": true/);
    const invalidResponse = await fetch(`${baseUrl}/__edgepress/api/plugins`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataSaver: { enabled: true, mode: "remote" } })
    });
    assert.equal(invalidResponse.status, 400);
    assert.match(await invalidResponse.text(), /Data saver settings are invalid/);
    const output = await readFile(resolve(siteDir, "dist/index.html"), "utf8");
    assert.match(output, /ep-data-saver-config/);
    assert.doesNotMatch(output, /ep-toc-config/);
    assert.doesNotMatch(output, /application\/rss\+xml|href="\/rss\.xml"/);
    assert.doesNotMatch(output, /href="\/sitemap\.xml"/);
    await assert.rejects(readFile(resolve(siteDir, "dist/rss.xml"), "utf8"), { code: "ENOENT" });
    assert.match(await readFile(resolve(siteDir, "dist/sitemap.xml"), "utf8"), /<urlset/);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Studio edits localized site headers, navigation, and footers into the static build", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-site-layout-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "site layout fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home-en.md"), "---\ntitle: English home\nlang: en\nurl: /\nhomepage: true\n---\n\n# English home\n");
    await writeFile(resolve(siteDir, "content/pages/home-zh.md"), "---\ntitle: Chinese home\nlang: zh-CN\nurl: /zh-cn/\nhomepage: true\n---\n\n# Chinese home\n");
    const config = {
      ...baseConfig,
      site: {
        ...baseConfig.site,
        title: "Layout Fixture",
        url: "https://layout.example",
        language: "en",
        footer: { en: "Default English footer", "zh-CN": "預設頁尾" },
        footerHtml: '<p>© Layout Fixture</p><a href="/old-privacy/">Old privacy</a>'
      },
      navigation: {
        en: [{ label: "Old home", url: "/" }],
        "zh-CN": [{ label: "旧首页", url: "/zh-cn/" }]
      },
      i18n: { defaultLanguage: "en", languageSelector: true, languageNames: { en: "English", "zh-CN": "简体中文" }, languageSelectorLabel: { en: "Language", "zh-CN": "语言" } },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" },
      plugins: { search: { enabled: false }, consent: { enabled: false }, rss: { enabled: true }, sitemap: { enabled: true }, toc: { enabled: false }, dataSaver: { enabled: false } },
      privacy: { consent: { enabled: false } }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const readResponse = await fetch(`${baseUrl}/__edgepress/api/site-layout`);
    assert.equal(readResponse.status, 200);
    const layout = await readResponse.json();
    assert.deepEqual(layout.languages.map((item) => item.tag).sort(), ["en", "zh-CN"].sort());
    assert.equal(layout.locales.en.header.navigation[0].label, "Old home");
    assert.equal(layout.locales.en.footer.text, "Default English footer");
    assert.deepEqual(layout.locales.en.footer.links, [{ label: "Old privacy", url: "/old-privacy/" }]);
    assert.equal(layout.locales["zh-CN"].footer.text, "預設頁尾");

    const invalid = structuredClone(layout);
    invalid.locales.en.footer.links = [{ label: "Unsafe", url: "javascript:alert(1)" }];
    const invalidResponse = await fetch(`${baseUrl}/__edgepress/api/site-layout`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(invalid)
    });
    assert.equal(invalidResponse.status, 400);

    layout.locales.en.header.brandLabel = "Studio Brand";
    layout.locales.en.header.navigation = [{ label: "Start", url: "/" }, { label: "Guide", url: "/guide/" }];
    layout.locales.en.footer.text = "English footer edited in Studio";
    layout.locales.en.footer.links = [{ label: "Privacy", url: "/privacy/" }, { label: "Outside", url: "https://example.net/privacy" }];
    layout.locales["zh-CN"].header.brandLabel = "工作室品牌";
    layout.locales["zh-CN"].header.navigation = [{ label: "首页", url: "/zh-cn/" }];
    layout.locales["zh-CN"].footer.text = "在工作室编辑的中文页脚";
    layout.locales["zh-CN"].footer.links = [{ label: "隐私", url: "/zh-cn/privacy/" }];
    const saveResponse = await fetch(`${baseUrl}/__edgepress/api/site-layout`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(layout)
    });
    assert.equal(saveResponse.status, 200);
    const saved = await saveResponse.json();
    assert.equal(saved.saved, true);
    assert.equal(saved.layout.locales.en.header.brandLabel, "Studio Brand");

    const english = await readFile(resolve(siteDir, "dist/index.html"), "utf8");
    const chinese = await readFile(resolve(siteDir, "dist/zh-cn/index.html"), "utf8");
    assert.match(english, /Studio Brand/);
    assert.match(english, /class="ep-nav-link" href="\/guide\/"/);
    assert.match(english, /English footer edited in Studio/);
    assert.doesNotMatch(english, /Old privacy/);
    assert.match(english, /href="\/privacy\/"[^>]*>Privacy<\/a>/);
    assert.match(english, /href="https:\/\/example\.net\/privacy" target="_blank" rel="noopener noreferrer">Outside<\/a>/);
    assert.doesNotMatch(english, /href="\/rss\.xml"/);
    assert.doesNotMatch(english, /href="\/sitemap\.xml"/);
    assert.match(chinese, /工作室品牌/);
    assert.match(chinese, /class="ep-nav-link" href="\/zh-cn\/"/);
    assert.match(chinese, /在工作室编辑的中文页脚/);
    assert.match(chinese, /href="\/zh-cn\/privacy\/"[^>]*>隐私<\/a>/);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Studio creates pages and imports Markdown into a page that is immediately available in the preview", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-new-page-preview-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "preview fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home.md"), "---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Home\n");
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    for (const locale of ["en", "zh-CN", "zh-TW", "ja"]) {
      const localeResponse = await fetch(`${baseUrl}/_edgepress/locales/${locale}.js`);
      assert.equal(localeResponse.status, 200, `${locale} editor language bundle should be served`);
      assert.match(localeResponse.headers.get("content-type") || "", /javascript/);
      assert.match(await localeResponse.text(), /export default/);
    }
    const invalidLocaleResponse = await fetch(`${baseUrl}/_edgepress/locales/evil%2Fname.js`);
    assert.equal(invalidLocaleResponse.status, 404, "invalid locale bundle paths must not be served");
    const createdResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Preview route check", kind: "page", language: "en" })
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.url, "/preview-route-check/");
    const previewResponse = await fetch(`${baseUrl}${created.url}?__edgepress_preview=1&v=1`);
    assert.equal(previewResponse.status, 200);
    const previewHtml = await previewResponse.text();
    assert.match(previewHtml, /Preview route check/);
    assert.doesNotMatch(previewHtml, /Preview page not found/);

    const importedMarkdown = [
      "---",
      'title: "Original Markdown title"',
      "category: edgepress",
      "tags:",
      "  - studio",
      "customField: retained",
      "---",
      "",
      "## Imported body",
      "",
      "Keep **Markdown formatting**.",
      ""
    ].join("\n");
    const rejectedArticleResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Imported Markdown Article", kind: "post", language: "zh-CN", markdown: importedMarkdown })
    });
    assert.equal(rejectedArticleResponse.status, 400, "new content uses pages only");
    assert.deepEqual(await rejectedArticleResponse.json(), { error: "new_document_must_be_a_page" });

    const importedPageResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Imported Markdown Page", kind: "page", language: "zh-CN", markdown: importedMarkdown })
    });
    assert.equal(importedPageResponse.status, 201);
    const importedPage = await importedPageResponse.json();
    assert.equal(importedPage.kind, "page");
    assert.equal(importedPage.file, "pages/imported-markdown-page.md");
    assert.equal(importedPage.url, "/imported-markdown-page/");
    assert.match(importedPage.raw, /title: "Imported Markdown Page"/);
    assert.match(importedPage.raw, /category: edgepress/);
    assert.match(importedPage.raw, /customField: retained/);
    assert.match(importedPage.raw, /lang: "zh-CN"/);
    assert.doesNotMatch(importedPage.raw, /date:/);
    assert.match(importedPage.body, /Keep \*\*Markdown formatting\*\*/);
    const importedPagePreview = await fetch(`${baseUrl}${importedPage.url}?__edgepress_preview=1`);
    assert.equal(importedPagePreview.status, 200);
    assert.match(await importedPagePreview.text(), /Imported Markdown Page/);

    const directResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Direct Markdown Page", kind: "page", language: "en", markdown: "## Written in Studio\n\nDirect **Markdown** content.\n" })
    });
    assert.equal(directResponse.status, 201);
    const direct = await directResponse.json();
    assert.equal(direct.url, "/direct-markdown-page/");
    assert.match(direct.body, /Direct \*\*Markdown\*\* content\./);
    const directPreview = await fetch(`${baseUrl}${direct.url}?__edgepress_preview=1`);
    assert.equal(directPreview.status, 200);
    assert.match(await directPreview.text(), /Written in Studio/);

    const malformedResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Malformed Import", kind: "page", markdown: "---\ntitle: Missing closing delimiter\n" })
    });
    assert.equal(malformedResponse.status, 400);

    const oversizedResponse = await fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Oversized Import", kind: "page", markdown: "x".repeat(5 * 1024 * 1024 + 1) })
    });
    assert.equal(oversizedResponse.status, 413);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Studio exposes editable home and archive pages and keeps visual blocks in the document flow", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-system-pages-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "system page fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en", title: "System pages fixture" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const listResponse = await fetch(`${baseUrl}/__edgepress/api/documents`);
    assert.equal(listResponse.status, 200);
    const documents = await listResponse.json();
    const homeItem = documents.find((item) => item.systemPage === "home");
    const archiveItem = documents.find((item) => item.systemPage === "archive");
    assert.ok(homeItem?.virtual, "generated homepage is searchable as an editable page");
    assert.ok(archiveItem?.virtual, "generated archive is searchable as an editable page");

    const homeResponse = await fetch(`${baseUrl}/__edgepress/api/document?file=${encodeURIComponent(homeItem.file)}`);
    assert.equal(homeResponse.status, 200);
    const home = await homeResponse.json();
    assert.equal(home.url, "/");
    assert.equal(home.virtual, true);
    const blocks = {
      version: 1,
      design: { breakpoints: { mobile: 640, tablet: 960 } },
      elements: [{ id: "system-parent", type: "section", props: {}, children: [{ id: "system-child", type: "heading", props: { text: "Visual element in the page flow", level: 2 }, children: [] }] }],
      notion: { version: 1, format: "notion-blocks", blocks: [{ id: "system-notion", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: "Notion block in the page flow", link: null } }] } }] }
    };
    const homeRaw = `${home.raw}# Markdown in the page flow\n\n${NOTION_MARKER}\n\n${ELEMENTS_MARKER}\n`;
    const saveHome = await fetch(`${baseUrl}/__edgepress/api/save`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: home.file, raw: homeRaw, blocks })
    });
    assert.equal(saveHome.status, 200);
    const savedHome = await saveHome.json();
    assert.equal(savedHome.systemPage, "home");
    assert.equal(savedHome.contentAst.children.find((node) => node.type === "elements").children[0].id, "system-parent");
    const homePreview = await fetch(`${baseUrl}/?__edgepress_preview=1`);
    assert.equal(homePreview.status, 200);
    const homeHtml = await homePreview.text();
    assert.match(homeHtml, /Markdown in the page flow/);
    assert.match(homeHtml, /Notion block in the page flow/);
    assert.match(homeHtml, /Visual element in the page flow/);

    const archiveResponse = await fetch(`${baseUrl}/__edgepress/api/document?file=${encodeURIComponent(archiveItem.file)}`);
    assert.equal(archiveResponse.status, 200);
    const archive = await archiveResponse.json();
    const archiveRaw = `${archive.raw}An introduction written in the archive page editor.\n`;
    const saveArchive = await fetch(`${baseUrl}/__edgepress/api/save`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: archive.file, raw: archiveRaw, blocks: null })
    });
    assert.equal(saveArchive.status, 200);
    const archivePreview = await fetch(`${baseUrl}/archives/?__edgepress_preview=1`);
    assert.equal(archivePreview.status, 200);
    assert.match(await archivePreview.text(), /An introduction written in the archive page editor\./);
    const sitemap = await readFile(resolve(siteDir, "dist/sitemap.xml"), "utf8");
    assert.equal((sitemap.match(/https:\/\/example\.org\/archives\//g) || []).length, 1, "an editable archive source must not duplicate its generated sitemap URL");
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Studio exposes Notion-flavored Markdown export for the selected block data", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-notion-export-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "Notion export fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home.md"), "---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Home\n");
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const response = await fetch(`${baseUrl}/__edgepress/api/notion/markdown`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blocks: [{ id: "p1", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: "Imported text" }, plain_text: "Imported text" }] } }] })
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).markdown, "Imported text\n");
    const invalid = await fetch(`${baseUrl}/__edgepress/api/notion/markdown`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blocks: {} })
    });
    assert.equal(invalid.status, 400);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Notion-only sidecars survive draft preview, save, and production rendering", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-notion-only-draft-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "Notion draft fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    const raw = "---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Home\n\n<!-- edgepress:notion -->\n";
    await writeFile(resolve(siteDir, "content/pages/home.md"), raw);
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const richText = (text) => [{ type: "text", text: { content: text }, plain_text: text }];
    const block = {
      object: "block", id: "tabs-only", type: "tab", tab: {}, children: [
        { object: "block", id: "tab-label", type: "paragraph", paragraph: { rich_text: richText("Overview") }, children: [
          { object: "block", id: "tab-content", type: "paragraph", paragraph: { rich_text: richText("Notion-only page content") } }
        ] }
      ]
    };
    const blocks = { version: 1, elements: [], notion: { version: 1, format: "notion-blocks", blocks: [block] } };
    const draftResponse = await fetch(`${baseUrl}/__edgepress/api/draft`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: "pages/home.md", raw, blocks })
    });
    assert.equal(draftResponse.status, 200);
    const draft = await draftResponse.json();
    const previewResponse = await fetch(`${baseUrl}${draft.preview}`);
    assert.equal(previewResponse.status, 200);
    const previewHtml = await previewResponse.text();
    assert.match(previewHtml, /class="ep-notion-tabs"/);
    assert.match(previewHtml, /Notion-only page content/);
    assert.match(previewHtml, /data-ep-id="tabs-only"/);

    const saveResponse = await fetch(`${baseUrl}/__edgepress/api/save`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: "pages/home.md", raw, blocks })
    });
    assert.equal(saveResponse.status, 200);
    const saved = await saveResponse.json();
    assert.match(saved.raw, /blocks: home\.blocks\.json/);
    const sidecar = JSON.parse(await readFile(resolve(siteDir, "content/pages/home.blocks.json"), "utf8"));
    assert.equal(sidecar.notion.blocks[0].children[0].children[0].paragraph.rich_text[0].plain_text, "Notion-only page content");
    const productionHtml = await readFile(resolve(siteDir, "dist/index.html"), "utf8");
    assert.match(productionHtml, /class="ep-notion-tabs"/);
    assert.match(productionHtml, /Notion-only page content/);
    assert.doesNotMatch(productionHtml, /data-ep-id=/);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Agent context, validate, preview, revision check, and commit use the same Studio document model", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-agent-flow-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "Agent flow fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    const file = resolve(siteDir, "content/pages/home.md");
    await writeFile(file, "---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Home\n");
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const contextResponse = await fetch(`${baseUrl}/__edgepress/api/agent/context?file=pages%2Fhome.md`);
    assert.equal(contextResponse.status, 200);
    const context = await contextResponse.json();
    assert.match(context.revision, /^[a-f0-9]{64}$/);
    const payload = { file: context.file, revision: context.revision, operations: [{ type: "markdown.append", markdown: "## Added by agent" }] };
    const previewResponse = await fetch(`${baseUrl}/__edgepress/api/agent/operations`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, mode: "preview" })
    });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.previewed, true);
    assert.match(await readFile(file, "utf8"), /# Home\n$/);
    const previewPage = await fetch(`${baseUrl}${preview.preview}`);
    assert.equal(previewPage.status, 200);
    assert.match(await previewPage.text(), /Added by agent/);

    const commitResponse = await fetch(`${baseUrl}/__edgepress/api/agent/operations`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, mode: "commit" })
    });
    assert.equal(commitResponse.status, 200);
    const committed = await commitResponse.json();
    assert.equal(committed.committed, true);
    assert.notEqual(committed.revision, context.revision);
    assert.match(await readFile(file, "utf8"), /## Added by agent/);

    const staleResponse = await fetch(`${baseUrl}/__edgepress/api/agent/operations`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, mode: "commit" })
    });
    assert.equal(staleResponse.status, 409);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});

test("Studio keeps concurrent page builds available and removes deleted routes from both outputs", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-concurrent-preview-builds-"));
  const rootTemp = `${resolve(tmpdir())}${sep}`;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "preview fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home.md"), "---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Home\n");
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = `http://${studio.host}:${studio.port}`;
    const created = await Promise.all(["Directory One", "Directory Two", "Directory Three", "Directory Four"].map(async (title) => {
      const response = await fetch(`${baseUrl}/__edgepress/api/new`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, kind: "page", language: "en" })
      });
      assert.equal(response.status, 201);
      return response.json();
    }));

    for (const document of created) {
      const response = await fetch(`${baseUrl}${document.url}?__edgepress_preview=1`);
      assert.equal(response.status, 200, `${document.url} must remain available in the editor preview`);
      assert.match(await response.text(), new RegExp(document.title));
    }

    const duplicates = await Promise.all([1, 2].map(() => fetch(`${baseUrl}/__edgepress/api/new`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Contended Page", slug: "contended-page", kind: "page", language: "en" })
    })));
    assert.deepEqual(duplicates.map((response) => response.status).sort(), [201, 409], "concurrent duplicate page creation must have one winner");

    const removed = created[0];
    const [draftResponse, deleteResponse] = await Promise.all([fetch(`${baseUrl}/__edgepress/api/draft`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: removed.file, raw: removed.raw.replace("Directory One", "Edited Directory One") })
    }), fetch(`${baseUrl}/__edgepress/api/delete`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: removed.file })
    })]);
    assert.ok([200, 404].includes(draftResponse.status), "draft edits concurrent with deletion either finish first or see the deleted document");
    assert.equal(deleteResponse.status, 200);
    const removedPreview = await fetch(`${baseUrl}${removed.url}?__edgepress_preview=1`);
    assert.equal(removedPreview.status, 404, "deleted pages must not remain in the editor preview build");
    const removedStatic = await fetch(`${baseUrl}${removed.url}`);
    assert.equal(removedStatic.status, 404, "deleted pages must not remain in the production build output");
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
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

test("Editor server defaults to the site preview and opens editing only at its explicit route", async () => {
  const siteDir = await mkdtemp(join(tmpdir(), "edgepress-preview-first-"));
  const rootTemp = resolve(tmpdir()) + sep;
  assert.ok(resolve(siteDir).startsWith(rootTemp), "preview-first fixture must stay in the temp directory");
  let studio;
  try {
    await mkdir(resolve(siteDir, "content/pages"), { recursive: true });
    await writeFile(resolve(siteDir, "content/pages/home.md"), "---\ntitle: Preview home\nlang: en\nurl: /\nhomepage: true\n---\n\n# Preview home\n");
    await writeFile(resolve(siteDir, "content/pages/about.md"), "---\ntitle: About page\nlang: en\nurl: /about/\n---\n\n# About page\n");
    const config = {
      ...baseConfig,
      site: { ...baseConfig.site, language: "en", title: "Preview-first fixture" },
      build: { ...baseConfig.build, contentDir: "content", themesDir: resolve(root, "themes"), outputDir: "dist", cacheDir: ".edgepress-cache" }
    };
    studio = await startEditorServer(config, { cwd: siteDir, port: 0 });
    const baseUrl = "http://" + studio.host + ":" + studio.port;
    const rootResponse = await fetch(baseUrl + "/");
    assert.equal(rootResponse.status, 200);
    const rootHtml = await rootResponse.text();
    assert.match(rootHtml, /Preview home/);
    assert.doesNotMatch(rootHtml, /id="studio"/);
    assert.match(rootHtml, /\/_edgepress\/preview-assets\//);
    const aboutResponse = await fetch(baseUrl + "/about/");
    assert.equal(aboutResponse.status, 200);
    assert.match(await aboutResponse.text(), /About page/);
    const editorResponse = await fetch(baseUrl + "/__edgepress/edit?file=pages%2Fabout.md");
    assert.equal(editorResponse.status, 200);
    assert.match(await editorResponse.text(), /id="studio"/);
    assert.equal((await fetch(baseUrl + "/_edgepress/editor.js")).status, 200);
  } finally {
    await studio?.close();
    await rm(siteDir, { recursive: true, force: true });
  }
});
