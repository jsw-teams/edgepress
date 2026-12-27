# EdgePress 3D Spatial Engine (`EdgePress3D`)

EdgePress ships a **zero-WebGL2**, **code-extensible** 3D engine combining a pure Canvas 2D software 3D rasterizer with unclipped CSS 3D spatial layers.

## Quick start

```md
{% object3d preset="showcase" behavior="foley" /%}
{% object3d preset="prism" motion="rise" speed=35 /%}
{% object3d preset="orbit" material="glass" hud=true /%}
```

Choose showcase for a studio model with controls, prism for glass, or orbit
for metallic rings. Explicit attributes override the defaults. Speed is a
percentage. At zero the scene keeps its initial pose. The optional foley
button enables short Web Audio effects for the current figure only. It starts
muted and leaves music playback alone.

Use registerScene for multi-mesh objects. Its onFrame callback receives
elapsed seconds, delta seconds, controls and pointer state. The first call
sets up the pose at time zero even with reduced motion. A mount setup
function can return a cleanup callback that runs once on handle.dispose().
## Import a model or animate a shape

Put a self-contained binary model in `static/models/desk.glb`. Add this to a page in `content/pages/`.

```md
{% object3d src="/models/desk.glb" label="Desk lamp" spin=false /%}
{% object3d shape="crystal" animate="hover" spin=false speed=70 /%}
```

The browser loads the GLB near the viewport. The first animation plays by default. Use `clip="Open"` to select a named clip or `clip="none"` for the rest pose. Camera spin and clip playback are independent. On failure the label remains visible and the figure dispatches `edgepress:model-error`.

The loader implements a subset of [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html). It reads one embedded binary buffer, indexed or sequential triangle lists, float positions, node transforms and opaque base colors. Embedded JPEG and PNG base-color maps use float TEXCOORD_0, repeat sampling and up to 1024 pixels per side. Lighting is approximate. Translation, rotation and scale channels support LINEAR and STEP with quaternion interpolation for rotations. Export without skins, morph targets, required extensions, external files, sparse accessors or cubic splines. Keep files under 16 MiB and scenes within 120,000 vertices and 120,000 triangles. Prefer smaller meshes for mobile.

The build includes the loader only on pages containing a GLB object. On those pages `EdgePress3D.parseGLB(arrayBuffer, { clip, scale })` returns meshes, duration in seconds, `seek(seconds)`, a looping onFrame hook for animated models, and `loadTextures()` for asynchronous image decoding.

For procedural scenes, choose `animate="hover"`, `"sway"`, `"breathe"` or `"bounce"`. The full runtime also exposes scalar and vector keyframes.

```js
const path = new EdgePress3D.KeyframeTrack(
  [0, 1, 2], [[0, 0, 0], [0, 0.2, 0], [0, 0, 0]],
  { easing: "smooth", repeat: true }
);
// Inside onFrame(t), assign mesh.position = path.sample(t).
```

## Compact solid scenes

With `build.spatialByPage: true`, set `build.solidScenes` to an array of registered scene names without the `custom:` prefix. This opts those scenes into a smaller runtime when ambient rendering is disabled and the page contains only eligible custom objects. Use solid clay, metallic or emissive meshes. Keep the full runtime for wireframes, translucent materials, external plugins or programmable mounts. Leave the list empty if unsure.

To animate the pixels of a stationary display, set `liveScreen` on the scene builder result to that box mesh. Keep its size, pose and visibility fixed and leave it out of `movingParts`. Update `userData.frontTexture` on each change. The renderer caches projected texture coordinates while the view is stable. Use `mesh.userData.topTexture = Primitives.wood([150,104,68], [[.5,.5,.25,.2]])` to bake grain and elliptical contact shadows onto a box. Each shadow supplies centre and radii relative to the top face.

## Optional plugin interoperability

