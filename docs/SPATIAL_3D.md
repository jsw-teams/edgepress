# EdgePress 3D Spatial Engine (`EdgePress3D`)

EdgePress ships a **zero-WebGL2**, **code-extensible** 3D engine combining a pure Canvas 2D software 3D rasterizer with unclipped CSS 3D spatial layers.

## 1. Open Configuration (No Rigid Presets)

Configure one primary seed color for automatic WCAG AA/AAA light & dark derivation, plus open physical 3D parameters in `themes/canvas/theme.json` or `site.config.js`:

```js
export default {
  theme: {
    name: "canvas",
    palette: {
      seed: "#383da5",
      harmony: "analogous" // analogous | complementary | split-complementary | triadic | monochrome
    },
    spatial: {
      perspective: 1200,
      tiltMax: 10,
      depthScale: 1,
      ambient: true,
      nav3d: true,
      footer3d: true,
      scroll3d: true
    }
  }
};
```

## 2. Three.js-Style Programmable API (`window.EdgePress3D`)

Themes, site components, or page scripts can extend geometries, materials, lights, behaviors, or mount full custom 3D scenes without WebGL2:

```js
window.EdgePress3DQueue = window.EdgePress3DQueue || [];
window.EdgePress3DQueue.push((EP3D) => {
  // Register a custom procedural geometry (usable as shape="custom:pyramid" in Markdown)
  EP3D.registerGeometry("pyramid", () => new EP3D.Geometry(
    [[0, 1.2, 0], [-1, -0.8, 1], [1, -0.8, 1], [1, -0.8, -1], [-1, -0.8, -1]],
    [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [1, 4, 3], [1, 3, 2]]
  ));

  // Register a custom software shader material (usable as material="custom:pearl")
  EP3D.registerMaterial("pearl", ({ diff, fresnel }) => ({
    fill: `rgba(${Math.round(210 + fresnel * 45)}, ${Math.round(220 + diff * 35)}, 255, 0.92)`,
    stroke: `rgba(255,255,255,${(0.25 + fresnel * 0.55).toFixed(2)})`
  }));

  // Register a reusable DOM 3D behavior (usable as behavior="magnetic-float")
  EP3D.registerBehavior("magnetic-float", (el) => {
    el.addEventListener("pointerenter", () => el.style.setProperty("--ep-hover-tz", "20px"));
    el.addEventListener("pointerleave", () => el.style.setProperty("--ep-hover-tz", "0px"));
  });

  // Mount a custom Three.js-style scene into any container
  const target = document.querySelector("#custom-stage");
  if (target) {
    EP3D.mount(target, ({ scene, camera, onFrame }) => {
      const mesh = new EP3D.Mesh(EP3D.parseOBJ("..."), new EP3D.Material({ type: "glass" }));
      scene.add(mesh);
      onFrame((t) => { mesh.rotation[1] = t * 0.6; });
    });
  }
});
```

## 3. Declarative Markdown Tags

- `{% scene %}` + `{% layer3d z=32 %}` — borderless multi-layer 3D depth stage
- `{% object3d shape="torus-knot" material="metallic" hud=true /%}` — interactive software-rendered 3D mesh or `.obj` model (`src="/models/..."`, `shape="custom:..."`, `material="custom:..."`)
- `{% flipcard %}` — unclipped two-sided 3D card with automatic pointer-event switching
- `{% carousel3d %}` — open 3D ring carousel with drag, click-to-focus, and button navigation
- `{% cube3d %}` — 6-face 360° draggable 3D cube
- Universal attributes on any block: `depth`, `tilt`, `motion`, `parallax`, `scroll3d`, `behavior`
