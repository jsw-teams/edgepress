# Animations

Animations use the browser Web Animations API. A page without animations does not receive the animation runtime. Motion settings are stored on the element, not as a special animation block.

In Studio, start with the animated fade-and-rise, soft-scale, or slide-in examples. Selecting one applies working keyframes to the element; the Preview button runs the same runtime used by the page. Trigger and duration stay in the simple panel. Use **Advanced timeline settings** only when you need custom tracks, keyframes, easing curves, labels, or nested timelines. These examples are editor previews, not fixed production templates.

```json
{
  "id": "title-motion",
  "trigger": { "type": "enterView" },
  "playback": { "speed": 1, "repeat": 1, "direction": "normal", "fill": "both", "easing": "ease-out" },
  "timeline": {
    "duration": 700,
    "tracks": [
      { "id": "title-opacity", "target": "self", "property": "opacity", "keyframes": [ { "offset": 0, "value": 0 }, { "offset": 1, "value": 1 } ] }
    ]
  }
}
```

Each track can target `self`, an ID, or a selector and defines one CSS property with any number of keyframes. Offsets may use `0..1` or `0..100`. Tracks expose start time, duration, easing, and a conflict policy (`replace`, `add`, `pause`, or `ignore`). Nested timelines carry their own offset, duration, tracks, and children; all child offsets are applied when the runtime builds the animation group. Playback time uses milliseconds, and the Studio playhead seeks the same Web Animations API instances used for playback.

Supported triggers are manual, load, click, hover, leave, focus, enterView, and scroll. Scroll drivers map a page or container scroll interval to timeline progress and can opt into sticky positioning or scroll snapping. Studio supports play, pause, reverse, draggable keyframes, named labels, per-frame easing, nested tracks, and direct preview seeking. `prefers-reduced-motion` is respected; automatic playback resolves to the final state when motion is reduced.

The curve editor exposes cubic Bézier control points. Spring parameters (mass, stiffness, damping, and initial velocity) are converted to a sampled, browser-native `linear()` curve when supported. Unsupported curves fall back to `ease-out` and dispatch `ep:animationerror`. Only CSS properties accepted by the browser can animate; invalid properties dispatch the same event rather than appearing to succeed. The runtime uses the Web Animations API and does not load when a page has no animation definitions.