EdgePress never downloads Three.js. For triangle data, call
`EP.fromBufferGeometry(geometry)` to copy indexed or non-indexed positions
into the software renderer. Materials, skinning and textures stay with the host.

For native addons, pass the THREE namespace and addon constructors from
your own application. Give the container an explicit height. The following
example uses the host's OrbitControls and WebGLRenderer. Pass Renderer
to use another renderer such as SVGRenderer.

```js
const handle = window.EdgePress3D.mountThree("#stage", {
  THREE, Controls: OrbitControls,
  setup({ scene, onFrame }) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial());
    scene.add(mesh);
    onFrame((time, dt) => { mesh.rotation.y += dt * 0.3; });
    return () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }
});
// Call handle.dispose() when removing the stage.
```

Use a synchronous setup callback. It owns the resources it creates.
EdgePress manages the renderer, controls, resize and visibility observers.
The built-in Markdown scenes require neither Three.js nor WebGL.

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

## Solid scene depth

Clay, metallic and emissive scenes use the CPU depth buffer by default.
Return `{ depthTest: false, meshes, onFrame }` to select the vector pass. This path compares reciprocal camera depth at each
sample. It supports solid triangle meshes and smooth ellipsoids. Use
`Primitives.lathe([[radius, y], ...], segments)` for shaped rims and vessels.
Set `mesh.userData.yaw` to rotate a part after its local orientation.
The caller rotates the part's position around the assembly origin.

Glass, custom paint callbacks and wireframe use the vector pass. Depth mode
is intended for opaque surfaces, with particle visibility checked at the
sprite center. Keep faces in front of the near plane (0.1 camera units).

## Interactive mascots and page-specific assets

Use \`{% object3d shape="custom:panda-host" spin=false label="Wave to the panda" /%}\` or \`custom:bear-host\`. The mascot follows the pointer. Click or tap its head, paw or belly for a reaction. Enter and Space trigger the paw greeting. It pauses outside the viewport. Reduced motion uses a color change for greetings.

Set \`build.spatialByPage\` to \`true\` to select assets from rendered markup. Ordinary Canvas pages get surface effects alone. A single mascot can use the smaller renderer. Other 3D widgets use the complete runtime. Leave this option off for plugins that create scenes dynamically or require the full global API on every page. Set \`build.minifyJs\` to \`false\` for readable script output.

Edit the localized page in `content/pages/home/<language>.md` to write the conversation. Set `habitat` to `bamboo`, `desk`, `orbit` or `forest` for different props and gestures. The two question and answer pairs use plain text. No conversation data leaves the browser.

```md
{% object3d shape="custom:bear-host" habitat="orbit" label="High five" greeting="Hello, pilot!" head="Helmet checked." paw="Liftoff!" belly="Launch button!" ask="Where to?" reply="The moon." more="How far?" answer="About 384,000 km." /%}
```

## Free camera with ambient motion

For a custom scene with `spin=false`, return `onDemand: true` from the scene builder to keep the chosen camera angle. Drag to orbit, pinch to zoom, or use the arrow and plus/minus keys. Double-click or press Home to restore the view. Enter and Space trigger the scene action.

Set `idleFps` (up to 24) for ambient movement. The renderer pauses idle animation off screen, in reduced motion and in data saver mode. For scenes with fixed lighting and colors, optionally list every animated mesh and spark in `movingParts` to cache static color and depth between frames. Omit the list when all geometry or lighting can change.

### Picking and live screens

Return a `targets` array of meshes to restrict a custom solid scene’s action to visible pixels of those parts. Pointer presses and releases must both hit a target. Occluding meshes, blank pixels and orbit drags do not trigger the action. Keyboard activation remains available. Use `onActivate(controls, reducedMotion)` and `onReset()` to update local scene state.

Assign an opaque RGBA `ImageData` to `mesh.userData.frontTexture` on a `Primitives.box` to map a canvas to the front face in the depth renderer. Add a changing display to `movingParts` when using the static cache. The back and sides retain their material.
