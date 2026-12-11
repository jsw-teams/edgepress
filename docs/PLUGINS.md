# Built-in plugins and privacy limits

EdgePress registers built-in site capabilities through `src/plugins/index.js`. A plugin can add its own fingerprinted runtime assets and page configuration after the theme renders. Plugin controls are generated at runtime; they are not Markdown nodes, reusable elements, or part of the page AST. Search indexes, RSS, and the sitemap are static files. No page-rendering Worker or ESA Pages Function is created by these plugins; only the static site needs to be deployed. Dynamic business APIs can be hosted separately.

Studio exposes site plugins in its toolbar. It stores the plugin preferences in `site.plugins.json`, separate from articles and their visual element sidecars. These values overlay the matching `site.config.js` settings; configure trusted vendor services in the site config, not in an article.

## Search

Search is enabled by default and keeps the existing `site.search.enabled` setting for compatibility. New sites can configure it with:

```js
plugins: {
  search: {
    enabled: true,
    maxResults: 8
  }
}
```

The builder creates search indexes only when Search is enabled. Its script and stylesheet are fingerprinted, emitted only when enabled, and injected after the theme has rendered. The default theme gets a search button from the plugin runtime. A custom theme can place a button with `data-ep-search-open`; the plugin still creates its dialog and results UI outside the content AST. The dialog supports Ctrl/Cmd+K, Escape, focus return and containment, arrow-key result selection, loading, retryable errors, empty indexes, and no-result states.

## RSS and Sitemap

RSS and Sitemap are independent, site-level plugins. Both are enabled by default to preserve existing site output. Studio stores their switches in `site.plugins.json`, outside article metadata and page elements. They can also be configured in `site.config.js`:

```js
plugins: {
  rss: { enabled: true, showLink: false },
  sitemap: { enabled: true, showLink: false }
}
```

RSS generates `rss.xml` and language-specific feeds; Sitemap generates `sitemap.xml`. Set `enabled: false` to omit a plugin's files. Set `showLink: false` to keep its files available while hiding its default footer link; RSS remains discoverable through its alternate link in each page head. Both settings default to `true` for backward compatibility and can be edited separately in Studio. The plugins require a valid public `site.url` origin before emitting absolute URLs. With no public URL, the build omits the feeds and sitemap and the theme hides both links. These outputs are static files and do not create server routes or page elements.

## Privacy choices

The existing `privacy.consent` setting remains supported. New configurations can register the optional plugin through `plugins.consent`:

```js
plugins: {
  consent: {
    enabled: true,
    version: 1,
    expiryDays: 180,
    services: [
      {
        id: "site-metrics",
        title: "Site metrics",
        provider: "Example Metrics",
        category: "analytics",
        purpose: "Measure visits to improve the site.",
        src: "https://metrics.example.net/client.js"
      }
    ],
    disclosures: [
      {
        id: "video-embed",
        title: "Video player",
        provider: "Example Video",
        category: "preferences",
        purpose: "Play an embedded video after you allow this service."
      }
    ]
  }
}
```

The `services` array registers scripts that may be loaded after consent. Each entry needs a stable `id`, a category, and a secure `https` `src`; `provider` and `purpose` describe the vendor and use. The `disclosures` array is metadata only and never loads code. Use it for services that need to be identified before visitors choose, including embeds that are activated by another site module.

The panel separates required first-party privacy-choice storage from the optional purposes Preferences, Analytics, Targeted advertising, and Sale or sharing of personal information. It names configured services and their providers and purposes. If no analytics entry exists, it explicitly says no analytics provider is configured and no analytics or tracking script runs. Optional categories start off. The banner gives Accept all and Reject all actions equal visual weight; the settings panel lets visitors choose by purpose. The persistent Privacy settings control reopens the panel so choices can be withdrawn or changed. Changing the `version` invalidates a prior local choice and prompts again when the banner is enabled.

The browser stores one local preference record per site and policy version. It includes the optional category choices, an explicit `saved` or `unanswered` decision, timestamps, expiry, schema version, and whether the browser exposed GPC. This is a per-browser preference snapshot, not a server-side consent receipt or an immutable audit log. If browser storage is unavailable, optional services remain off after the page reloads.

