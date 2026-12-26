# Theme development

Themes own page HTML and presentation. Extend the official `canvas` theme, then edit only the files that need to look or behave differently.

## Add a theme by editing files

Create a folder such as `themes/field-notes/` with a manifest:

```json
{
  "name": "field-notes",
  "version": "1.0.0",
  "extends": "canvas",
  "description": "A site-specific visual layer",
  "tokens": {
    "--ep-color-brand": "#744a28",
    "--ep-color-accent": "#b45b3e"
  },
  "darkTokens": {
    "--ep-color-brand": "#e4b58d"
  }
}
```

Set `theme: { name: "field-notes" }` in `site.config.js`. The theme inherits missing layouts, partials, blocks, assets, locales, and hooks from `canvas`. Edit tokens first; override a layout or add CSS only when the site needs a different design.

## Add a reusable content tag

Add a component schema in `theme.json` and an HTML template in `blocks/`:

```json
{
  "markdownBlocks": {
    "notice": {
      "template": "blocks/notice.html",
      "attributes": {
        "title": { "type": "string", "required": true },
        "tone": { "type": "enum", "values": ["note", "warning"], "default": "note" }
      }
    }
  }
}
```

`themes/field-notes/blocks/notice.html`:

```html
<aside class="site-notice site-notice--{{tone}}" aria-label="{{title}}">
  <h2>{{title}}</h2>
  <div>{{{slot:body}}}</div>
</aside>
```

Write it in Markdown as an EdgePress block:

```md
{% notice title="Before you begin" tone="warning" %}
This content is parsed as Markdown and placed in the template's `body` slot.
{% /notice %}
```

Attribute types are `string`, `number`, `boolean`, `array`, `object`, and `enum`. Use `values` for allowed enum strings, and keep the schema limited to the values the component actually needs. EdgePress validates component tags and attributes when `edgepress g` generates the site.

## Layouts and page slots

EdgePress Canvas uses `beforeHeader`, `afterHeader`, `sidebar`, `afterContent`, and `beforeFooter` as global hook slots. A theme hook can fill these through `provideSlots(context)`. Use page-authored `slot` blocks for page-specific content regions.

Frontmatter `layout: portfolio-home` selects `themes/field-notes/layouts/portfolio-home.html`. A page can send ordinary Markdown to named layout slots:

```md
---
title: Selected work
layout: portfolio-home
---

{% slot name="intro" %}
## A clear introduction

One concise paragraph.
{% /slot %}

{% slot name="projects" %}
{% button label="Browse all projects" href="/projects/" variant="secondary" /%}
{% /slot %}
```

The layout can place those regions with `{{{slot:intro}}}` and `{{{slot:projects}}}`. Theme templates support escaped values, partials, conditions, loops, and helpers. Use raw slots only for Markdown rendered by EdgePress or trusted theme/component output.

## Hooks and accessibility

`theme.hooks.js` may export `helpers`, `provideSlots(context)`, `transformHtml(html, context)`, `beforeBuild(context)`, `afterBuild(context)`, and a synchronous `highlight(code, language, context)` function. Theme `components/*.js` can register through the same component API described in [Components](COMPONENTS.md).

Templates and hooks are trusted build code. Keep executable JavaScript in theme assets or components, not Markdown. Preserve heading order, keyboard focus, accessible names, and readable light and dark color contrast.

## Canvas depth

Canvas gives its home stage, header, and reading surfaces visual depth in CSS. Customize perspective and stage angle using `--ep-canvas-perspective`, `--ep-canvas-stage-angle`, and `--ep-canvas-stage-depth`. Set `theme.config.depth: false` on themes that define a different composition.

Place a top-level Markdown slot named `canvas-stage` on a home page to put a figure or interactive component in the stage. On narrow screens, Canvas places the stage below the introduction.
