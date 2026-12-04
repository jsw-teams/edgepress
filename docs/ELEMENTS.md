# Element layouts

Ordinary prose stays in Markdown. The visual editor stores composable elements in a JSON sidecar:

```yaml
---
title: Example
blocks: example.blocks.json
---
```

```json
{
  "version": 1,
  "design": { "breakpoints": { "mobile": 640, "tablet": 960 } },
  "elements": [
    {
      "id": "intro",
      "type": "container",
      "props": { "style": { "display": "flex", "gap": "1rem" } },
      "responsive": { "mobile": { "style": { "flex-direction": "column" } } },
      "children": [
        { "id": "title", "type": "heading", "props": { "level": 2, "text": "A title" }, "children": [] }
      ]
    }
  ]
}
```

The Markdown file remains the source of truth for prose. `<!-- edgepress:elements -->` is an optional insertion point that places the sidecar element tree between Markdown sections. The editor adds the marker when a document gains visual elements; existing Markdown without a marker keeps rendering in its original order, with the element tree appended. This lets an author mix Markdown and visual sections without converting every paragraph into a JSON record.

Supported built-in types include text, heading, link, button, image, Tabler icon, video, audio, container, section, list, item, divider, spacer, input, textarea, select, option, custom element, and component instance. IDs must be unique within the rendered tree. The renderer validates nesting, component references, CSS names and values, CSS classes, and URLs before emitting markup.

Use an `icon` element with `props.name` set to a Tabler outline icon, such as `upload`, `photo`, `copy`, or `link`. It renders as a `span` with a local Tabler font glyph; decorative icons are hidden from assistive technology, while named icons use an image role. The build emits only the font subsets and icon rules required by the page content. Unknown icon names stop the build with an error. Inline SVG output is rejected. `props.className` accepts space-separated CSS class names for framework utilities and site-authored classes; unsafe tokens are rejected.

`props.style` accepts CSS property names and values. `responsive` can override `style` by breakpoint; custom breakpoints are stored in `design.breakpoints`. State records can add styles for `hover`, `focus`, `pressed`, `disabled`, or arbitrary `data-ep-state` values.

Reusable component definitions live in `content/components/*.json` with a `title`, optional `parameters`, and an `elements` array. A component instance references the file name without `.json` in `props.component`. Instance IDs scope the cloned child IDs so instances do not collide.

Elements may declare `bindings` to connect safe text, form, visibility, URL, or style properties to page data. The per-page `EdgePressData` API is loaded only when bindings exist. Trusted site modules may call `EdgePressData.get(path)`, `EdgePressData.set(path, value)`, or `EdgePressData.update({ path: value })`; setting data updates matching bindings and emits `ep:datachange`. Paths reject prototype-related names. Content files cannot execute JavaScript.

The renderer accepts registered trusted custom element renderers through `registerElementType`. Content JSON cannot register or execute JavaScript. Do not put executable code into Markdown or element properties.
