import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createBuiltInComponents } from "../src/components/index.js";
import { buildSite } from "../src/build.js";
import { createImagePipeline, preloadPriorityImages } from "../src/images.js";

test("createBuiltInComponents unifies all 13 core capabilities as first-class configurable components", () => {
  const builtIns = createBuiltInComponents({
    site: { title: "Unified", url: "https://unified.example", language: "en" },
    theme: {
      name: "canvas",
      dataSaver: { enabled: true, mode: "manual", toggle: true }
    },
    components: {
      music: { enabled: true, tracks: { main: { src: "/audio/a.mp3", title: "Track A" } } },
      video: { enabled: true },
      docViewer: { enabled: true },
      imageViewer: { enabled: true },
      search: { enabled: true },
      sitemap: { enabled: true },
      robots: { enabled: true },
      consent: { enabled: true },
      toc: { enabled: true },
      sponsor: { enabled: true, autoPost: true, channels: [{ label: "GitHub", url: "https://github.com/sponsors/demo" }] },
      accessibility: { enabled: true },
      code: { enabled: true, previewLines: 12 },
      languageSelector: { enabled: true, autoDetect: true },
      postNavigation: { enabled: true },
      externalLinks: { enabled: true, trustedDomains: ["*.unified.example", ".partner.net"] }
    }
  });

  for (const name of [
    "music", "media", "docViewer", "imageViewer", "search",
    "sitemap", "robots", "consent", "toc", "sponsor",
    "accessibility", "code", "languageSelector", "postNavigation", "externalLinks", "dataSaver"
  ]) {
    assert.ok(builtIns[name], `built-in component "${name}" must be registered`);
    assert.equal(builtIns[name].enabled, true, `built-in component "${name}" should be enabled`);
  }
  assert.ok(builtIns.externalLinks.siteHosts.includes("unified.example"));
  assert.ok(builtIns.externalLinks.siteHosts.includes("www.unified.example"));
  assert.deepEqual(builtIns.externalLinks.trustedDomains, ["*.unified.example", "*.partner.net"]);
  assert.equal(builtIns.languageSelector.autoDetect, true);
  assert.equal(builtIns.dataSaver.scope, "theme");
  assert.equal(builtIns.dataSaver.mode, "manual");
  assert.equal(builtIns.code.previewLines, 12);
});

