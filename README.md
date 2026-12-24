# EdgePress

A Markdown-first static site generator for building complete websites from files you can read and edit.

Write ordinary content in standard Markdown. Add typed EdgePress components for reusable page structure. EdgePress generates portable HTML, CSS, and JavaScript for static hosting, with no package dependencies.

## Get started

Use Node.js 18.18 or later. In a new site folder, install EdgePress:

~~~sh
npm install --save-dev edgepress
~~~

Create the site files directly:

~~~text
site.config.js
pages/
  home/
    en.md
    zh-tw.md
  projects/
    en.md
content/
  posts/
  data/
static/
themes/
plugins/
~~~

A minimal site configuration:

~~~js
export default {
  site: {
    title: "A small site",
    url: "https://example.com",
    language: "en"
  },
  theme: { name: "canvas" },
  build: { pagesDir: "pages", contentDir: "content" }
};
~~~

Write the homepage in pages/home/en.md:

~~~md
---
title: Home
url: /
homepage: true
---

# A clear introduction

Describe the site in ordinary Markdown.
~~~

Generate the static site:

~~~sh
edgepress g
~~~

The output is written to dist/. Run edgepress g --force to rebuild every page. EdgePress has one CLI command, g; create and edit site files in your editor.

## Write with Markdown

Use standard Markdown for paragraphs, headings, links, lists, images, and code. Add a component when a region needs reusable structure or styling:

~~~md
{% section layout="stack" surface="soft" %}
## A reusable region

Keep the copy in Markdown and let the theme handle its presentation.
{% /section %}
~~~

Component attributes have explicit types and allowed values, so generation catches mistakes close to the source. See [content and components](docs/CONTENT.md).

## Shape the site

EdgePress Canvas is the official theme and is ready to use. It shows how EdgePress layouts, responsive navigation, reading tools, and components fit together. You can use it as-is, customize its design tokens, or extend it with a separate theme.

Most sites need no custom JavaScript. For a small interactive component, add a short ESM module under plugins/ and edit it directly. See [theme development](docs/THEME_DEV.md) and [plugins](docs/PLUGINS.md).

## Publish

Run `edgepress g` to generate `dist/`, then publish that directory with the static host already used by the site. EdgePress uses one build command and has no provider-specific deployment adapters. It can also generate robots.txt, sitemaps, RSS feeds, multilingual routes, search indexes, table of contents, consent, and data-saving features.

## Documentation

- [Start here](docs/START_HERE.md) — project files and first build
- [Content and components](docs/CONTENT.md) — Markdown blocks and component attributes
- [Theme development](docs/THEME_DEV.md) — layouts, CSS, templates, and hooks
- [Edit the design](docs/DESIGN.md) — source map, tokens, and file ownership
- [Plugins](docs/PLUGINS.md) — small JavaScript extensions and built-in features
- [Deployment](docs/DEPLOYMENT.md) — connect generation to a static host
- [Internationalization](docs/I18N.md) — translated pages and language routes

Source code: [jsw-teams/edgepress](https://cnb.cool/jsw-teams/edgepress).
