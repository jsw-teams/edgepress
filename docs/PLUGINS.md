# Site plugins

Plugins are trusted build-time ESM modules. Put local modules in `plugins/*.js` and edit them directly; EdgePress loads them during generation. They can add data-driven pages, content blocks, filters, assets, helpers, or trusted page injections.

## Make a simple component

Create `plugins/notice.js`:

```js
export function register(api) {
  api.addBlock("notice", {
    attributes: {
      title: { type: "string", required: true },
      tone: { type: "enum", values: ["note", "warning"], default: "note" }
    },
    render({ attrs, body, escapeHtml, html }) {
      const title = `<strong>${escapeHtml(attrs.title)}</strong>`;
      return html("aside", {
        class: `site-notice site-notice--${attrs.tone}`,
        role: attrs.tone === "warning" ? "alert" : "note"
      }, `${title}${body}`);
    }
  });
}
```

Use it from Markdown:

```md
{% notice title="Check this first" tone="warning" %}
The body remains ordinary Markdown.
{% /notice %}
```

The render function receives typed `attrs`, already rendered Markdown `body` and named `slots`, an `escapeHtml` helper for text, and `html(tag, attrs, children)` for a small HTML wrapper. Component code is trusted project code. Do not place unescaped user or content text into an HTML attribute.

Set `selfClosing: true` for a tag that has no Markdown body. Its Markdown form ends with `/%`. The same attribute types as theme components are available: `string`, `number`, `boolean`, `array`, `object`, and `enum` with explicit `values`.

## Other registration methods

| Method | Use |
| --- | --- |
| `addGenerator(name, fn)` | Return virtual pages with `url`, `layout`, and page fields. The context includes site data, pages, posts, and `writeArtifact(path, content)`. |
| `addBlock(name, definition)` | Add a typed content block with `attributes`, optional `selfClosing`, and a synchronous `render(context)` function. |
| `addFilter(hook, fn)` | Change a value at `beforeBuild`, `beforeRender`, `afterParse`, `afterRenderHtml`, or `afterBuild`. |
| `addHelper(name, fn)` | Add a synchronous HTML-template helper. The final argument contains `{ context, escapeHtml }`. |
| `inject(slot, fn, options)` | Add trusted HTML at `head_end` or `body_end`, optionally restricted to routes. |
| `addAsset({ path, type, routes })` | Fingerprint a project-local CSS or JavaScript file and optionally limit it to routes. |

Configured plugin modules use `plugins: ["./plugins/catalog.js"]` in `site.config.js`. Local `plugins/*.js` files load automatically. Relative paths resolve from the site root; package names resolve from that site's package context. Plugins are not sandboxed.

## Built-in generated files and privacy settings

EdgePress generates `robots.txt` by default with `User-agent: *` and `Allow: /`. It adds the absolute sitemap URL when `site.url` is configured and sitemap generation is enabled. Set `plugins.robots.enabled` to `false` to omit it, or configure `plugins.robots.userAgent`, `allow`, and `disallow` with a user-agent name and absolute URL paths.

The XML sitemap is enabled by default when `site.url` is valid. It lists canonical pages and includes `<lastmod>` only when the document has an explicit `lastmod`, `lastModified`, `dateModified`, `modified`, or `updated` date (or a publication `date`). Build time is never used as a page update date. `plugins.sitemap.showLink` controls whether the theme adds a footer link; it does not disable the file.

Set `plugins.consent.enabled` or `privacy.consent.enabled` to `true` to generate the privacy settings manager, including when no optional services are configured. The first-visit banner appears only when optional services or disclosures exist; `showBanner: false` keeps the settings launcher without that banner. Each optional script service must be explicitly configured with its HTTPS URL, purpose, provider, and consent category before it can load.

Set `plugins.toc.enabled` to `true` to add a generated table of contents to posts that contain headings. Posts include a table of contents by default when the plugin is enabled; set `toc: false` in a post's front matter to opt out. The table of contents uses the rendered heading IDs and appears in the theme's `sidebar` slot.
