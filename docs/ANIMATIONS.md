# Animations

Animations use the browser Web Animations API. A page without animations does not receive the animation runtime. Motion settings are stored on the element, not as a special animation block.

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

Each track can target `self`, an ID, or a selector and defines one CSS property with any number of keyframes. Offsets may use `0..1` or `0..100`. Track timing, easing, conflict policy, and targets are kept in JSON. Nested timeline records are flattened by their offset at runtime. Playback time uses milliseconds; the playhead seeks all tracks against the configured timeline duration, including each track's start offset.

Supported triggers are manual, load, click, hover, leave, focus, enterView, and scroll. Scroll drivers map a page or container scroll interval to timeline progress and can opt into sticky positioning or scroll snapping. The editor timeline playhead sends seeks to the actual preview runtime. `prefers-reduced-motion` is respected; automatic playback resolves to the final state when motion is reduced.

Only CSS properties accepted by the browser can animate. Invalid properties dispatch `ep:animationerror`; they are not silently represented as successful playback. The implementation uses the native Web Animations API; advanced Motion or GSAP plugin behavior such as physics-based spring interpolation and a visual bezier editor is not currently part of the editor.