When `navigator.globalPrivacyControl` is true, the plugin blocks its configured Sale or sharing and Targeted advertising scripts before they load. It keeps the visitor's explicit purpose choices in the local record, while `getConsent()` and consent-change events expose the effective choices with GPC-blocked purposes set to false. The disabled controls show the saved preference and explain that the signal currently overrides it. Existing `marketing` services are treated as Targeted advertising. A static site cannot see request headers or enforce choices across server-side, account, or separately embedded code. Site owners must ensure optional services are configured through the plugin and implement any required server-side signal handling, privacy notices, and other consumer rights.

With JavaScript disabled, the page remains readable, optional plugin services do not load, and a localized notice explains that optional services remain off. The choices interface itself requires JavaScript. Plugin overlays disable their transitions when `prefers-reduced-motion: reduce` is set.

## Scope and official references

These controls are implementation features, not legal certification or a guarantee of compliance. Applicability depends on the site's data, purposes, audience, vendors, and jurisdiction. Owners still need appropriate privacy notices, purposes and legal bases, vendor and retention practices, request handling, and any rules outside this plugin. Removing a script element cannot undo processing it already performed.

This summary was checked on 2026-11-29 against official sources:

- The EU GDPR Article 7 requires demonstrable consent and says withdrawal must be as easy as giving consent: [EUR-Lex, Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/).
- California's Attorney General identifies a user-enabled Global Privacy Control as an acceptable method to opt out of sale or sharing: [California DOJ, Global Privacy Control](https://oag.ca.gov/privacy/ccpa/gpc).
- Japan's Personal Information Protection Commission describes the restrictions on third-party provision and the treatment of cookie identifiers as personal-related information; the specific result depends on the facts: [PPC, General Guidelines](https://www.ppc.go.jp/personalinfo/legal/guidelines_tsusoku/) and [PPC, APPI Q&A](https://www.ppc.go.jp/personalinfo/faq/APPI_QA/).

The plugin provides a general-purpose preference interface and a browser-side GPC response. It does not decide whether a particular site must obtain opt-in consent, whether data is sold or shared, or whether a given processing purpose is lawful under these regimes.

## Table of contents

TOC is an optional site plugin configured outside page elements:

```js
plugins: {
  toc: { enabled: true }
}
```

Authors can enable it per article with `toc: true` in Markdown frontmatter or the article's Page settings in Studio. The builder emits the small runtime and stylesheet only if at least one published article both opts in and contains supported headings. The runtime creates a navigable outline from article `h2` and `h3` headings, follows the reading viewport with `IntersectionObserver`, and allows keyboard link activation. The control is inserted outside Markdown and the content element tree. Pages and articles that do not opt in do not load TOC assets.

## Data saver

Data saver is an optional site plugin configured under `plugins.dataSaver` (the older `privacy.dataSaver` path is still accepted):

```js
plugins: {
  dataSaver: {
    enabled: true,
    mode: "auto" // auto, low, or normal
  }
}
```

When enabled, the static build stores image, source, video, audio, and iframe URLs in inert `data-ep-media-*` attributes and removes them from request-triggering attributes. A no-JavaScript page keeps readable text and shows safe, direct links to those media files. Auto mode checks the browser's `saveData` preference and `slow-2g`/`2g` connection hint when available. Explicit choices are remembered per site in local storage.

Full mode has no persistent data-saver control. If the document's `load` event is still pending after about 4.5 seconds, a temporary text-first option lets the reader reload in low mode. Low mode uses an intentional placeholder for every deferred image, provides an individual load and retry control, and adds a footer link back to the full version. Its CSS removes decorative backgrounds, shadows, filters, transitions, and animations. The runtime and stylesheet are emitted only when the site plugin is enabled. Normal mode restores URLs that the build deferred; it cannot stop a trusted client module from creating its own requests. Custom CSS backgrounds and resources already fetched before a low-data preference is applied are outside the plugin's control. Test request counts on each site's actual theme and media before relying on a given reduction.
