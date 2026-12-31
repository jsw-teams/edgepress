# Canvas design customization

EdgePress has one supported theme: Canvas. Sites combine its design syntax and tokens instead of copying it into another theme.

## Configure Canvas

Keep `theme.name` set to `canvas` and override only the dimensions the site needs:

```js
theme: {
  name: "canvas",
  tokens: {
    "--ep-color-brand": "#315f46",
    "--ep-color-accent": "#a45535",
    "--ep-content-width": "72rem"
  },
  design: { preset: "swiss-editorial", layout: "newspaper" }
}
```

Pages can override the site design with frontmatter. The [Design System](DESIGN.md) describes the composable dimensions and layouts.

## Register a reusable content tag

Create a JavaScript module under `components/` and export `register(api, options)`. Use `api.addComponent` to declare the tag, its attributes, and its static HTML renderer:

```js
export function register(api) {
  api.addComponent("notice", {
    attributes: { title: { type: "string", required: true } },
    render: ({ attrs, body, escapeHtml }) =>
      `<aside><h2>${escapeHtml(attrs.title)}</h2>${body}</aside>`
  });
}
```

Use it in Markdown:

```md
{% notice title="Before you begin" %}
This body is parsed as Markdown and passed to the component renderer.
{% /notice %}
```

Attribute types include `string`, `number`, `boolean`, `array`, `object`, and `enum`. Use `values` for allowed enum strings. EdgePress validates component tags and attributes during `edgepress g`.

## Route component resources

Use `api.addAsset({ path, type, component, routes })` for local CSS and JavaScript. `component` associates an asset with a rendered tag; `routes` limits it to canonical page paths. EdgePress emits content-hashed files and deduplicates identical declarations. Browser code should initialize idempotently and clean up observers, listeners, and animation frames when elements leave the page.

## Build-time extensions

Site modules can use `api.addFilter`, `api.addGenerator`, `api.inject`, and `api.addHelper` for build-time behavior. Component renderers must return a string synchronously. Escape author-provided text with `escapeHtml`, keep generated output usable without JavaScript, and preserve heading order, keyboard focus, accessible names, and readable light and dark color contrast. See [Components](COMPONENTS.md) and the [plugin guide source](../content/pages/plugin-guide/zh-cn.md) for a runnable example.
