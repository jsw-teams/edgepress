# Component Development & Built-in Component Specification

EdgePress unifies site capabilities into **first-class components**. Built-in components follow the same token, lifecycle, on-demand asset loading, accessibility, and cancelable interaction rules as site-local components in `components/`.

---

## 1. Fifteen Unified Built-in Components

Every built-in capability is configured under `components.<name>` in `site.config.js` (or overridden in `components.json`). Set any component to `false` or `{ enabled: false }` to disable it cleanly.

| Component | Config Key | Markdown Tag / Trigger | Responsibility |
| --- | --- | --- | --- |
| **Music Player** | `components.music` | `[data-ep-radio]` or header/dock launcher | Multi-track site audio with build-time real durations, waveform `peaks`, collapsible header/dock/inline modes, and `preload="none"`. |
| **Video & Audio Player** | `components.media` (`components.video` alias) | `{% video src="..." subtitle="..." vtt="..." /%}` / `{% media ... /%}` | Native-browser-inspired vector-icon player (click video to play/pause, double-click fullscreen, bare left/right grouped controls, expandable multi-subtitle & multi-speed popover menus, lazy-ready Picture-in-Picture, hover seek preview, full keyboard shortcuts) with simplified `src`/`subtitle`/`vtt` syntax. |
| **Document Viewer** | `components.docViewer` | `{% docviewer ... /%}` | Architectural inline viewer for PDF/TXT/MD/JSON + structured download bar for DOCX/XLSX/PPTX, theater expand, unload/cancel, and Data-Saver gate. |
| **Image Viewer** | `components.imageViewer` | `{% imageviewer ... /%}` + `.ep-prose img` | Gesture-first `<dialog>` lightbox controlled by mouse wheel zoom, drag pan/swipe, pinch zoom, and keyboard (`Esc`, arrows, `+/-`/`0`, `R`), with zero button-bar clutter and no accidental double-click zoom toggle. |
| **Site Search** | `components.search` | `[data-ep-search-open]` / `Ctrl+K` / `⌘K` | Static offline search index (`search-index.json`) with heading-level section hits, CJK IME safety, and keyboard listbox. |
| **XML Sitemap** | `components.sitemap` | Build artifact `/sitemap.xml` | Canonical URL sitemap with explicit `lastmod` (never build time) and optional footer link (`showLink`). |
| **Robots Generator** | `components.robots` | Build artifact `/robots.txt` | Configurable `userAgent`, `allow`, `disallow`, and absolute `Sitemap:` directive. |
| **Cookies & Privacy Choice** | `components.consent` | Icon-only footer trigger + flush edge banner + `<dialog>` | Auto-detected global jurisdiction notices (separate HK PDPO, TW PDPA, MO PDPA, CN PIPL, EU GDPR, US CCPA/CPRA, etc., with Cloudflare + Alibaba Cloud ESA edge detection), silent GPC honoring, custom `role="switch"` controls, and layered visitor-first disclosures. |
| **Table of Contents (TOC)** | `components.toc` | Post/page headings (`toc: true/false`) | Container-query adaptive sticky rail vs inline reading bar with scroll progress, active section tracking, and collapsible/static modes. |
| **Sponsor Colophon** | `components.sponsor` | `{% sponsor ... /%}` or `autoPost: true` | Editorial hairline colophon with cancelable disclosure, `role="tablist"` channel switcher, lazy/Data-Saver-aware QR plates, and direct links. |
| **Accessibility** | `components.accessibility` | Automatic (`skipLink`, `#ep-sr-announcer`, header panel) | Skip link, ARIA live screen-reader announcements, cancelable Web Speech page reader (`speech`), font scaling (`A-`/`100%`/`A+`), reduced-motion switch, high-contrast `:focus-visible`. |
| **Code Block** | `components.code` | Fenced Markdown code blocks | Sticky language/line-count bar, Range-based `hidden="until-found"` fold/expand (preserves `Ctrl+F` & full copy), wrap toggle, subtle edge fade, clipboard fallback. |
| **Language Selector** | `components.languageSelector` | Header language picker + `hreflang` | Localized locale switcher, optional first-visit `autoDetect` redirect, session override persistence, backwards compatible with `i18n.languageSelector`. |
| **Post Navigation** | `components.postNavigation` | Post footer (`prev` / `next` / `archive`) | Theme-coordinated architectural previous/next article bar and archive return control emitted strictly on post pages. |
| **External Links** | `components.externalLinks` | External `<a>` click confirmation `<dialog>` | Displays the exact full destination URL before leaving the site, supports wildcard `trustedDomains`, and automatically trusts the current site host. |

