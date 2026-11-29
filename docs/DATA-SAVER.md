# Data saver

Data saver is an optional, site-level plugin. It is configured outside the Markdown page and element tree, and writes only static HTML, CSS, and JavaScript. It does not create a page Worker or an edge-rendering function.

```js
export default {
  plugins: {
    dataSaver: {
      enabled: true,
      mode: "auto", // auto, low, or normal
      labels: {
        "zh-CN": {
          dataSaverManualLoad: "加载媒体",
          loadFullVersion: "加载完整版"
        }
      }
    }
  }
};
```

The old `privacy.dataSaver` configuration is still recognized. Studio stores general plugin preferences in `site.plugins.json`; vendor service URLs and credentials are not part of the plugin settings UI.

When enabled, the build moves image `src`/`srcset`, video `src`/`poster`, audio `src`, source `src`/`srcset`, and iframe `src` values into inert `data-ep-media-*` attributes. The browser therefore cannot request those resources until the runtime restores them. In `auto` mode, the plugin checks `navigator.connection.saveData` and the `slow-2g`/`2g` hint where supported. An explicit low-data choice keeps media deferred. Turning Data saver off restores media; the reader can also press `Alt+Shift+D`. Explicit choices are saved locally per site.

The full page has no persistent data saver control. If the browser has not finished loading after the configured delay, a temporary text-first option appears during loading and switches to low-data mode after reload. In low-data mode, image requests are deferred and the reader sees explicit placeholders with per-image load controls. A footer link restores the full version. Pages without JavaScript retain text and navigation and show localized direct links for eligible media URLs. Browser-native preferences-reduced-motion remains respected independently.

Media tagged with `data-ep-essential` or `fetchpriority="high"` stays available. The builder can defer media URLs it sees in the generated HTML. It cannot control trusted client modules that create media requests on their own, resources already fetched before the preference is known, or custom CSS backgrounds that a browser downloads before the low-data state applies. Low-data CSS disables non-essential backgrounds after its bootstrap runs; themes that rely on them should be checked for early requests. Measure the network requests on the target site and theme before promising a specific byte reduction.

For Search and Consent, see [Built-in plugins and privacy limits](PLUGINS.md).
