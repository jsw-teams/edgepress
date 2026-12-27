# Edit a site directly

EdgePress projects are edited as files. Start with [the manual project guide](START_HERE.md), create the site configuration and content folders in your editor, and keep each page in standard Markdown.

## Write a page

Create `content/pages/about/en.md` and set `build.pagesDir` to `content/pages` in `site.config.js`:

```md
---
title: About
url: /about/
---

# About this project

Write the explanation in ordinary Markdown. Use a component when it gives a useful visual or semantic grouping:

{% section layout="stack" surface="soft" tone="note" role="note" %}
Keep notes short and close to the paragraph they explain.
{% /section %}
```

See [Content and components](CONTENT.md) for the built-in tags, slots, and attribute types.

## Edit a theme

Create a folder under `themes/`, add a `theme.json`, and set `theme.name` in `site.config.js`. Extend the official `canvas` theme so its layouts, accessible controls, and responsive styles remain available. Change tokens in `theme.json`; add only the layouts, styles, or component templates your site needs.

The [theme guide](THEME_DEV.md) explains inheritance and component templates. For a small dynamic component, edit a JavaScript module under `components/`; the [component guide](COMPONENTS.md) shows its registration API.

## Generate the output

From the site directory, run:

```sh
edgepress g
```

The generated files go to `dist/`. Use the static host's preview or deployment workflow to view and publish them. EdgePress CLI has one command: `g`.
