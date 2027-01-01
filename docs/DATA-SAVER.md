# Theme Data Saver (省流模式)

Data-Saver is built into EdgePress as a **Theme Development capability** that lets readers manually choose which multimedia components to load.

## Enable in `site.config.js`

```js
export default {
  theme: {
    name: "canvas",
    dataSaver: {
      enabled: true,
      mode: "auto",       // "auto" | "manual"
      slowAfterMs: 3000,
      toggle: true,
      targets: ["image", "video", "audio", "music", "spatial", "document", "sponsor"]
    }
  }
};
```

> Legacy `components.dataSaver` remains supported as an alias when `theme.dataSaver` is not set.

## How Manual Multimedia Loading Works

- **Essential HTML & typography load first**. Brand logos and priority artwork marked `data-ep-essential` or `fetchpriority="high"` remain visible.
- **Manual Theme Switch**: When `toggle !== false`, Canvas displays a **Data saver / 省流模式** `role="switch"` control inside the Appearance panel so any visitor can enter or exit Data-Saver mode at will (persisted for the current tab via `sessionStorage`).
- **Slow-Load Prompt (`mode: "auto"`)**: If initial page load exceeds `slowAfterMs`, a cancelable `<dialog>` offers either full loading (`Escape` continues full load) or text-first mode. Set `mode: "manual"` to omit the timer prompt while keeping the manual theme switch.
- **Selective Per-Component Loading**: In `low` mode (`html[data-ep-data-saver="low"]`), every configured multimedia target waits behind its own lightweight trigger:
  - **Images & Image Viewer**: Click `Load image` (or inspect via lightbox) to load just that image.
  - **Video & Audio Players**: Managed players show media type, title, and precomputed duration; click to reveal and play only that clip.
  - **Music Player**: Keeps audio `preload="none"`, defers cover art, and pauses animations until played.
  - **3D Models (`object3d`)**: Withholds GLB/OBJ fetches and WebGL startup until the reader activates the scene.
  - **Document Viewer (`docviewer`)**: Withholds PDF iframe or text fetch until the reader clicks `Load document preview`.
  - **Sponsor Card (`sponsor`)**: Withholds QR code image fetches until opened and manually confirmed.
- **Restore All**: Clicking `Load full version` in the footer (or toggling the switch off) restores all deferred multimedia on the page.

## Theme Runtime API (`window.EdgePressLoading`)

```js
window.EdgePressLoading.ready.then((mode) => { /* "normal" | "low" */ });
window.EdgePressLoading.mode();         // Current mode
window.EdgePressLoading.enableLow();    // Switch to manual multimedia mode
window.EdgePressLoading.loadFull();     // Load all deferred multimedia
window.EdgePressLoading.setMode("low"); // Explicit mode change
window.EdgePressLoading.loadElement(el);// Load one specific deferred image/media element
```

Listening for `ep:loading-mode` on `window` (`event.detail === "low" | "normal"`) lets any theme module react immediately when the reader toggles Data-Saver.
