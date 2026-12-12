# Markdown page elements

EdgePress keeps page structure in `.md` files. Directives only add semantic wrappers around ordinary Markdown; content cannot emit raw HTML or run JavaScript. Closing fences must match their opening fence, and layouts may nest up to three levels.

## Attributes and nesting

Use `#id` for a stable anchor and `key=value` for layout or semantic parameters. Values are escaped and emitted as `data-ep-*` attributes; a small set of common values also selects built-in CSS classes.

```md
:::: bento #projects cols=3 gap=lg surface=elevated
::: card variant=featured
@eyebrow
:badge[Available]{tone=success}:

@title
## Product name

@body
A short description that explains the product.

@actions
:button[Open project](/projects/example/): [Source code](https://example.test/source)
:::

::: card
## Another project

Description and links stay in Markdown.
:::
::::
```

Supported semantic parameters include `variant`, `align`, `surface`, `gap`, `cols`, `ratio`, `tone`, `icon`, `status`, `tags`, `href`, `level`, and `track`. A block may also start with a small YAML header for list-valued properties:

```md
::: card
---
status: maintained
tags:
  - open source
  - TypeScript
---
## A maintained project
:::
```

Named slots include `@eyebrow`, `@title`, `@body`, `@media`, `@meta`, `@actions`, `@summary`, and any other short lowercase slot name. A slot applies to the current block only; nested blocks keep their own slots.

## Built-in blocks

| Directive | Use |
| --- | --- |
| `hero`, `split`, `feature` | Lead sections and image/text layouts. Existing `---` column separators remain supported. |
| `bento`, `card`, `band` | Asymmetric grids, featured cards, and full-width surface changes. |
| `tabs` | Named Markdown slots become keyboard-operable tabs and panels. |
| `accordion` | Each `###` heading becomes a native disclosure item. |
| `details` | One disclosure; use `@summary` and `@body` slots. |
| `gallery` | Responsive image or media groups with captions and links. |
| `callout` | A note with an optional `tone=warning`, `success`, or `danger`. |
| `steps`, `timeline` | Ordered lists with a visual sequence. |
| `links`, `action` | Related destinations and focused next steps. |
| `mount` | A typed client widget with a JSON-safe, read-only configuration. |

Older shorthand such as `::: hero spotlight`, `::: cards featured`, and `::: faq flat` remains readable. New course self-checks should use `accordion`; `faq` is retained for existing pages.

## Inline elements

```md
:icon[code]: :badge[Open source]{tone=brand}: `npm run build`
:kbd[Ctrl+S]: :num[1,240]:
:button[Read the guide](/guide/){variant=primary}: :button[Source](https://example.test/source){variant=secondary}:
```

Icons are checked against the bundled Tabler outline catalog. The static build emits only glyph subsets used by the rendered pages. Links accept HTTP(S), site paths, fragments, `mailto:`, and `tel:`; unsafe schemes become inert links.

## Client mounts

Mounts carry data only. They never load or evaluate code named by Markdown. A site registers the trusted client module in its site configuration and uses the mount's type to find the correct element.

```md
::: mount widget=upload label="Image upload" maxFileSize=15000000 maxFiles=10 endpoint="https://api.example.test/upload"
:::
```

This compiles to `data-ep-mount="upload"` and an escaped JSON `data-ep-props` value. Property names, scalar/list values, labels, and URL schemes are validated during rendering. The client module should validate business inputs again before using them.

## Theme blocks

Themes can add a safe declarative block in `theme.json`; this does not require a kernel allowlist change or an executable content renderer:

```json
{
  "markdownBlocks": {
    "pullquote": { "tag": "blockquote", "className": "journal-pullquote" }
  }
}
```

The registered name becomes available as `::: pullquote`. Only a validated HTML tag and CSS class name are accepted. Presentation and any client behavior remain in theme CSS and trusted, route-scoped site modules.
