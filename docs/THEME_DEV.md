# Theme development

The package includes one theme, `default`. Site-specific visual identity belongs in CSS variables, authored styles, page elements, and layouts. Custom themes are supported but are not bundled as additional EdgePress defaults.

## Override design variables

```js
export default {
  site: { title: "Example", url: "https://example.com", language: "en" },
  theme: {
    name: "default",
    tokens: {
      "--ep-color-brand": "#744a28",
      "--ep-color-accent": "#bd7b3e",
      "--ep-content-width": "1200px",
      "--ep-prose-width": "740px"
    }
  }
};
```

Variables live in `themes/default/assets/tokens.css`. They cover brand, surface, text, borders, focus, typography, spacing, content widths, radius, shadows, and motion timing. A page or element can define its own CSS custom properties in its visual layout.

## Create a custom theme

```sh
npm run theme -- create my-brand
```

The command creates `themes/my-brand/`, extending `default`. Override a layout or partial by adding a file at the same relative path. CSS files in the theme's `assets/` directory are collected and fingerprinted by the builder.

Set `theme.name` to `my-brand` in the site config. For a fully independent theme, create it with `--blank` and provide the layouts and assets it needs.

## Template syntax and hooks

The renderer supports escaped values (`{{page.title}}`), explicit raw HTML (`{{{page.html}}}`), partials (`{{> header}}`), slots (`{{slot:afterPost}}`), conditions, and array loops. Only trusted theme code should use raw HTML.

`theme.hooks.js` may export `provideSlots(context)` and `transformHtml(html, context)`. Use slots for site-authored content such as a legal notice or a related-links module. Keep real content and layouts in the site rather than adding fixed domain-specific sections to the default theme.
