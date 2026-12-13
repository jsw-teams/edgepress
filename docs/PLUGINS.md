# Site plugin SDK

Site plugins are trusted build-time ESM modules. They extend static generation without adding a runtime framework or dependency to EdgePress. Put local modules in `plugins/*.js`, or list package and local module names in `site.config.js`:

```js
export default {
  plugins: ["./plugins/catalog.js", { name: "./plugins/seo.js", options: { limit: 40 } }]
};
```

Every module exports `register(api, options)`:

```js
export function register(api, options) {
  api.addGenerator("catalog", async ({ site, pages, writeArtifact }) => {
    const projects = site.data.projects || [];
    await writeArtifact("projects.json", JSON.stringify(projects));
    return projects.map((project) => ({
      url: `/projects/${project.slug}/`,
      layout: "page",
      title: project.name,
      description: project.summary,
      html: "<p>Read the project data in the catalog.</p>"
    }));
  });
}
```

The API exposes these registration methods:

| Method | Contract |
| --- | --- |
| `addGenerator(name, fn)` | Return an array of virtual pages (`url`, `layout`, and page fields). The context includes `site.data`, `data`, `dataByLanguage`, `posts`, `pages`, and `writeArtifact(path, content)`. Artifact paths must stay inside `dist/`. |
| `addBlock(name, { render })` | Register a Markdown block renderer. It receives parsed attributes, rendered named slots, child panels and `escapeHtml`. Return trusted HTML from plugin code. |
| `addInline(name, { pattern, render })` | Register a regular-expression inline rule. Escape content before returning markup. |
| `addFilter(hook, fn)` | Transform a value at `beforeBuild`, `beforeRender`, `afterParse`, `afterRenderHtml`, or `afterBuild`. Compatibility aliases include `before_post_render`, `after_post_render`, and `after_render:html`. |
| `addHelper(name, fn)` | Add a synchronous template helper. Helpers receive resolved arguments and a final `{ context, escapeHtml }` object. |
| `inject(slot, fn, options)` | Add a trusted fragment at `head_end` or `body_end`. Optional `routes` or `when({ page, route, site })` restricts injection. |
| `addAsset({ path, type, routes })` | Fingerprint a project-local CSS or JavaScript file. Optional route lists scope the emitted tag. |

Local `plugins/*.js` modules are loaded automatically after configured modules. Relative paths resolve from the site root; package names resolve from that site's package context. Theme modules register through the same API. Plugin code is trusted application code, not a sandbox. Markdown remains unable to emit raw HTML or executable JavaScript.

The six built-in capabilities remain configured under `plugins`: `search`, `rss`, `sitemap`, `consent`, `toc`, and `dataSaver`. These provide EdgePress's static indexes, feeds, metadata and optional first-party browser behavior; they do not add a server-side runtime.