> **Note:** Data-Saver (`省流模式`) is developed as a **Theme Development** capability (`theme.dataSaver`) that orchestrates manual multimedia loading across these components. See [Theme Development](THEME_DEV.md) and [Data Saver](DATA-SAVER.md).

---

## 2. Configuration Reference

```js
// site.config.js
export default {
  site: { title: "Example", url: "https://example.org", language: "en" },
  components: {
    music: {
      enabled: true,
      launcher: "header",      // "header" | "dock" | "inline"
      collapsed: true,
      collapsible: true,
      interactive: true,
      volume: 28,
      tracks: {
        morning: { src: "/audio/track.mp3", title: "Morning", artist: "Studio" }
      }
    },
    media: { enabled: true, interactive: true, skin: "editorial" }, // or components.video
    docViewer: { enabled: true, interactive: true, height: 540, download: true, defer: false },
    imageViewer: { enabled: true, autoEnhance: true, interactive: true, zoom: true, download: false },
    search: { enabled: true },
    sitemap: { enabled: true, showLink: true },
    robots: { enabled: true, userAgent: "*", allow: ["/"], disallow: [] },
    consent: { enabled: true, showBanner: true, rememberAppearance: true, policyUrl: "/privacy/" },
    toc: { enabled: true, depth: 3, interactive: true, collapsible: true },
    sponsor: {
      enabled: true,
      autoPost: false,
      interactive: true,
      collapsed: true,
      channels: [
        { id: "github", label: "GitHub Sponsors", url: "https://github.com/sponsors/example" },
        { id: "wechat", label: "WeChat", qr: "/images/wechat-qr.webp" }
      ]
    },
    accessibility: {
      enabled: true,
      skipLink: true,
      screenReader: true,
      speech: true,
      fontScale: true,
      reduceMotionToggle: true
    },
    code: {
      enabled: true,
      copy: true,
      wrap: true,
      collapse: true,
      lineCount: true,
      previewLines: 18,
      interactive: true
    },
    languageSelector: {
      enabled: true,
      autoDetect: true,
      interactive: true
    },
    postNavigation: {
      enabled: true,
      showArchive: true
    }
  }
};
```

### Markdown Tag Examples

```md
{% video src="/videos/demo.mp4" subtitle="/videos/demo.zh.vtt" vtt="/videos/demo.en.vtt" /%}

{% object3d src="/models/module.glb" autoRotate=true autoPlay=false rotateSpeed=0.6 /%}

{% docviewer src="/docs/spec.pdf" title="Architecture Spec" format="pdf" height=560 /%}

{% imageviewer src="/images/diagram.webp" alt="System topology" caption="Edge request flow" gallery="arch" /%}

{% sponsor title="Support this journal" channels=[{"label":"GitHub","url":"https://github.com/sponsors/example"}] /%}
```

### Adaptive Page-Tailored Image Cropping (`build.imageCrops`)

When `sharp` is installed in the site project, EdgePress automatically generates page-tailored cropped/resized WebP variants (cached in `.edgepress/image-cache/`) and hoists LCP image, critical CSS, and primary font preloads directly after `<meta name="viewport">`:

```js
// site.config.js
export default {
  build: {
    imageCrops: {
      "/brand/hero.webp": {
        routes: ["/"],
        widths: [384, 768],
        aspect: [16, 9],
        position: "attention",
        quality: 80,
        sizes: "(max-width: 832px) 100vw, 376px"
      }
    }
  }
};
```

---

## 3. Component Design, Palette & Interaction Standard

All built-in and custom components MUST follow these engineering rules so they integrate harmoniously with any Canvas theme configuration:

