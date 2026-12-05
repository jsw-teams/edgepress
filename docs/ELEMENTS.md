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

Markdown remains the source of truth for ordinary prose. Notion blocks and visual layout data share the page's block sidecar and the common document AST. They appear in document order on the canvas; nested visual elements each have their own row and controls, and there is no separate element-tree panel. `<!-- edgepress:elements -->` is an optional insertion point for visual layout data among Markdown sections. When the marker is absent, existing Markdown keeps its original order and visual elements render after it. Authors can mix prose and layouts without converting every paragraph into a JSON record.

Supported built-in types include text, heading, link, button, image, Tabler icon, video, audio, container, section, list, item, divider, spacer, input, textarea, select, option, and custom element. IDs must be unique within the rendered layout. The renderer validates nesting, CSS names and values, CSS classes, accessible names, and URLs before emitting markup.

Use an `icon` element with `props.name` set to a Tabler outline icon, such as `upload`, `photo`, `copy`, or `link`. It renders as a `span` with a local Tabler font glyph; decorative icons are hidden from assistive technology, while named icons use an image role. The build emits only the font subsets and icon rules required by the page content. Unknown icon names stop the build with an error. Inline SVG output is rejected. `props.className` accepts space-separated CSS class names for framework utilities and site-authored classes; unsafe tokens are rejected.

`props.style` accepts CSS property names and values. `responsive` can override `style` by breakpoint; custom breakpoints are stored in `design.breakpoints`. State records can add styles for `hover`, `focus`, `pressed`, `disabled`, or arbitrary `data-ep-state` values.

The editor does not provide a reusable component library or component instance controls. Existing component-backed site content remains renderable during migration to ordinary page elements.

Elements may declare `bindings` to connect safe text, form, visibility, URL, or style properties to page data. The per-page `EdgePressData` API is loaded only when bindings exist. Trusted site modules may call `EdgePressData.get(path)`, `EdgePressData.set(path, value)`, or `EdgePressData.update({ path: value })`; setting data updates matching bindings and emits `ep:datachange`. Paths reject prototype-related names. Content files cannot execute JavaScript.

The renderer accepts registered trusted custom element renderers through `registerElementType`. Content JSON cannot register or execute JavaScript. Do not put executable code into Markdown or element properties.
