# Content and components

Write prose in standard Markdown. Add EdgePress blocks when a page needs a reusable region, collection, or interaction. The built-in vocabulary stays small so the same structures work for introductions, notices, feature sections, lists, galleries, and other page content.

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

`section` is the general page region. Its `layout` can use the standard `stack`, `row`, `split`, `grid`, `masonry`, `list`, `masthead`, `workbench`, `lead-rail`, and `directory` arrangements, or one of Canvas's 40 design-independent spatial and editorial layouts. See the [Canvas design guide](DESIGN.md) for the full layout index. `surface`, `tone`, `align`, and `gap` change presentation without introducing a new component tag.

## Page arrangements with no page-specific CSS

Use these four optional arrangements when the default block flow is not enough. They include responsive spacing and use the active theme's colors, type, and focus styles. They add no author script and still read in normal order without JavaScript.

- **Masthead**: `section layout="masthead"` with an ordinary Markdown heading, an optional `media` slot for a picture, and an `actions` slot for a small number of links. Leave out empty or decorative labels. Set `mediaPriority=true` to prioritize the first local image in this slot. External images still follow the data-saver policy.
- **Lead and rail**: `collection layout="lead-rail"` leads with the first entry; additional entries run alongside it on wider screens and read in source order on mobile. It accepts ordinary entries or `from="posts"`. For a custom homepage list, set `homeFeed: { enabled: false }` to remove the default recent-post section without affecting the archive or RSS.
- **Directory**: `collection layout="directory" as="nav" label="…"` presents a descriptive link list or entries, separated by rules. Label each navigation landmark for its actual purpose.
- **Workbench**: `section layout="workbench"` places the `body` beside an optional `aside`. On narrow screens it follows Markdown order. If a privacy notice must precede an upload, write the aside first; do not rely on CSS to change keyboard or reading order.

```md
{% section layout="masthead" %}
# Project documentation

{% slot name="media" %}
![Project mascot](/mascot.png)
{% /slot %}

{% slot name="actions" %}
{% button label="Read the guides" href="/guides/" /%}
{% /slot %}
{% /section %}

{% collection layout="lead-rail" title="Latest writing" from="posts" order="desc" limit=5 /%}

{% collection layout="directory" as="nav" label="Documentation" %}
- [Installation](/install/)
- [Configuration](/config/)
{% /collection %}
```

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

## Structured video and 3D model syntax

EdgePress supports concise minimum tags for quick embedding alongside explicit structured extensions for chapters, captions, camera presets, hotspots, and video-to-3D synchronization.

### Video (`{% video %}` and `{% project-film %}`)

Minimal form (real duration is read at build time; media loads on demand):

```md
{% video src="/videos/airflow.mp4" subtitle="/videos/airflow.zh-sg.vtt" vtt="/videos/airflow.en.vtt" /%}
```

Full structured form with poster, multi-track captions, native-style toolbar arrangement, chapters, and 3D sync `id`:

```md
{% project-film
  id="airflow"
  src="/videos/airflow.mp4"
  poster="/videos/airflow.webp"
  caption="en"
  captions=["en","zh-sg","zh-tw"]
  title="Watch the assembly"
  description="Silent animation with WebVTT captions, speed, Picture-in-Picture, and fullscreen."
  skin="cinema"
  controls=["play clock captions speed pip fullscreen","seek","chapters"]
  step=1
  chapters=[{"time":0,"title":"Assembly"},{"time":4,"title":"Rotor"},{"time":8,"title":"Top view"}]
/%}
```

### 3D models (`{% object3d %}`)

Minimal form (renders interactive local GLB/OBJ with drag orbit and scroll zoom):

```md
{% object3d src="/models/desk-fan.glb" /%}
```

Full structured form with animation control, exploded assembly, camera presets (`views`), part annotations (`hotspots`), and chapter sync (`link`):

```md
{% object3d
  id="desk-fan"
  src="/models/desk-fan.glb"
  poster="/models/desk-fan.webp"
  clip="Breeze"
  autoRotate=false
  autoPlay=true
  rotateSpeed=0.6
  explode=true
  height=440
  hud=true
  link="airflow"
  views=[
    {"label":"Assembled","rx":-0.2,"ry":0.64,"zoom":1.4,"explode":0},
    {"label":"Inside the fan","rx":-0.19,"ry":1.22,"zoom":1.07,"explode":1},
    {"label":"From above","rx":1.12,"ry":0.18,"zoom":1.16,"explode":0.18}
  ]
  hotspots=[
    {"part":"Front guard","label":"Front guard","detail":"Brass spokes meet at the hub."},
    {"part":"Rotor","label":"Rotor","detail":"Four pitched blades turn on one axle."}
  ]
  label="Mint enamel desk fan"
/%}
```

When a video's `id` matches a 3D model's `link`, clicking a chapter or scrubbing across chapter timestamps automatically interpolates the model to the corresponding entry in `views`.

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

EdgePress checks component names, attribute types, and declared enum values during generation. Attribute names and values are case-sensitive. Strings use quotes, numbers and booleans keep their natural types, and URL attributes accept safe HTTP(S) or site-relative destinations.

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

See [theme development](THEME_DEV.md) for HTML templates and [components](COMPONENTS.md) for a small JavaScript component renderer.