1. **Theme Palette Inheritance (Zero Hardcoded Palettes)**
   Read colors, borders, radii, typography, and motion exclusively from Canvas CSS custom properties:
   - Surfaces & inks: `--ep-color-canvas`, `--ep-color-surface`, `--ep-color-surface-muted`, `--ep-color-text`, `--ep-color-muted`, `--ep-color-brand`, `--ep-color-brand-hover`, `--ep-color-on-brand`, `--ep-color-accent`, `--ep-color-border`, `--ep-color-border-strong`, `--ep-color-focus`, `--ep-color-danger`.
   - Geometry & motion: `--ep-design-radius`, `--ep-design-motion`, `--ep-design-ease`, `--ep-duration-fast`.
   - Layout coordination: `--ep-header-height`, `--ep-dock-height`, `--ep-reading-inset`, `--ep-gutter`, `--ep-content-width`.
2. **Cancelable & Non-Intrusive Interaction**
   - Every modal, drawer, lightbox, disclosure, expanded viewer, speech session, and drag gesture MUST cancel cleanly via `Escape`, backdrop/outside click, and an explicit close/collapse button, restoring focus to its opener.
   - Interactive components MUST support `interactive: false` (globally or per tag) to render clean, passive, static HTML without injecting unnecessary scripts.
   - Honor both OS `prefers-reduced-motion: reduce` and the site's `html[data-ep-reduced-motion="true"]` accessibility state (via `window.EdgePress.reducedMotion()`).
3. **Zero Unstyled Native Controls or Floating Card Clichés**
   - Never emit native `<input type="checkbox">`, `<input type="radio">`, `<input type="range">`, or `<select>` inside component chrome. Use semantic `<button role="switch">`, `<button role="radio">`, `<div role="slider">`, and `<button role="tab">`.
   - Avoid floating drop-shadow boxes; use flush architectural hairline rules (`border-block-start: 2px solid var(--ep-color-brand)`).
4. **Scoped Runtime Lifecycle (`window.EdgePress`)**
   - Register browser modules with `window.EdgePress.register(name, selector, (el, scope) => cleanup)`.
   - Use `scope.listen`, `scope.resize`, `scope.visibility`, `scope.animation`, `scope.timeout`, `scope.dialog`, and `scope.cleanup` so every observer, timer, and listener releases automatically when nodes detach.
   - Always keep static HTML meaningful and accessible when JavaScript is disabled.

---

## 4. Authoring Custom Site Components

Place trusted ESM modules in `components/*.js` (auto-discovered during build). Export `register(api, options)`:

```js
export function register(api, options = {}) {
  api.addComponent("notice", {
    attributes: {
      title: { type: "string", required: true },
      tone: { type: "enum", values: ["note", "warning"], default: "note" }
    },
    render({ attrs, body, escapeHtml, html }) {
      const heading = `<strong>${escapeHtml(attrs.title)}</strong>`;
      return html("aside", {
        class: `site-notice site-notice--${attrs.tone}`,
        "data-ep-component": "notice",
        role: attrs.tone === "warning" ? "alert" : "note"
      }, `${heading}${body}`);
    }
  });

  api.addAsset({
    path: new URL("./notice.css", import.meta.url),
    type: "css",
    component: "notice"
  });
}
```

### Build API Methods

| Method | Purpose |
| --- | --- |
| `addComponent(name, def)` | Register a typed Markdown tag (`attributes`, optional `selfClosing`, synchronous `render(context)`). |
| `addAsset({ path, type, component, view, routes })` | Fingerprint CSS/JS and emit strictly on pages matching `component`, `view`, or `routes`. |
| `addGenerator(name, fn)` | Generate virtual pages (`{ url, layout, title, html, ... }`) or static files via `writeArtifact(path, content)`. |
| `addFilter(hook, fn)` | Transform data at `beforeBuild`, `beforeRender`, `afterParse`, `afterRenderHtml`, or `afterBuild`. |
| `addHelper(name, fn)` | Register a synchronous template helper. |
| `inject(slot, fn, options)` | Inject trusted HTML at `head_end` or `body_end`. |
| `readData(path)` | Read JSON/YAML project data and automatically include it in the incremental cache key. |

### Data-Driven Component Views (`components/views/`)

For expressive editorial layouts backed by `posts`, `pages`, or `content/data/*.json`, place `<name>.html` alongside optional `<name>.css` / `<name>.js` in `components/views/` and invoke it from Markdown:

```md
{% collection view="projects-index" from="data:projects" as="section" %}
{% /collection %}
```

Views enforce safe auto-escaping (`{{field}}`), validated dynamic URLs (`{{url:href}}`), and named Markdown slots (`{{slot:body}}`). Co-located `.css`/`.js` assets are emitted only on pages using that view.
