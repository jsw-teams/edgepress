import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createBuiltInComponents } from "../src/components/index.js";
import { buildSite } from "../src/build.js";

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
      '{% video src="/media/clip.mp4" title="Demo clip" durationSeconds=42 /%}',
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
    // Image viewer uses keyboard & pointer/wheel gestures without a toolbar button bar
    const ivSrc = await readFile(new URL("../src/components/image-viewer/manager.js", import.meta.url), "utf8");
    assert.match(ivSrc, /"wheel"/, "image viewer supports mouse wheel zoom");
    assert.doesNotMatch(ivSrc, /ep-lightbox-btn|ep-lightbox-nav/, "image viewer removes button toolbar clutter");
    // Unused design-presets CSS is pruned per page and overlay CSS is deferred non-blocking
    const siteCssHref = home.match(/<link rel="stylesheet" href="(\/assets\/ep-site\.[a-f0-9]+\.css)">/)?.[1];
    assert.ok(siteCssHref, "page emits a single pruned critical stylesheet");
    const siteCss = await readFile(join(root, "dist", siteCssHref.slice(1)), "utf8");
    assert.doesNotMatch(siteCss, /data-ep-design="de-stijl"/, "unused design presets are pruned from critical CSS");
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
