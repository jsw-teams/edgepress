# EdgePress 3D Spatial Engine (`EdgePress3D`)

Canvas pages use 2.5D artwork, scroll-linked layers and 2D transforms. Only model viewers render 3D geometry. They support CPU rasterization and optional WebGL2 acceleration for binary glTF. Pages need neither Three.js nor WebGPU.

## Drawing with layers

Place two aligned transparent illustrations in `static/models/`. The first image contains the rear assembly. The second contains details that occlude it. Both can include their own motion and reduced-motion styles.

```md
{% object3d renderer="layers" poster="/models/fan-back.svg" foreground="/models/fan-front.svg" label="Desk fan on the shore" /%}
```

The build embeds ordinary image tags for the two planes. No canvas is needed. Move the pointer, swipe horizontally or use the arrow keys. Home resets the displacement. Without JavaScript the two registered images still overlap. The sample homepage adds a coastal landscape to a `scene` with class `ep-spatial-hero`. Set `theme.spatial.ambient` to `false` to omit the landscape.

For a model viewer, omit `renderer="layers"`, set `src` and keep the artwork as an optional fallback. WebGL2 failure normally preserves the 3D camera with Canvas. If neither context is available the viewer can display the authored planes. Without artwork it can project triangle meshes to five simplified depth planes. Those sheets preserve limited parallax and omit full orbit, texture maps and joint animation.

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

### Animated models and materials

The [desk fan](../static/models/desk-fan.glb) uses joint animation for the ribbon, morph targets for the folds and separate rotation tracks for the rotor and housing. Run `node scripts/desk-fan.mjs` to rebuild the asset. With `build.staticDir` set to `"static"`, use the following markup.

```md
{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=440 scale=192 /%}
```

Only pages containing GLB figures load the model plugin. The renderer keeps mesh attributes and morph deltas in GPU memory. During animation, JavaScript samples keyframes and uploads joint matrices and target weights. The vertex shader applies morph deltas before linear blend skinning. It transforms normals with the inverse transpose and preserves tangent handedness.

| [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) feature | Supported input |
| --- | --- |
| Geometry | Indexed or sequential triangle lists, float positions, normals, tangents, vertex colors, sparse and interleaved accessors |
| Skins | Up to 512 joints per skin, inverse bind matrices, up to eight influences per vertex, float or normalized unsigned byte and short weights |
| Morphs | Position, normal and tangent deltas, mesh defaults, per-node overrides, animated weights, up to 32 targets per primitive |
| Animation | Translation, rotation, scale and weights with STEP, LINEAR and CUBICSPLINE interpolation. Linear quaternion tracks use shortest-path spherical interpolation |
| PBR | Metallic-roughness, base color, tangent-space normal, occlusion and emissive maps with factors. Color maps use sRGB decoding. Data maps stay linear. Lighting uses GGX, Smith visibility, Schlick Fresnel and an analytic studio environment |
| Textures | Embedded JPEG or PNG, TEXCOORD_0 and TEXCOORD_1, glTF filtering, wrapping and mipmaps |
| Alpha | OPAQUE, MASK with cutoff, premultiplied BLEND with back-to-front primitive sorting, double-sided surfaces |
| Extensions | KHR_texture_transform, KHR_materials_emissive_strength and KHR_materials_unlit |

Use one embedded buffer. Keep files at or below 16 MiB, with up to 120,000 vertices and 120,000 triangles. The loader limits decoded textures to 1024 pixels per side and 4,194,304 total texels. It also bounds accessor components and the total number of morph vertices. Export compressed geometry as standard triangles and bake unsupported required extensions before publishing.

Inspect `data-ep-backend` on the figure to see `webgl2` or `canvas`. A lost context switches to Canvas while preserving camera and playback time. Restoring it rebuilds the GPU resources. Use `renderer="canvas"` to preview the fallback. Canvas uses the same vertex poses with simpler lighting and base color textures. The material and wireframe controls can also switch to Canvas. Choose PBR to return to the authored materials.

On a model page, `EdgePress3D.parseGLB(arrayBuffer, { clip, scale })` returns meshes, duration in seconds, `seek(seconds)`, a looping `onFrame` hook and `loadTextures()`. To render a model directly, await texture decoding before constructing `new EdgePress3D.WebGLRenderer(canvas, model)`. Call `model.gpuFrame?.(seconds)` to update just the GPU pose, then call `renderer.render(scene, camera)`. Supply lights through the scene. Call `renderer.dispose()` on teardown. Use `model.seek(seconds)` when CPU code needs current vertex positions.

For browser verification with a local Playwright installation and Chromium, run `npm run build` and `node scripts/check-webgl.mjs`. The test compares captured shader positions against the CPU reference, exercises each map and alpha mode, and simulates a context loss and restoration.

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

- `{% scene %}` + `{% layer3d z=32 %}` — 2.5D stage with depth-dependent displacement
- `{% object3d shape="torus-knot" material="metallic" hud=true /%}` — interactive software-rendered 3D mesh or `.obj` model (`src="/models/..."`, `shape="custom:..."`, `material="custom:..."`)
- `{% flipcard %}` — two overlapping faces with a crossfade
- `{% carousel3d %}` — layered slides with swipe, keyboard and button navigation
- `{% cube3d %}` — up to six entries in the same layered slide view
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

Set \`build.spatialByPage\` to \`true\` to select assets from rendered markup. Ordinary Canvas pages get surface effects alone. A single mascot can use the smaller renderer. Other 3D widgets use the complete runtime. Canvas enables this by default. Set it to false for plugins that create scenes dynamically or require the full global API on every page. Set \`build.minifyJs\` to \`false\` for readable script output.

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
