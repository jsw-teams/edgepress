# Data saver

Enable the loading choice in `site.config.js`:

```js
components: {
  dataSaver: { enabled: true, slowAfterMs: 2800 }
}
```

The lightweight HTML and its critical resources load first. The normal page appears as it arrives. If the browser has not finished its initial load by the configured threshold, a loading screen offers full loading or the text-first version. No choice is made from browser network hints. Escape continues with full loading. The threshold defaults to 3 seconds.

Choosing the text-first version keeps non-essential HTML media behind per-item controls and leaves each item available through its own load control. The explicit choice lasts for the current tab. The full-version button restores deferred resources in the current page.

The build marks important media with `data-ep-essential` or `fetchpriority="high"`. Trusted browser modules that fetch their own heavy assets can wait for `window.EdgePressLoading?.ready` and skip automatic work if it resolves to `"low"`. Sites can omit the loading choice by leaving the component disabled.

Without browser scripts, text and navigation remain available along with direct media links and any essential poster.
