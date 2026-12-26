# Component development

Components are trusted build-time ESM modules. Put local modules in `components/*.js` and edit them directly; EdgePress loads them during generation. They can add data-driven pages, content blocks, filters, assets, helpers, or trusted page injections.

## Make a simple component

Create `components/notice.js`:

```js
export function register(api) {
  api.addComponent("notice", {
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
| `addComponent(name, definition)` | Add a typed content block with `attributes`, optional `selfClosing`, and a synchronous `render(context)` function. |
| `addFilter(hook, fn)` | Change a value at `beforeBuild`, `beforeRender`, `afterParse`, `afterRenderHtml`, or `afterBuild`. |
| `addHelper(name, fn)` | Add a synchronous HTML-template helper. The final argument contains `{ context, escapeHtml }`. |
| `inject(slot, fn, options)` | Add trusted HTML at `head_end` or `body_end`, optionally restricted to routes. |
| `addAsset({ path, type, routes })` | Fingerprint a project-local CSS or JavaScript file and optionally limit it to routes. |

Site-local `components/*.js` and `components/*.mjs` register automatically. The matching key in `components` passes settings into `register(api, options)`. For example, `components.notice` configures `components/notice.js`. Set the entry to `false` or `{ enabled: false }` to disable it. List external packages or nested modules in `components.load` using module names or `{ name, options }`. Component modules execute as trusted build code.

## Interactive assets

Use a native button, disclosure, or form in the static HTML. Register browser code with `api.addAsset({ path, type: "js", component: "notice" })`, and include `data-ep-component="notice"` on the component root. EdgePress links the asset only on pages that render that marker. The same option works for CSS. Use `new URL("./client.js", import.meta.url)` for a module-relative path, or a project-relative string. Set `bundle: true` when the browser entry imports other modules or npm dependencies. Dynamic imports are emitted as separate chunks.

Read JSON from a component configuration or data file with `await api.readData(path)`. EdgePress includes the loaded data in the rendering cache key.

## 3D scenes

Enable `components.scene3d: true` in the site's configuration. Set `shape`, `color` and `model` there to establish site defaults. Individual pages can override them in Markdown.

```md
{% scene-3d label="A blue ring with a hollow center" shape="torus" %}
A blue ring surrounds an open center. Use the controls to examine it from several angles.
{% /scene-3d %}
```

Supported shapes are `box`, `sphere`, and `torus`. Use a six-digit hex color for procedural shapes. To show a model, place a self-contained GLB file under the site's static directory and set `model="/models/example.glb"`. The browser needs WebGL 2. The caption stays available before loading and when a viewer cannot start. The model and Three.js load when the reader activates the viewer.

## Built-in generated files and privacy settings

EdgePress generates `robots.txt` by default with `User-agent: *` and `Allow: /`. It adds the absolute sitemap URL when `site.url` is configured and sitemap generation is enabled. Set `components.robots.enabled` to `false` to omit it, or configure `components.robots.userAgent`, `allow`, and `disallow` with a user-agent name and absolute URL paths.

The XML sitemap is enabled by default when `site.url` is valid. It lists canonical pages and includes `<lastmod>` only when the document has an explicit `lastmod`, `lastModified`, `dateModified`, `modified`, or `updated` date (or a publication `date`). Build time is never used as a page update date. `components.sitemap.showLink` controls whether the theme adds a footer link; it does not disable the file.

Set `components.consent.enabled` to `true` to generate the privacy settings manager, including when no optional services are configured. The first-visit banner appears only when optional services or disclosures exist; `showBanner: false` keeps the settings launcher without that banner. Each optional script service must be explicitly configured with its HTTPS URL, purpose, provider, and consent category before it can load.

Set `components.toc.enabled` to `true` to add a generated table of contents to posts that contain headings. Posts include a table of contents by default when the component is enabled; set `toc: false` in a post's front matter to opt out. The table of contents uses the rendered heading IDs and opens from a fixed viewport control.

### Canvas layout workbench

Use `{% scene-3d mode="layout" label="Layout workbench" /%}` with `components.scene3d.layout`. Define three `steps`, each with a `label` and `description`. Choose a `design` for the geometry. Optional `locales` supply translated steps. The 2.5D preview has interactive depth and uses the same steps as WebGL. When placed in the Canvas stage, the workbench shows how source content becomes reusable blocks and a finished page. The three explanations remain readable before the scene loads. Reduced motion keeps the 3D scene and removes the animated step transitions. Data saver makes WebGL opt-in.

### Interface sound and music

Set `components.sound: { enabled: true, volume: 14 }` to offer quiet, optional interface cues in the workbench or player. Set `footer: true` to place the sound switch in a site footer. A browser tab starts silent until the reader turns on interface sound.

Sites with their own audio can enable `components.music` and provide named tracks with `src`, `title` and an optional `concept`. Track paths are site-relative. The player requests audio only when the reader starts playback.
