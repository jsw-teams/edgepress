# Theme Development Specification

EdgePress centers on one extensible default theme: **Canvas**. Instead of duplicating theme folders, sites compose visual languages through design tokens, contextual layouts, data-driven views (`components/views/`), and theme-level capabilities such as **Data-Saver (`theme.dataSaver`)**.

---

## 1. Configuring Canvas

Set `theme.design` (and optional `theme.tokens` / `theme.darkTokens`) in `site.config.js`:

```js
export default {
  theme: {
    name: "canvas",
    design: {
      preset: "swiss-editorial",
      layout: "long-read",
      surface: "flat",
      motion: "precise",
      navigation: "minimal-rail",
      density: "compact",
      radius: "sharp",
      contentWidth: "1380px",
      typography: {
        body: "sans",
        heading: '"Display", system-ui, sans-serif',
        track: "-0.02em"
      },
      colors: {
        canvas: "#F8F5EA",
        surface: "#FFFDF5",
        ink: "#0B2447",
        brand: "#104CA2",
        accent: "#B23313",
        line: "#D94A1D"
      },
      darkColors: {
        canvas: "#091C31",
        surface: "#122945",
        ink: "#F8F4DE",
        brand: "#88CBFE",
        accent: "#FF9160",
        line: "#F37038"
      }
    },
    contexts: {
      home: { layout: "editorial-grid" },
      post: { layout: "long-read" }
    },
    dataSaver: {
      enabled: true,
      mode: "auto",       // "auto" (slow-load prompt + toggle) | "manual" (toggle only)
      slowAfterMs: 3000,
      toggle: true,
      targets: ["image", "video", "audio", "music", "spatial", "document", "sponsor"]
    }
  }
};
```

EdgePress automatically validates WCAG color contrast across both light and dark token sets during `edgepress g`.

---

## 2. Theme Token & Component Coordination Contract

All 12 built-in components inherit styling directly from the active theme's CSS custom properties. Themes coordinate chrome placement using three dynamic layout tokens updated automatically by the Canvas runtime:

| CSS Variable | Maintained By | Purpose |
| --- | --- | --- |
| `--ep-header-height` | Canvas header runtime (`ui.js`) | Offsets sticky TOC, sticky code-block bars, and anchor `scroll-margin-block-start`. |
| `--ep-dock-height` | Music dock (`music.js`) | Lifts bottom-edge Consent strip, TOC viewport budget, and body bottom padding so nothing collides. |
| `--ep-reading-inset` | TOC runtime (`toc/manager.js`) | Combines header height + inline TOC bar height so sticky code-block headers stack cleanly below the TOC. |

### Styling Built-in Components from a Theme

Avoid rewriting component DOM or duplicating scripts. Override component CSS custom properties inside your site stylesheet:

```css
:root {
  --ep-outline-width: 17rem;         /* TOC rail width */
  --ep-code-preview-lines: 20;       /* Long code block preview rows */
  --ep-player-accent: var(--ep-color-brand);
  --ep-play-radius: var(--ep-design-radius, 0);
  --ep-radio-width: var(--ep-content-width);
}
```

---

## 3. Theme Data-Saver: Manual Multimedia Loading (`theme.dataSaver`)

Data-Saver (`省流模式`) is a **Theme Development capability** designed so readers can browse text and structure instantly and **manually choose which multimedia components to load**.

### How Theme Data-Saver Coordinates Multimedia Components

When `theme.dataSaver.enabled` is `true`:

1. **Theme Switch in Header Panel**: When `toggle !== false`, Canvas adds a hairline `role="switch"` toggle inside the Appearance panel so readers can enter or exit Data-Saver mode manually at any time (`sessionStorage` scoped to the current tab).
2. **Slow-Load Protection**: When `mode: "auto"` (default), if initial page load exceeds `slowAfterMs` (default `3000` ms), a cancelable `<dialog>` offers full loading (`Escape` continues full loading) or text-first mode.
3. **Per-Component Manual Selection (`html[data-ep-data-saver="low"]`)**:
   - **Images & Image Viewer** (`image`): Non-essential `<img>` / `<picture>` elements are withheld behind an architectural per-item trigger (`Load image · <alt>`). Inspecting an image in `imageViewer` loads that specific image on demand.
   - **Video & Audio Player** (`video`, `audio`): Managed `<figure class="ep-media-figure">` blocks and deferred `<video>`/`<audio>` tags display a per-item trigger showing media type, title, and build-time duration (`Load video (00:42)`).
   - **Music Player** (`music`): Always uses `preload="none"`; in low mode, cover art stays deferred and equalizer animations pause until playback starts.
   - **3D Spatial Viewer** (`spatial`): `[data-ep-object3d]` scenes and GLB/OBJ models pause automatic fetching/rendering until the reader activates the viewport.
   - **Document Viewer** (`document`): `[data-ep-doc-viewer]` withholds `<iframe>` / document fetch behind a manual load action (`Load document preview (PDF)`).
   - **Sponsor QR** (`sponsor`): QR images never load while collapsed, and in low mode wait for an explicit `Load QR image` click.
4. **Global Recovery**: A footer control (`Load full version`) restores all deferred multimedia on the current page in one click.

### Integrating Custom Theme Modules with Data-Saver

Custom theme views or interactive modules should coordinate with `window.EdgePressLoading`:

```js
const gate = window.EdgePressLoading;
if (gate) {
  gate.ready.then((mode) => {
    if (mode === "low") renderManualLoadButton();
    else startHeavyCanvas();
  });
  window.addEventListener("ep:loading-mode", (event) => {
    if (event.detail === "normal") startHeavyCanvas();
  });
}
```

Mark truly critical brand marks or above-the-fold artwork with `data-ep-essential` or `fetchpriority="high"` so Data-Saver preserves them.

---

## 4. Extending Canvas Layouts & Views

1. **Prefer `components/views/`** for custom landing sections, project showcases, and editorial streams (`from="posts"`, `from="data:projects"`). Each view pairs `<name>.html` with scoped `<name>.css` / `<name>.js` loaded strictly on routes that render it.
2. **Override Templates Only When Necessary**: To change global document structure, create `themes/<custom>/theme.json` with `"extends": "canvas"` and override only the specific template under `layouts/`.
3. **Keep Output Accessible Without JavaScript**: Preserve heading hierarchy (`h1` -> `h2` -> `h3`), keyboard focus order, `prefers-reduced-motion` + `data-ep-reduced-motion="true"`, and readable light/dark contrast.

See [Components](COMPONENTS.md), [Data Saver](DATA-SAVER.md), and [Design System](DESIGN.md) for complete references.
