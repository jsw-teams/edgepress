# EdgePress

EdgePress generates static websites from standard Markdown, frontmatter, and [Markdoc](https://markdoc.dev/) components. The official `default` theme ships with EdgePress and demonstrates its theme, layout, and component system. Generated pages have no framework runtime.

## Start with files

Read [the short guide](docs/START_HERE.md), then edit `site.config.js`, `content/pages/`, `content/posts/`, and `themes/` directly. Generate the site from its project directory:

```sh
edgepress g
```

`edgepress g --force` rebuilds every page. The only EdgePress CLI command is `g`; content, themes, components, and plugins are changed in their source files.

## Write content

Ordinary writing stays standard Markdown. Add Markdoc tags only where a reusable component helps:

```md
{% section layout="stack" surface="soft" tone="warning" role="note" %}
Keep the important detail close to the instructions.
{% /section %}

{% button label="Read the guide" href="/guide/" variant="primary" /%}
```

Component attributes are named and schema-checked. Their values can be strings, numbers, booleans, or a declared list of allowed values. See [content and components](docs/CONTENT.md).

## Extend the site

Themes provide layouts, styles, and reusable Markdoc tags. Start by reading [theme development](docs/THEME_DEV.md) and edit the files directly. For dynamic components, add a small ESM module under `plugins/`; the [plugin guide](docs/PLUGINS.md) shows the minimal JavaScript API.

Use [deployment](docs/DEPLOYMENT.md) to connect `edgepress g` to the static host's build step. The rest of the documentation is indexed in [docs/](docs/START_HERE.md).
