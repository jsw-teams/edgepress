# Markdown elements

Page and post bodies stay in Markdown. The renderer escapes raw HTML, does not evaluate JavaScript, and accepts only validated directive attributes and safe URL schemes. Theme templates and plugin code are trusted build-time code; see [THEME_DEV.md](THEME_DEV.md) and [PLUGINS.md](PLUGINS.md).

## Directives, attributes and nesting

Use `#id` for an anchor and `key=value` for semantic or visual parameters. Values accept quoted strings, numbers, booleans, and safe YAML values. Blocks may nest to eight levels and close with a plain matching fence or an optional named close (`::: /card`). `~~~` and backtick code fences are both supported; directive-looking text inside a code fence remains code.

```md
::: bento #projects cols=3 gap=lg surface=elevated
::: card variant=featured status="In progress" icon=code
@eyebrow
Independent work

@body
## Project title
What it does and who it helps.

@actions
:button[Open project](/projects/example/){variant=primary}: [Source code](https://example.test/source)
:::
::: card
## A second project
A shorter supporting entry.
:::
:::
```

An optional YAML header immediately inside a block can hold arrays and nested objects:

```md
::: card
---
status: maintained
tags:
  - open source
  - TypeScript
links:
  - label: Documentation
    href: /docs/
---
## Project details
Content remains Markdown.
:::
```

Named slots use `@name` on their own line. Common names are `@eyebrow`, `@body`, `@media`, `@meta`, `@actions`, and `@summary`. A slot applies to the current block. Explicit child items are supported with `::: tab label="Overview"` inside `tabs`, and `::: item title="Question" open=true` inside `accordion` or `faq`.

## Built-in blocks

| Block | Purpose |
| --- | --- |
| `hero`, `card`, `bento`, `band` | Lead sections, structured cards, asymmetric grids and full-width surfaces. |
| `tabs` | Keyboard-operable tabs with named `tab` children. |
| `accordion`, `details`, `faq` | Native disclosure panels. `faq` remains compatible with existing pages. |
| `gallery` | Media previews and captions. |
| `callout` | A semantic note with an optional `tone`. |
| `steps`, `timeline` | Ordered instruction and chronology. |
| `links`, `action` | Related destinations and focused next steps. |
| `mount` | A typed, data-only client mount. |

Semantic attributes such as `title`, `icon`, `status`, `tags`, `href`, `label`, `open`, `level`, `track`, `align`, `surface`, `gap`, `cols`, and `ratio` are available to block templates. `content/data/*.json`, `*.yml`, and `*.yaml` files are loaded into `site.data`; language subdirectories merge into the matching language context. `from="data:projects"` resolves a named collection and makes its rows available to the block template as `items`.

```html
<!-- themes/my-theme/blocks/project-grid.html -->
<section class="project-grid">
  {{#each items}}
  <article class="project-card">
    <h2><a href="{{href}}">{{title}}</a></h2>
    <p>{{summary}}</p>
  </article>
  {{/each}}
</section>
```

## Inline elements

```md
:icon[code]: :badge[Open source]{tone=brand}: `npm run build`
:kbd[Ctrl+S]: :num[1,240]:
:button[Read the guide](/guide/){variant=primary}: :button[Source](https://example.test/source){variant=secondary}:
```

Only names present in the bundled Tabler icon set are emitted. The build collects the used glyph subset. Links allow HTTP(S), site paths, fragments, `mailto:`, and `tel:`; unsafe protocols are made inert.

## Client mounts

Mount declarations hold typed configuration, never code. Site plugins or static site modules provide behavior:

```md
::: mount widget=upload label="Image upload" maxFileSize=15000000 maxFiles=10 endpoint="/api/upload"
:::
```

The output is an empty element with `data-ep-mount="upload"` and an escaped JSON `data-ep-props` attribute. Properties reject event-handler names, unsafe prototype keys, unsupported values, and executable URL schemes. Validate business constraints again in the trusted client module.

## Theme-owned blocks

Put `blocks/<name>.html` in a theme to register a custom block without changing EdgePress. `theme.json` can also declare simple compatibility wrappers with a safe `tag` and `className`. Templates inherit and override by matching path; they can consume semantic attributes and rendered slots. A site plugin may instead register a block renderer with `api.addBlock(name, { render })`.
