# Start here

EdgePress projects are ordinary folders. Create the files you need in your editor, read the relevant guide, and change the source directly. There is no project or component scaffolding command.

## Minimal project

Create this structure beside the installed `edgepress` package:

```text
site.config.js
pages/
  home/
    en.md
content/
  posts/
  data/
```

`site.config.js` selects the official EdgePress Canvas theme and the output folder:

```js
export default {
  site: {
    title: "A small site",
    url: "https://example.com",
    language: "en"
  },
  theme: { name: "canvas" },
  build: {
    contentDir: "content",
    pagesDir: "pages",
    staticDir: "static",
    outputDir: "dist"
  }
};
```

Write `pages/home/en.md`:

```md
---
title: Home
url: /
homepage: true
---

# A clear introduction

Write the page in standard Markdown. Add an EdgePress component only when it improves the page:

{% section layout="stack" surface="soft" tone="note" role="note" %}
This note uses the official EdgePress theme.
{% /section %}
```

Run the generator from this project folder:

```sh
edgepress g
```

It writes the static site to `dist/`. `edgepress g --force` regenerates every page. Preview and deployment are handled by your editor, static host, or project scripts; EdgePress itself exposes only the generator command.

## Where to make changes

- Page text: `pages/<slug>/<language>.md`.
- Article text and structured project data: `content/posts/` and `content/data/`.
- Site settings: `site.config.js`.
- Site owned files: `static/`.
- Theme changes: `themes/<theme-name>/`.
- Reusable EdgePress components: a theme block template or `plugins/*.js`.

Read [Edit the design](DESIGN.md) to find the source file for each kind of change, [Content and components](CONTENT.md) for component syntax, [Theme development](THEME_DEV.md) for layouts and styles, [Plugins](PLUGINS.md) for short JavaScript extensions, and [Deployment](DEPLOYMENT.md) for the single build-and-publish instruction.
