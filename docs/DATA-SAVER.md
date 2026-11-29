# Data saver

Data saver is an opt-in site feature. It adds a small control to pages with media and moves media URLs out of active `src`, `srcset`, and `poster` attributes during the build. That prevents the browser from fetching those resources before the reader chooses a mode.

```js
export default {
  privacy: {
    dataSaver: {
      enabled: true,
      mode: "auto",
      labels: {
        hak: {
          dataSaverOff: "省流模式：关闭",
          dataSaverOn: "省流模式：开启 · 加载媒体"
        }
      }
    }
  }
};
```

`mode` accepts `auto`, `low`, or `normal`. `auto` checks `navigator.connection.saveData` and the `slow-2g` or `2g` connection hint when the browser exposes them. A reader's explicit choice is saved locally for that site. In low-data mode, images, video, audio, posters, and iframe sources stay deferred. Selecting the control loads the page's media; selecting it again enables low-data mode for later media requests.

The runtime is included only on pages that contain deferred media. It does not delay the page or block text, navigation, search, or core interactions. Brand marks and images with `data-ep-essential` or `fetchpriority="high"` remain available. Elements emitted into the built HTML can use the same `data-ep-essential` attribute.

The build also preserves each original media element inside `<noscript>` so pages keep their media when JavaScript is disabled. Data saver is independent of cookie consent and `prefers-reduced-motion`.

Data saver currently handles URLs present in the built HTML. A trusted client module that creates new media elements at runtime owns its own loading behavior.
