# Content and components

Write prose in standard Markdown. Add Markdoc blocks when a page needs a reusable region, collection, or interaction. EdgePress keeps the built-in vocabulary small so the same structures work for introductions, notices, feature sections, lists, galleries, and other page content.

## A page with a split section

```md
---
title: About
url: /about/
---

{% section layout="split" gap="large" %}
{% slot name="body" %}
# About this project

Write the main explanation in ordinary Markdown.
{% /slot %}
{% slot name="aside" %}
Add related details or a small link list here.
{% /slot %}
{% /section %}
```

`section` is the general page region. Its `layout` can be `stack`, `row`, or `split`; `surface`, `tone`, `align`, and `gap` change presentation without introducing a new component tag.

## Repeated content

Use `collection` with `entry` blocks for repeated content. The same pattern covers project lists, steps, metrics, tiles, and galleries:

```md
{% collection layout="grid" cols=3 gap="medium" %}
{% slot name="items" %}
{% entry title="First" surface="raised" %}
Describe the first entry in Markdown.
{% /entry %}
{% entry title="Second" surface="raised" %}
Describe the next entry in Markdown.
{% /entry %}
{% entry title="Third" surface="raised" %}
Describe another entry in Markdown.
{% /entry %}
{% /slot %}
{% /collection %}
```

`layout` accepts `grid`, `list`, `masonry`, `row`, `split`, or `stack`. `cols` is a whole number from 1 to 12. `gap` accepts `small`, `medium`, or `large`; `surface` accepts `plain`, `soft`, `muted`, or `raised`; `variant` accepts `featured`, `line`, or `spotlight`. `ordered` is a boolean and uses an ordered list when set to `true`.

For content maintained as data, point `from` at a JSON collection. Each record can use common fields such as `title`, `href`, `description`, `eyebrow`, `icon`, `status`, `statusTone`, `tags`, `variant`, and `actions`:

```md
{% collection from="data:projects" layout="grid" cols=3 /%}
```

An action is an object with `label`, `href`, and optional `variant` (`primary` or `secondary`). `from` accepts `data:path`, `pages`, `posts`, `all`, or one of those document sources followed by a directory filter. `order` accepts `asc` or `desc`; `limit` is a whole number from 0 to 500. This keeps data-driven lists in the same `collection` vocabulary as hand-authored entries.

## Grouping homepage articles

The homepage normally shows the six newest posts together. Set `homeFeed` to `{ groupBy: "category", perGroup: 3 }` in `site.config.js` to group them by project category. EdgePress uses matching slug or id values from `content/data/projects.json` (or its language-specific file) as group headings and category labels. Use `homeFeed.labels` for categories that are not projects; each label can be a string or a map keyed by language tag. These labels also localize category badges when the homepage uses its chronological post list instead of grouped sections. Set `homeFeed.heading` to a string or localized map to name the homepage feed, for example “Project updates by project”. Grouped entries show publication dates in their category timelines, newest first.

## Built-in tags

- Structure: `section`, `collection`, `entry`, and `slot`.
- Interactions: `tabs` with nested `panel` blocks, `accordion` with nested `entry` blocks, and `details` for one disclosure.
- Embedded browser widgets: `mount`, with a widget name and its declared properties.
- Inline elements: `button`, `badge`, `icon`, `kbd`, and `num`.

```md
{% section layout="stack" surface="soft" tone="warning" role="note" %}
Check the destination before continuing.
{% /section %}

{% button label="Read the guide" href="/guide/" variant="primary" /%}
{% badge label="Maintained" tone="success" /%}
{% icon name="book" /%}
```

## Slots

At the page level, a slot is passed to the selected layout. Inside a block, it groups Markdown into a named region:

```md
{% slot name="intro" %}
# A focused page introduction

One short paragraph.
{% /slot %}

{% section layout="split" %}
{% slot name="body" %}
## What changed

Describe the result in Markdown.
{% /slot %}
{% slot name="aside" %}
Related context goes here.
{% /slot %}
{% /section %}
```

Themes can render page-level slots with `{{{slot:intro}}}`. A component template can render its own regions with placeholders such as `{{{slot:body}}}`.

## Types and allowed values

Markdoc checks tag names, attribute types, and declared enum values during generation. Attribute names and values are case-sensitive. Strings use quotes, numbers and booleans keep their natural types, and URL attributes accept safe HTTP(S) or site-relative destinations.

Theme components declare their attributes in `theme.json`:

```json
{
  "markdownBlocks": {
    "notice": {
      "template": "blocks/notice.html",
      "attributes": {
        "title": { "type": "string", "required": true },
        "tone": { "type": "enum", "values": ["note", "warning"], "default": "note" },
        "compact": { "type": "boolean", "default": false }
      }
    }
  }
}
```

Types supported in component schemas are `string`, `number`, `boolean`, `array`, `object`, and `enum`. An enum lists its allowed strings in `values`. Declare only the parameters the component needs.

See [theme development](THEME_DEV.md) for HTML templates and [plugins](PLUGINS.md) for a small JavaScript component renderer.
