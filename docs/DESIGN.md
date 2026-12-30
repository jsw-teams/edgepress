# Canvas design system

Canvas is EdgePress's default renderer and design system. Pages select combinations of design parameters; a preset does not create a separate theme or a separate runtime.

The [design lab](/design-lab/) in the EdgePress site contains 60 generated static pages. Each URL applies a real preset to content and layout. The first 30 curated instances demonstrate different page structures and interaction purposes. Their Markdown sources live in `content/pages/design-lab/`.

## Configure a page

Use frontmatter for a page-specific composition, or set `theme.design` in `site.config.js` for the default. Omitted dimensions inherit the selected preset.

```yaml
---
title: Field notes
design:
  preset: paper-ink
  palette: cobalt-engineering
  layout: marginalia
  typography: serif
  composition: paper
  surface: paper
  density: editorial
  navigation: chapter
  motion: measured
  colors:
    canvas: "#F8F5ED"
    ink: "#292722"
    brand: "#365A79"
    accent: "#73553B"
---
```

Supported dimensions are `preset`, `palette`, `layout`, `typography`, `composition`, `surface`, `density`, `navigation`, `motion`, and `colors`. Colors accept six-digit hexadecimal values for `canvas`, `ink`, `brand`, `accent`, `surface`, and `line`. The builder derives readable brand, accent, and focus colors and checks the resulting theme tokens before rendering.

Canvas contains 60 presets:

`swiss-editorial`, `paper-ink`, `bauhaus`, `constructivism`, `de-stijl`, `editorial-collage`, `kinetic-typography`, `digital-zine`, `letterpress`, `newspaper-grid`, `nordic`, `japanese-minimal`, `east-asian-ink`, `botanical`, `wabi-sabi`, `zen-garden`, `art-nouveau`, `art-deco`, `scroll-painting`, `naturalist`, `modern-product`, `cobalt-engineering`, `material-expressive`, `soft-glass`, `terminal`, `blueprint`, `instrument-panel`, `public-information`, `monochrome-engineering`, `technical-schematic`, `neo-brutalism`, `raw-web`, `memphis`, `y2k`, `vaporwave`, `glitch-art`, `op-art`, `generative-geometry`, `pixel-art`, `risograph`, `cinematic`, `spatial-gallery`, `isometric-world`, `cosmic`, `liquid-organic`, `architectural`, `museum-exhibition`, `dreamscape`, `infinite-atelier`, `light-shadow`, `digital-archive`, `cartographic`, `knowledge-atlas`, `scientific-notebook`, `data-journalism`, `interactive-comic`, `field-notes`, `midnight-research`, `hypertext-library`, and `temporal-atlas`.

Preset combinations include typography, composition, surface, density, navigation, and motion defaults. Override one dimension at a time when a page needs a different combination. `themes/canvas/assets/design-presets.css` contains the shared responsive rules; there are no per-site theme copies.

## Layouts

Set `layout` on a `section` or `collection` block. Layout blocks keep their Markdown order as the source of truth and collapse to a readable sequence on narrow screens.

```md
{% section id="architecture" layout="architectural-section" title="System structure" %}
Explain the complete system first.
{% /section %}
```

The 40 layouts are:

| Reading and publishing | Time and narrative | Space and exploration | Index and tools |
| --- | --- | --- | --- |
| `long-read`, `editorial-columns`, `newspaper`, `swiss-grid`, `free-composition`, `marginalia`, `full-bleed-story`, `zine-spread`, `book-pages`, `comic-panels` | `scroll-chapters`, `horizontal-sequence`, `hybrid-story`, `storyboard`, `continuous-scroll`, `timeline`, `media-chapters`, `data-story`, `experiment`, `branching-story` | `depth-layers`, `exhibition`, `infinite-canvas`, `spatial-map`, `isometric`, `architectural-section`, `assembly`, `knowledge-network`, `organic-composition`, `orbital` | `project-index`, `archive`, `encyclopedia`, `research-desk`, `engineering-console`, `public-entry`, `task-flow`, `dual-screen`, `inline-expansion`, `constraint-canvas` |

Cards are optional entry containers. Use ordered prose, tables, links, timelines, details, tabs, spatial objects, or a free composition when they match the content. The `infinite-canvas` layout can be panned with a pointer or keyboard and zoomed with buttons or Ctrl/Command + wheel; it also retains direct links to each item.

## Declarative motion

Use a fenced `experience` block with a JSON object. The builder validates a bounded selector, trigger, property list, value range, and keyframe order. No executable code runs from the block.

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [{
    "target": "#architecture h2",
    "easing": "ease-out",
    "keyframes": [
      { "at": 0, "opacity": 0.6, "scale": 0.96, "x": -12 },
      { "at": 1, "opacity": 1, "scale": 1, "x": 0 }
    ]
  }]
}
```

Supported triggers are `scroll`, `view`, `media`, `time`, `pointer`, `click`, and `hover`. A media trigger uses the media element's real playback time. Supported properties are `opacity`, `x`, `y`, `z`, `rotate`, `rotateX`, `rotateY`, `rotateZ`, `scale`, `scaleX`, `scaleY`, `blur`, and `clip`. Tracks can run in parallel and can be scrubbed, reversed, paused, or cancelled through `window.EdgePressExperience.timeline()` when a component needs direct control. A generated pause button is provided for page-authored experiences.

The motion registry names 96 reusable patterns across story, space, type, form, layout, feedback, generative, environment, and content relationships. Use a matching existing Canvas block or a validated experience track for a page. A registry label alone does not add an interaction; complex data, spatial, and media behavior needs its real source content and corresponding component.

## Motion, media, and page transitions

- Canvas respects `prefers-reduced-motion`; content remains visible if JavaScript is disabled or motion is reduced.
- Scroll-driven CSS is used for simple presentational progress. The shared experience runtime uses one frame scheduler for active time tracks and one scroll handler for all scroll experiences on a page.
- Cross-document View Transitions are enabled where supported. EdgePress remains a multi-page static site, and unsupported browsers follow normal links.
- Infinite canvas controls are event-driven. There is no idle frame loop.
- A design page only gets the advanced experience runtime when it contains an experience block or an infinite canvas. A GLB runtime is included only on pages that use a model.
- Canvas media metadata is indexed during the build. Known duration is embedded before the media body loads; unknown and live durations stay visibly unknown or live.

## Reuse a design instance

Open a page from [`/design-lab/`](../content/pages/design-lab/zh-cn.md) and copy its frontmatter and Markdown blocks into your own content file. Edit the words, URLs, palette, and layout to fit your content. Keep the design configuration in Markdown or `site.config.js`; the design lab is a read-only showcase and does not provide an editor.

Build from the site directory with `edgepress g` (or `npm run build` in the package). The output remains a directory of HTML, CSS, JavaScript, images, media, and other static files.