test("unified components render tags on demand, support theme.dataSaver, and emit zero native checkbox/radio/range/select controls", async () => {
  const root = await mkdtemp(join(tmpdir(), "ep-unified-components-"));
  try {
    await mkdir(join(root, "content/posts"), { recursive: true });
    await mkdir(join(root, "content/pages/home"), { recursive: true });
    await writeFile(join(root, "content/pages/home/en.md"), [
      "---",
      "title: Unified Home",
      "lang: en",
      "homepage: true",
      "---",
      "",
      "# Unified Home",
      "",
      "Overview text."
    ].join("\n"), "utf8");

    await writeFile(join(root, "content/posts/second.md"), [
      "---",
      "title: Second Article",
      "date: 2026-12-20",
      "lang: en",
      "url: /second/",
      "---",
      "",
      "Follow-up post."
    ].join("\n"), "utf8");

    await writeFile(join(root, "content/posts/showcase.md"), [
      "---",
      "title: Component Showcase",
      "date: 2027-01-01",
      "lang: en",
      "url: /showcase/",
      "---",
      "",
      "## Video",
      "",
      '{% video src="/media/clip.mp4" subtitle="/media/clip.zh.vtt" vtt="/media/clip.en.vtt" /%}',
      "",
      "## Spatial",
      "",
      '{% object3d src="/models/module.glb" autoRotate=true autoPlay=false rotateSpeed=0.5 /%}',
      "",
      "## Document",
      "",
      '{% docviewer src="/docs/spec.pdf" title="EdgePress Spec" format="pdf" height=480 /%}',
      "",
      "## Image",
      "",
      '{% imageviewer src="/images/plate.webp" alt="Architectural plate" caption="Plate 01" gallery="g1" /%}',
      "",
      "## Code",
      "",
      "```js",
      "export const ready = true;",
      "```"
    ].join("\n"), "utf8");

    await buildSite({
      site: { title: "Unified", url: "https://unified.example", language: "en" },
      theme: {
        name: "canvas",
        dataSaver: { enabled: true, mode: "manual", toggle: true, targets: ["image", "video", "audio", "document", "spatial", "sponsor"] }
      },
      components: {
        search: { enabled: true },
        sitemap: { enabled: true },
        robots: { enabled: true },
        consent: { enabled: true, rememberAppearance: true },
        toc: { enabled: true },
        sponsor: {
          enabled: true,
          autoPost: true,
          channels: [
            { id: "gh", label: "GitHub", url: "https://github.com/sponsors/demo" },
            { id: "qr", label: "WeChat", qr: "/images/qr.webp" }
          ]
        },
        accessibility: { enabled: true, speech: true, fontScale: true },
        code: { enabled: true, previewLines: 14 },
        docViewer: { enabled: true },
        imageViewer: { enabled: true },
        video: { enabled: true },
        postNavigation: { enabled: true }
      },
      build: {
        contentDir: "content",
        pagesDir: "content/pages",
        outputDir: "dist",
        staticDir: null,
        assetsDir: null,
        cacheDir: ".edgepress",
        incremental: false
      }
    }, root);

    const showcase = await readFile(join(root, "dist/showcase/index.html"), "utf8");
    const home = await readFile(join(root, "dist/index.html"), "utf8");
    const sitemap = await readFile(join(root, "dist/sitemap.xml"), "utf8");
    const robots = await readFile(join(root, "dist/robots.txt"), "utf8");
    const assets = await readdir(join(root, "dist/assets"));

    // All built-in components emit expected static markers & on-demand runtimes
    assert.match(showcase, /data-ep-player="true"/);
    assert.match(showcase, /data-ep-doc-viewer="true"/);
    assert.match(showcase, /data-ep-image-viewer="true"/);
    assert.match(showcase, /data-ep-sponsor="true"/);
    assert.match(showcase, /data-ep-post-nav="true"/);
    assert.ok(assets.some((f) => f.startsWith("ep-post-navigation.") && f.endsWith(".css")));
    assert.match(showcase, /data-ep-toc/);
    assert.match(showcase, /class="ep-code-block"/);
    assert.match(showcase, /name="ep-data-saver-config"/);
    assert.match(showcase, /name="ep-accessibility-config"/);
    assert.match(showcase, /name="ep-code-config"/);
    assert.match(showcase, /name="ep-consent-config"/);
    assert.match(showcase, /name="ep-search-config"/);
    assert.match(sitemap, /https:\/\/unified\.example\/showcase\//);
    assert.match(robots, /Sitemap: https:\/\/unified\.example\/sitemap\.xml/);

    // On-demand isolation: home page has NO doc-viewer, sponsor, or code scripts
    assert.doesNotMatch(home, /ep-doc-viewer\./);
    assert.doesNotMatch(home, /ep-sponsor\./);
    assert.doesNotMatch(home, /ep-code\./);

    // Zero native checkboxes, radios, ranges, or selects in static HTML or consent runtime
    assert.doesNotMatch(showcase, /<input[^>]+type="(?:checkbox|radio|range)"|<select\b/i);
    const consentJsFile = assets.find((f) => f.startsWith("ep-consent.") && f.endsWith(".js"));
    assert.ok(consentJsFile);
    const consentJs = await readFile(join(root, "dist/assets", consentJsFile), "utf8");
    assert.doesNotMatch(consentJs, /type="checkbox"|type='checkbox'|type\s*=\s*"checkbox"/);
    assert.match(consentJs, /ep-consent-icon/, "consent trigger renders as an icon button");
    assert.match(consentJs, /ep-consent-overview/, "consent dialog renders structured compliance overview");
    assert.match(consentJs, /ep-consent-layer/, "consent dialog renders hierarchical disclosure layers");
    assert.doesNotMatch(consentJs, /ep-consent-region-picker/, "consent jurisdiction is auto-detected without manual switching");
    assert.doesNotMatch(consentJs, /ep-consent-gpc-value/, "consent hides internal GPC debug indicators from visitors");
    assert.doesNotMatch(consentJs, /settings:request/, "changing appearance never re-pops consent banner");
    const extSrc = await readFile(new URL("../src/components/external-links/manager.js", import.meta.url), "utf8");
    assert.match(extSrc, /url\.href/, "externalLinks dialog displays full destination URL");
    assert.match(extSrc, /selfHosts/, "externalLinks auto-trusts current site host");
    // HK and TW are separate jurisdictions (never combined), and ESA via headers are parsed
    const consentComp = createBuiltInComponents({ site: { title: "Geo", url: "https://geo.example", language: "zh-CN" }, components: { consent: { enabled: true } } }).consent.pageConfig("zh-CN");
    assert.ok(consentComp.jurisdictions.HK && consentComp.jurisdictions.TW && !consentComp.jurisdictions.HKTW);
    assert.doesNotMatch(consentComp.jurisdictions.HK.law, /台湾|台灣|PDPA/i);
    assert.doesNotMatch(consentComp.jurisdictions.TW.law, /香港|PDPO/i);
    assert.match(consentJs, /x-esa-country/, "consent runtime supports ESA geo header detection");
    // Appearance has no privacy choices link
    const uiSrc = await readFile(new URL("../themes/canvas/assets/ui.js", import.meta.url), "utf8");
    assert.doesNotMatch(uiSrc, /ep-appearance-privacy/, "appearance panel does not embed privacy choices link");
    // Image viewer uses keyboard & pointer/wheel gestures without toolbar buttons or double-click toggle
    const ivSrc = await readFile(new URL("../src/components/image-viewer/manager.js", import.meta.url), "utf8");
    assert.match(ivSrc, /"wheel"/, "image viewer supports mouse wheel zoom");
    assert.doesNotMatch(ivSrc, /ep-lightbox-btn|ep-lightbox-nav/, "image viewer removes button toolbar clutter");
    assert.doesNotMatch(ivSrc, /"dblclick"/, "image viewer disables double-click zoom toggle");
    // Simplified video syntax emits cinema skin and WebVTT tracks without requiring title/poster
    assert.match(showcase, /data-ep-player-skin="cinema"/, "video defaults to floating cinema skin");
    assert.match(showcase, /<track\b[^>]*src="\/media\/clip\.zh\.vtt"/, "video accepts simplified subtitle path");
    assert.match(showcase, /<track\b[^>]*src="\/media\/clip\.en\.vtt"/, "video accepts simplified vtt path");
    const mediaPlayerSrc = await readFile(new URL("../src/components/media-player.js", import.meta.url), "utf8");
    assert.doesNotMatch(mediaPlayerSrc, /ep-video-cue/, "video player follows native browser UX without an obstructing center overlay button");
    assert.match(mediaPlayerSrc, /http:\/\/www\.w3\.org\/2000\/svg/, "media player renders crisp vector SVG icons at runtime");
    assert.match(mediaPlayerSrc, /ep-media-menu--/, "video player provides expandable popover menus for multi-subtitle and multi-speed selection");
    assert.match(mediaPlayerSrc, /ensureLoadedMetadata/, "PiP lazily loads metadata instead of staying disabled before playback");
    assert.match(mediaPlayerSrc, /toggleFullscreen/, "video player supports full stage fullscreen + Safari webkit fallback");
    assert.match(mediaPlayerSrc, /ep-media-seek-tip/, "video timeline shows hover timestamp/chapter preview tooltip");
    assert.match(showcase, /label="中文"|label="简体中文"|label="English"/, "simplified subtitle syntax generates readable language labels");
    // Simplified object3d syntax emits auto-rotate / auto-play / rotate-speed attributes
    assert.match(showcase, /data-ep-auto-rotate="true"/, "object3d supports autoRotate option");
    assert.match(showcase, /data-ep-auto-play="false"/, "object3d supports autoPlay option");
    assert.match(showcase, /data-ep-rotate-speed="0\.5"/, "object3d supports rotateSpeed option");
    // Render-blocking CSS elimination: critical CSS is pruned, minified, and inlined directly in <head>
    const criticalStyleMatch = home.match(/<style data-ep-critical-css>([\s\S]*?)<\/style>/);
    assert.ok(criticalStyleMatch && criticalStyleMatch[1].length > 500, "critical CSS is pruned, minified, and inlined in <head>");
    assert.doesNotMatch(
      home.replace(/<noscript>[\s\S]*?<\/noscript>/gi, ""),
      /<link\b[^>]*rel="stylesheet"[^>]*>/i,
      "live HTML has zero render-blocking stylesheet links"
    );
    const siteCssHref = home.match(/<noscript><link rel="stylesheet" href="(\/assets\/ep-site\.[a-f0-9]+\.css)"><\/noscript>/)?.[1];
    assert.ok(siteCssHref, "page still emits pruned critical stylesheet file for noscript fallback");
    const siteCss = await readFile(join(root, "dist", siteCssHref.slice(1)), "utf8");
    assert.doesNotMatch(siteCss, /data-ep-design="de-stijl"/, "unused design presets are pruned from critical CSS");
    assert.doesNotMatch(criticalStyleMatch[1], /data-ep-design="de-stijl"/, "unused design presets are pruned from inlined critical CSS");
    assert.match(criticalStyleMatch[1], /\.ep-scroll-rail\b/, "homepage retains moving TOC-style scroll-rail styles in critical CSS");
    assert.doesNotMatch(criticalStyleMatch[1], /\.ep-return-strip\b/, "embedded bottom return strip is removed in favor of moving scroll rail");
    assert.match(home, /data-ep-deferred-style/, "overlay component CSS loads non-render-blocking");
    assert.match(home, /data-ep-search-open/, "search trigger is SSR-rendered to prevent header layout shift");
    const codeJsFile = assets.find((f) => f.startsWith("ep-code.") && f.endsWith(".js"));
    assert.ok(codeJsFile);
    const codeJs = await readFile(join(root, "dist/assets", codeJsFile), "utf8");
    assert.doesNotMatch(codeJs, /ep-code-wrap/, "code block defaults to wrapping without a wrap toggle button");
    const musicSrc = await readFile(new URL("../src/runtime/music.js", import.meta.url), "utf8");
    assert.match(musicSrc, /softNavigate/, "music runtime keeps audio continuous across page navigation");
    assert.match(showcase, /data-toc-top/, "TOC integrates back-to-top control");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("each built-in component can be cleanly disabled via false", async () => {
  const root = await mkdtemp(join(tmpdir(), "ep-disable-components-"));
  try {
    await mkdir(join(root, "content/posts"), { recursive: true });
    await mkdir(join(root, "content/pages/home"), { recursive: true });
    await writeFile(join(root, "content/pages/home/en.md"), "---\ntitle: Minimal\nlang: en\nhomepage: true\n---\n\n# Minimal\n\n```js\n1 + 1\n```\n", "utf8");
    await buildSite({
      site: { title: "Minimal", url: "https://minimal.example", language: "en" },
      theme: { name: "canvas", dataSaver: false },
      components: {
        music: false,
        video: false,
        docViewer: false,
        imageViewer: false,
        search: false,
        sitemap: false,
        robots: false,
        consent: false,
        toc: false,
        sponsor: false,
        accessibility: false,
        code: false,
        languageSelector: false
      },
      build: {
        contentDir: "content",
        pagesDir: "content/pages",
        outputDir: "dist",
        staticDir: null,
        assetsDir: null,
        cacheDir: ".edgepress",
        incremental: false
      }
    }, root);

    const home = await readFile(join(root, "dist/index.html"), "utf8");
    assert.doesNotMatch(home, /ep-code-bar|ep-code\./);
    assert.doesNotMatch(home, /ep-accessibility\./);
    assert.doesNotMatch(home, /ep-image-viewer\./);
    assert.doesNotMatch(home, /ep-data-saver/);
    assert.doesNotMatch(home, /ep-search\./);
    assert.doesNotMatch(home, /ep-consent\./);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("createImagePipeline supports adaptive page-tailored imageCrops and hoists LCP preload to top of head", async () => {
  const root = await mkdtemp(join(tmpdir(), "ep-image-crops-"));
  try {
    const out = join(root, "dist");
    const cache = join(root, ".edgepress");
    await mkdir(join(out, "brand"), { recursive: true });
    // Minimal valid 1600x1200 PNG header (IHDR chunk)
    const png = Buffer.alloc(32);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]).copy(png, 0);
    png.writeUInt32BE(1600, 16);
    png.writeUInt32BE(1200, 20);
    await writeFile(join(out, "brand/hero.png"), png);
    const cropCalls = [];
    const fakeSharp = (file) => ({
      rotate() { return this; },
      resize(width, height, opts) {
        cropCalls.push({ file, width, height, fit: opts.fit, position: opts.position });
        return this;
      },
      webp() { return this; },
      async toBuffer() { return Buffer.from("RIFF\x1e\x00\x00\x00WEBPVP8 \x0a\x00\x00\x00\x00\x00\x00\x00\x00\x00\x80\x01\xd8\x00"); }
    });
    const optimize = createImagePipeline(out, {}, {
      cacheDir: cache,
      sharp: fakeSharp,
      imageCrops: {
        "/brand/hero.png": {
          routes: ["/"],
          widths: [384, 768],
          aspect: [16, 9],
          position: "attention",
          sizes: "(max-width: 832px) 100vw, 384px"
        }
      }
    });
    const input = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>T</title><link rel="stylesheet" href="/a.css"></head><body><main><img src="/brand/hero.png" alt="Hero" loading="eager" fetchpriority="high"></main></body></html>';
    const cropped = preloadPriorityImages(await optimize(input, out, "/"));
    assert.deepEqual(cropCalls.map((c) => [c.width, c.height, c.fit]), [[384, 216, "cover"], [768, 432, "cover"]]);
    assert.match(cropped, /src="\/brand\/hero-c16x9-768\.webp"/, "replaces oversized source with cropped variant");
    assert.match(cropped, /width="768" height="432"/, "updates intrinsic dimensions to cropped aspect ratio");
    assert.match(cropped, /decoding="sync"/, "LCP image uses synchronous decoding to reduce element render delay");
    assert.match(cropped, /srcset="\/brand\/hero-c16x9-384\.webp 384w, \/brand\/hero-c16x9-768\.webp 768w"/);
    const vp = cropped.indexOf('name="viewport"');
    const preload = cropped.indexOf('<link rel="preload" as="image" href="/brand/hero-c16x9-768.webp"');
    const css = cropped.indexOf('<link rel="stylesheet"');
    assert.ok(vp > 0 && preload > vp && preload < css, "LCP image preload is hoisted immediately after viewport before stylesheets");

    // Non-LCP image rule (lcp: false) stays lazy and never steals preload bandwidth
    const nonLcpOptimize = createImagePipeline(out, {}, {
      sharp: fakeSharp,
      imageCrops: {
        "/brand/hero.png": { widths: [384, 768], aspect: [4, 3], quality: 76, lcp: false }
      }
    });
    const nonLcpHtml = preloadPriorityImages(await nonLcpOptimize(input, out, "/"));
    assert.match(nonLcpHtml, /loading="lazy"/, "lcp:false image stays lazy");
    assert.doesNotMatch(nonLcpHtml, /fetchpriority="high"/, "lcp:false image strips fetchpriority=high and skips preload");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("categories, tags, archives, and {% taxonomy %} are generated automatically from posts without manual Markdown pages", async () => {
  const root = await mkdtemp(join(tmpdir(), "ep-auto-taxonomies-"));
  try {
    await mkdir(join(root, "content/posts"), { recursive: true });
    await mkdir(join(root, "content/pages/home"), { recursive: true });
    await writeFile(join(root, "content/pages/home/zh-cn.md"), [
      "---",
      "title: 自动分类站点",
      "lang: zh-CN",
      "homepage: true",
      "---",
      "",
      "# 自动分类站点",
      "",
      '{% taxonomy kind="categories" class="home-cats" /%}'
    ].join("\n"), "utf8");
    await writeFile(join(root, "content/posts/esa.md"), [
      "---",
      "title: 阿里云 ESA 实践",
      "date: 2026-12-20",
      "lang: zh-CN",
      "category: 阿里云",
      "tags:",
      "  - ESA",
      "  - 边缘计算",
      "---",
      "",
      "正文内容。"
    ].join("\n"), "utf8");
    await writeFile(join(root, "content/posts/ssl.md"), [
      "---",
      "title: 自动续签 SSL 证书",
      "date: 2026-12-22",
      "lang: zh-CN",
      "category: SSL 证书",
      "tags:",
      "  - HTTPS",
      "  - ESA",
      "---",
      "",
      "证书正文。"
    ].join("\n"), "utf8");

    await buildSite({
      site: { title: "自动分类", url: "https://tax.example", language: "zh-CN" },
      theme: { name: "canvas" },
      archive: { presentation: "typographic-atlas", kicker: false },
      taxonomies: {
        categories: {
          slugs: { "阿里云": "aliyun", "SSL 证书": "ssl-certificates" },
          labels: { "阿里云": "云服务", "SSL 证书": "证书" }
        }
      },
      components: { sitemap: { enabled: true }, search: false, consent: false },
      build: {
        contentDir: "content",
        pagesDir: "content/pages",
        outputDir: "dist",
        staticDir: null,
        assetsDir: null,
        cacheDir: ".edgepress",
        incremental: false
      }
    }, root);

    const [home, archives, catIndex, catAliyun, tagIndex, tagEsa, postHtml, sitemap] = await Promise.all([
      readFile(join(root, "dist/index.html"), "utf8"),
      readFile(join(root, "dist/archives/index.html"), "utf8"),
      readFile(join(root, "dist/categories/index.html"), "utf8"),
      readFile(join(root, "dist/categories/aliyun/index.html"), "utf8"),
      readFile(join(root, "dist/tags/index.html"), "utf8"),
      readFile(join(root, "dist/tags/esa/index.html"), "utf8"),
      readFile(join(root, "dist/posts/esa/index.html"), "utf8"),
      readFile(join(root, "dist/sitemap.xml"), "utf8")
    ]);

    assert.match(home, /class="ep-taxonomy-links home-cats"/);
    assert.match(home, /href="\/categories\/aliyun\/">云服务<\/a>/);
    assert.match(home, /href="\/categories\/ssl-certificates\/">证书<\/a>/);
    assert.match(archives, /class="ep-taxonomy-bar"/);
    assert.match(archives, /href="\/categories\/"/);
    assert.match(archives, /href="\/tags\/"/);
    assert.match(catIndex, /href="\/categories\/aliyun\/"/);
    assert.match(catAliyun, /阿里云 ESA 实践/);
    assert.doesNotMatch(catAliyun, /自动续签 SSL 证书/);
    assert.match(catAliyun, /class="ep-taxonomy-crumb"/, "child category renders parent breadcrumb above heading");
    assert.match(catAliyun, /data-ep-ancestor="true"/, "top-level categories link stays active as parent without mixing child links");
    assert.match(catAliyun, /class="ep-taxonomy-subbar"/, "child categories render in a subordinate secondary bar");
    const catPrimaryBar = catAliyun.match(/<nav class="ep-taxonomy-bar"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || "";
    assert.equal([...catPrimaryBar.matchAll(/<a\b/g)].length, 3, "primary taxonomy bar keeps strictly 3 top-level scopes (All/Categories/Tags)");
    assert.match(tagIndex, /href="\/tags\/esa\/"/);
    assert.match(tagEsa, /阿里云 ESA 实践/);
    assert.match(tagEsa, /自动续签 SSL 证书/);
    assert.match(tagEsa, /class="ep-taxonomy-crumb"/, "child tag renders parent breadcrumb above heading");
    assert.match(tagEsa, /class="ep-taxonomy-subbar"/, "child tags render in a subordinate secondary bar");
    assert.match(postHtml, /<a class="ep-tag-link" href="\/tags\/esa\/">/);
    assert.match(sitemap, /https:\/\/tax\.example\/categories\/aliyun\//);
    assert.match(sitemap, /https:\/\/tax\.example\/tags\/esa\//);
    for (const html of [archives, catIndex, catAliyun, tagIndex, tagEsa]) {
      assert.doesNotMatch(html, /<ul\b|<ol\b|<table\b|role="list"|ep-card|ep-badge/i);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
