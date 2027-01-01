import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "../src/build.js";
import { renderMarkdown, minifyCss } from "../src/content.js";
import { deriveAccessibleThemeTokens } from "../src/color-system.js";
import { validateDesignTokens } from "../src/accessibility.js";

test("single-seed color derivation passes WCAG design token gate in light and dark modes across diverse hues", () => {
  const seeds = ["#383da5", "#0f766e", "#b91c1c", "#ca8a04", "#7c3aed", "#1d4ed8"];
  const harmonies = ["analogous", "complementary", "split-complementary", "triadic", "monochrome"];
  for (const seed of seeds) {
    for (const harmony of harmonies) {
      const derived = deriveAccessibleThemeTokens({ seed, harmony });
      assert.doesNotThrow(() => validateDesignTokens(derived.tokens, `${seed}-${harmony}-light`));
      assert.doesNotThrow(() => validateDesignTokens({ ...derived.tokens, ...derived.darkTokens }, `${seed}-${harmony}-dark`));
    }
  }
});

test("zero-WebGL2 3D Markdown components and custom extensible attributes render safely", () => {
  const md = `
{% scene layout="split" lighting="neon" scroll3d=true %}
{% layer3d z=48 %}
{% object3d shape="custom:my-gear" material="custom:pearl" lighting="studio" hud=true height=360 caption="Custom Mesh" /%}
{% /layer3d %}
{% /scene %}

{% flipcard title="Front" backTitle="Back" behavior="magnetic-float" %}
{% slot name="front" %}Front side{% /slot %}
{% slot name="back" %}Back side{% /slot %}
{% /flipcard %}

{% carousel3d radius=300 %}
{% entry title="Slide A" %}A{% /entry %}
{% entry title="Slide B" %}B{% /entry %}
{% /carousel3d %}

{% cube3d size=220 %}
{% entry title="Face 1" %}1{% /entry %}
{% entry title="Face 2" %}2{% /entry %}
{% /cube3d %}
`;
  const { html } = renderMarkdown(md, { language: "zh-CN" });
  assert.match(html, /data-ep-scene="true"/);
  assert.match(html, /data-ep-scroll3d="true"/);
  assert.match(html, /data-ep-shape="custom:my-gear"/);
  assert.match(html, /data-ep-material="custom:pearl"/);
  assert.match(html, /data-ep-hud="true"/);
  assert.doesNotMatch(html, /<button|role="(?:button|slider|radio|radiogroup)"|data-ep-3d-hud/);
  assert.match(html, /data-ep-behavior="magnetic-float"/);
  assert.match(html, /data-ep-carousel3d="true"/);
  assert.match(html, /data-ep-cube3d="true"/);
});

test("invalid 3D enum values, unsafe model URLs, and out-of-range numeric attributes are rejected", () => {
  assert.throws(() => renderMarkdown('{% object3d shape="invalid-mesh" /%}'));
  assert.throws(() => renderMarkdown('{% object3d material="bad-mat" /%}'));
  assert.throws(() => renderMarkdown('{% object3d src="javascript:alert(1)" /%}'));
  assert.throws(() => renderMarkdown('{% object3d height=9999 /%}'));
  assert.throws(() => renderMarkdown('{% entry behavior="Bad Behavior!" %}x{% /entry %}'));
});

test("spatial runtime has zero WebGL2 dependency and exposes Three.js-style EdgePress3D API", async () => {
  const js = await readFile(new URL("../src/components/spatial/manager.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/components/spatial/manager.css", import.meta.url), "utf8");
  assert.doesNotMatch(js, /getContext\(\s*["']webgl2?["']\s*\)/i);
  assert.match(js, /window\.EdgePress3D\s*=\s*EdgePress3D/);
  assert.match(js, /registerGeometry/);
  assert.match(js, /registerMaterial/);
  assert.match(js, /registerBehavior/);
  assert.match(js, /class SoftwareRenderer/);
  assert.doesNotMatch(css, /\.ep-scene\s*\{[^}]*overflow:\s*hidden/);
  assert.doesNotMatch(css, /\.ep-carousel3d\s*\{[^}]*overflow:\s*hidden/);
});

test("Canvas static build derives accessible tokens from single seed and emits open spatial attributes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ep-spatial-open-"));
  try {
    await mkdir(join(dir, "content"), { recursive: true });
    await mkdir(join(dir, "pages/home"), { recursive: true });
    await writeFile(join(dir, "pages/home/zh-cn.md"), `---\ntitle: 首页\nhomepage: true\nlang: zh-CN\nurl: /\n---\n{% object3d shape="mobius" material="glass" hud=true /%}\n`, "utf8");
    await writeFile(join(dir, "content/hello.md"), `---\ntitle: Hello\ndate: 2026-12-20\n---\nBody\n`, "utf8");

    await buildSite({
      site: { title: "Demo", url: "https://example.org", language: "zh-CN", footer: "© 2026 Demo" },
      theme: {
        name: "canvas",
        palette: { seed: "#0f766e", harmony: "triadic" },
        spatial: { perspective: 1400, tiltMax: 12, nav3d: true, footer3d: true, scroll3d: true }
      },
      build: { pagesDir: "pages", outputDir: "dist" }
    }, dir);

    const html = await readFile(join(dir, "dist/index.html"), "utf8");
    assert.match(html, /data-ep-spatial="true"/);
    assert.match(html, /data-ep-nav-3d="true"/);
    assert.match(html, /data-ep-footer-3d="true"/);
    assert.match(html, /--ep-3d-perspective:\s*1400px/);
    assert.doesNotMatch(html, /data-ep-spatial-preset=/);
    assert.match(html, /ep-spatial\.[a-f0-9]+\.js/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("disabling spatial component omits spatial runtime assets from static build", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ep-spatial-off-"));
  try {
    await mkdir(join(dir, "content"), { recursive: true });
    await writeFile(join(dir, "content/hello.md"), `---\ntitle: Hello\ndate: 2026-12-20\n---\nPlain page.\n`, "utf8");

    await buildSite({
      site: { title: "Plain", url: "https://example.org", language: "en", footer: "© 2026" },
      theme: { name: "canvas" },
      components: { spatial: false },
      build: { outputDir: "dist" }
    }, dir);

    const html = await readFile(join(dir, "dist/index.html"), "utf8");
    assert.doesNotMatch(html, /ep-spatial\.[a-f0-9]+\.js/);
    assert.doesNotMatch(html, /data-ep-spatial="true"/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Canvas ships Office Bear 3D extension, font-size zoom controls, and screen-reader live region", async () => {
  const bearJs = await readFile(new URL("../themes/canvas/assets/office-bear-3d.js", import.meta.url), "utf8");
  assert.match(bearJs, /registerScene\("office-bear"/);
  assert.doesNotMatch(bearJs, /getContext\(\s*["']webgl/i);

  const dir = await mkdtemp(join(tmpdir(), "ep-bear-a11y-"));
  try {
    await mkdir(join(dir, "content/posts"), { recursive: true });
    await writeFile(join(dir, "content/posts/hello.md"), `---\ntitle: 办公黑熊\ndate: 2026-12-26\n---\n{% object3d shape="custom:office-bear" hud=true /%}\n`, "utf8");
    await buildSite({
      site: { title: "BearDemo", url: "https://example.org", language: "zh-CN", footer: "© 2026" },
      theme: { name: "canvas", palette: { seed: "#383da5" } },
      build: { outputDir: "dist" }
    }, dir);
    const html = await readFile(join(dir, "dist/index.html"), "utf8");
    assert.match(html, /data-ep-font-controls/);
    assert.match(html, /data-ep-font-dec/);
    assert.match(html, /data-ep-font-inc/);
    assert.match(html, /id="ep-sr-announcer"/);
    assert.match(html, /aria-live="polite"/);
    assert.doesNotMatch(html, /office-bear-3d\.[a-f0-9]+\.js/);
    const viewer = await readFile(join(dir, "dist/posts/hello/index.html"), "utf8");
    assert.match(viewer, /data-ep-shape="custom:office-bear"/);
    assert.match(viewer, /office-bear-3d\.[a-f0-9]+\.js/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("object illustrations have no built-in presets or default HUD controls", () => {
  const { html } = renderMarkdown('{% object3d shape="cube" material="clay" speed=0 /%}');
  assert.match(html, /data-ep-shape="cube"/);
  assert.match(html, /data-ep-material="clay"/);
  assert.match(html, /data-ep-speed="0"/);
  assert.doesNotMatch(html, /data-ep-3d-hud/);
  assert.doesNotMatch(html, /data-ep-preset/);
});

test("software renderer imports indexed and non-indexed triangle buffers without Three.js", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = await readFile(new URL("../src/components/spatial/manager.js", import.meta.url), "utf8");
  const window = {};
  const document = {
    readyState: "loading", querySelector() { return null; }, addEventListener() {},
    documentElement: { style: { setProperty() {} }, getAttribute() {} }
  };
  runInNewContext(source, { window, document });
  const { fromBufferGeometry } = window.EdgePress3D;
  const attributes = { position: {
    itemSize: 3, count: 3, getX: i => i, getY: i => i === 1 ? 1 : 0, getZ: () => 2
  } };
  assert.equal(fromBufferGeometry({ attributes }).vertices[2][2], 2);
  const index = { count: 3, getX: i => 2 - i };
  assert.equal(fromBufferGeometry({ attributes, index }).faces[0].join(), "2,1,0");
  assert.throws(() => fromBufferGeometry({ attributes, index: { count: 3, getX: () => 9 } }), /Invalid triangle/);
});

test("Canvas spatial API exposes procedural MatCaps, swept geometry, point morphs, and scene groups", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = await readFile(new URL("../src/components/spatial/manager.js", import.meta.url), "utf8");
  const window = {};
  const document = {
    readyState: "loading", querySelector() { return null; }, addEventListener() {},
    documentElement: { dataset: {}, style: { setProperty() {} }, getAttribute() {} }
  };
  runInNewContext(source, { window, document, getComputedStyle: () => ({ getPropertyValue: () => "" }) });
  const api = window.EdgePress3D;
  const names = Array.from(api.listMatCaps());
  assert.deepEqual(names, ["liquid-chrome", "ceramic", "jade-sss", "iridescent", "frosted-glass", "toon", "wire-glow"]);
  for (const name of names) {
    const matcap = api.getMatCap(name);
    assert.equal(matcap.width, 128);
    assert.equal(matcap.height, 128);
    assert.equal(matcap.data.length, 128 * 128 * 4);
  }
  for (const geometry of [api.Primitives.extrude(), api.Primitives.lathe([[.2,-.5],[.4,.5]],12), api.Primitives.tube(), api.Primitives.ribbon()]) {
    assert.ok(geometry.vertices.length >= 6);
    assert.ok(geometry.faces.length > 0);
    assert.ok(geometry.vertices.flat().every(Number.isFinite));
  }
  assert.throws(() => api.Primitives.extrude([[0,0],[1,1],[2,2]]), /enclose an area/);
  const cloud = api.Primitives.pointCloud([[0,0,0],[1,0,0]], [[1,1,0],[0,1,0]], 0.1);
  assert.equal(cloud.autoMorph, true);
  const before = cloud.vertices[0].slice();
  cloud.morphProgress = 1;
  cloud.updateVertices(cloud.vertices, cloud.baseVertices, 0.2);
  assert.equal(cloud.kind, "point-cloud");
  assert.notDeepEqual(Array.from(cloud.vertices[0]), before);
  assert.ok(api.curlNoise3(.2,.4,.6,.8).every(Number.isFinite));
  const ribbon = new api.VerletRibbon();
  const ribbonBefore = ribbon.geometry.vertices.map(point => point.slice());
  ribbon.step(1 / 60);
  assert.equal(ribbon.mesh.geometry, ribbon.geometry);
  assert.notDeepEqual(Array.from(ribbon.geometry.vertices[3]), ribbonBefore[3]);

  const ctx = {
    canvas: { width: 120, height: 120 }, setTransform() {}, clearRect() {}, save() {}, resetTransform() {}, restore() {},
    createImageData: (width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData(image) { this.image=image; }
  };
  const renderer = new api.SoftwareRenderer({clientWidth:120,clientHeight:120,getContext:()=>ctx},{groundShadow:false});
  const scene = new api.Scene(); scene.pickRegions=true;
  const group = new api.Group(); group.position=[.45,0,0];
  const mesh = new api.Mesh(api.Primitives.box(.8,.8,.8),new api.Material({type:"clay",color:[30,160,90]}));
  mesh.userData.region=9; group.add(mesh); scene.add(group);
  renderer.render(scene,new api.PerspectiveCamera({distance:4}));
  const hits=renderer.depthPass.hits, positions=[];
  for(let i=0;i<hits.length;i++) if(hits[i]===9) positions.push(i%renderer.width);
  assert.ok(positions.length>0);
  assert.ok(positions.reduce((sum,value)=>sum+value,0)/positions.length>renderer.width*.52);
  const shadowRenderer = new api.SoftwareRenderer({clientWidth:120,clientHeight:120,getContext:()=>ctx});
  shadowRenderer.render(scene,new api.PerspectiveCamera({distance:4}));
  assert.equal(Object.prototype.toString.call(shadowRenderer.depthPass.shadowMask), "[object Float32Array]");
  assert.ok(shadowRenderer.depthPass.shadowIndices.length>0);
  assert.equal(shadowRenderer.depthPass.frameBuffer.length, 120*120);
});

test("production CSS retains valid math for layered transforms", () => {
  const css = minifyCss(".item { transform: rotateX(calc(var(--rx) + var(--scroll))) }");
  assert.ok(css.includes("var(--rx) + var(--scroll)"));
});

test("solid triangles intersect per pixel and do not depend on submission order", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = await readFile(new URL("../src/components/spatial/manager.js", import.meta.url), "utf8");
  const window = { devicePixelRatio: 1.5 };
  const document = {
    readyState: "loading", querySelector() { return null; }, addEventListener() {},
    documentElement: { dataset: {}, style: { setProperty() {} }, getAttribute() {} }
  };
  runInNewContext(source, { window, document, getComputedStyle: () => ({ getPropertyValue: () => "" }) });
  const { Scene, PerspectiveCamera, SoftwareRenderer, Geometry, Mesh, Material } = window.EdgePress3D;
  const canvas = { clientWidth: 120, clientHeight: 120, getContext: () => ctx };
  const ctx = {
    canvas, setTransform() {}, clearRect() {}, save() {}, resetTransform() {}, restore() {},
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(4 * width * height) }),
    putImageData(image) { this.image = image; }
  };
  const renderer = new SoftwareRenderer(canvas, { groundShadow: false });
  const scene = new Scene();
  scene.depthTest = true;
  scene.pickRegions = true;
  const camera = new PerspectiveCamera({ distance: 4 });
  camera.rotation = [0, 0, 0];
  for (const sign of [1, -1]) {
    const geo = new Geometry([[-2,-1,sign],[2,-1,-sign],[0,2,0]], [[0,1,2]], { normalize: false });
    const mesh = new Mesh(geo, new Material({ color: sign > 0 ? [200,0,0] : [0,0,200], type: "clay" }));
    mesh.userData.region = sign > 0 ? 1 : 2;
    scene.add(mesh);
  }
  for (let pass = 0; pass < 2; pass++) {
    renderer.render(scene, camera);
    const { data, width } = ctx.image;
    const sample = dx => (width * Math.floor(ctx.image.height / 2) + Math.round(width * (.5 + dx))) * 4;
    const left=sample(-.09), right=sample(.09);
    assert.ok(data[left] > data[left + 2]);
    assert.ok(data[right] < data[right + 2]);
    assert.equal(renderer.depthPass.hits[left/4], 1);
    assert.equal(renderer.depthPass.hits[right/4], 2);
    assert.equal(renderer.depthPass.hits[0], 0);
    scene.children.reverse();
  }

  // The curved surface pass must share triangle depth and hit testing.
  scene.analyticCurves = true;
  const ball = new Mesh(window.EdgePress3D.Primitives.smoothSphere(.7), new Material({color:[0,180,0], type:"clay"}));
  ball.userData.region = 3;
  ball.scale = [1,.6,1];
  ball.rotation[2] = Math.PI / 4;
  ball.position = [0,0,.6];
  scene.add(ball);
  for (let pass=0; pass<2; pass++) {
    renderer.depthPass.interacting = !!pass;
    renderer.render(scene, camera);
    const { width } = ctx.image;
    const pixel = width * Math.round(ctx.image.height*.49) + Math.round(width*.5);
    assert.equal(renderer.depthPass.hits[pixel], 3);
    assert.ok(ctx.image.data[pixel*4+1] > ctx.image.data[pixel*4]);
    assert.ok(Math.abs(renderer.depthPass.z[pixel] - 1/(4-.6-.7)) < .001);
    scene.children.reverse();
  }
  scene.pickRegions = false;
  scene.fixedParts = scene.children.filter(mesh => mesh !== ball);
  scene.movingParts = [ball];
  renderer.render(scene, camera);
  const frame = () => ctx.image.data.slice();
  const front = frame();
  ball.position[2] = -2;
  renderer.render(scene, camera);
  const behind = frame();
  assert.notDeepEqual(behind, front);
  scene.movingParts = null;
  renderer.render(scene, camera);
  assert.deepEqual(frame(), behind);

  // A moving panel and its cached surround must agree about the visible target.
  const panel = new Mesh(window.EdgePress3D.Primitives.box(2,1,.1), new Material({type:"clay"}));
  panel.userData.region = 1;
  panel.userData.frontTexture = { width:2, height:1, data:new Uint8ClampedArray([240,0,0,255,0,210,0,255]) };
  scene.pickRegions = true;
  scene.children = [panel,ball];
  scene.fixedParts = [panel];
  scene.liveScreen = panel;
  scene.movingParts = [ball];
  ball.visible = false;
  renderer.render(scene,camera);
  const center = Math.floor(ctx.image.height/2)*ctx.image.width+Math.floor(ctx.image.width/2);
  assert.equal(ctx.image.data[(center-20)*4],240);
  assert.equal(ctx.image.data[(center+20)*4+1],210);
  assert.equal(renderer.depthPass.hits[0],0);
  assert.equal(renderer.depthPass.hits[center],1);
  panel.userData.frontTexture.data[0] = 190;
  renderer.render(scene,camera);
  assert.equal(ctx.image.data[(center-20)*4],190);
  ball.visible = true;
  ball.position[2] = .8;
  ball.userData.region = 0;
  renderer.render(scene,camera);
  assert.equal(renderer.depthPass.hits[center],0);
  ball.visible = false;
  renderer.render(scene,camera);
  assert.equal(renderer.depthPass.hits[center],1);
  camera.rotation[1] = Math.PI;
  renderer.render(scene,camera);
  assert.notEqual(ctx.image.data[(center-20)*4],190);
});

test("orbit controls merge pointer bursts, ignore other pointers and bound release speed", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = await readFile(new URL("../src/components/spatial/manager.js", import.meta.url), "utf8");
  const window = new EventTarget();
  const el = new EventTarget();
  el.classList = { add() {}, remove() {} };
  el.closest = () => null;
  const document = {
    readyState: "loading", querySelector() { return null; }, addEventListener() {},
    documentElement: { classList: el.classList, style: { setProperty() {} }, getAttribute() {} }
  };
  runInNewContext(source, { window, document });
  const orbit = await readFile(new URL("../src/components/spatial/orbit.js",import.meta.url),"utf8");
  runInNewContext(orbit,{window,document});
  const { OrbitControls, PerspectiveCamera } = window.EdgePress3D;
  const camera = new PerspectiveCamera();
  const initial = camera.rotation[1];
  let changes = 0;
  const controls = new OrbitControls(el, camera, { onChange() { changes++; } });
  const send = (target, type, clientX, pointerId = 1) => target.dispatchEvent(Object.assign(new Event(type), {
    pointerId, clientX, clientY: 10, button: 0
  }));
  send(el, "pointerdown", 0);
  for (let i = 0; i <= 1000; i++) send(window, "pointermove", i);
  send(window, "pointerup", 0, 2);
  assert.equal(changes, 0);
  controls.update(1 / 60);
  assert.equal(changes, 1);
  assert.equal(camera.rotation[1], initial + 9);
  send(window, "pointerup", 1010);
  assert.ok(Math.abs(camera.rotation[1] - initial - 9.09) < 1e-6);
  assert.equal(controls.dragging, false);
  assert.ok(Math.abs(controls.vy) <= 4);
  send(el, "pointerdown", 20);
  send(window, "pointercancel", 40);
  assert.equal(controls.dragging, false);
  assert.equal(controls.vy, 0);
  const finger = (type, pointerId, clientX) => el.dispatchEvent(Object.assign(new Event(type), {
    pointerType: "touch", pointerId, clientX, clientY: 40, button: 0
  }));
  finger("pointerdown", 1, 10);
  finger("pointerdown", 2, 90);
  finger("pointermove", 2, 130);
  assert.equal(camera.zoom, 1.5);
  assert.equal(controls.dragging, false);
  finger("pointerup", 1, 10);
  assert.equal(controls.dragging,true,"one remaining finger continues smoothly");
  finger("pointermove",2,160);
  controls.update(1/60);
  assert.ok(Math.abs(camera.rotation[1] - initial - 9.36)<1e-5);
  finger("pointerup", 2, 160);
  controls.reset();
  assert.equal(camera.zoom, 1);
  controls.dispose();
  send(el, "pointerdown", 2);
  assert.equal(controls.dragging,false);
});

test("page-specific assets keep the renderer off articles and orbit controls off mascot pages", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ep-host-"));
  try {
    await mkdir(join(dir, "content/posts"), { recursive: true });
    await mkdir(join(dir, "pages/home"), { recursive: true });
    await writeFile(join(dir, "pages/home/en.md"), '---\ntitle: Home\nhomepage: true\nurl: /\nlang: en\n---\n{% object3d shape="custom:panda-host" spin=false /%}');
    await writeFile(join(dir, "content/posts/hello.md"), "---\ntitle: Hello\nurl: /hello/\nlang: en\ndate: 2026-12-20\n---\nBody");
    await buildSite({
      site: { title: "Demo", url: "https://example.org", language: "en" },
      theme: { name: "canvas", spatial: { nav3d: true } },
      build: { pagesDir: "pages", outputDir: "dist", spatialByPage: true }
    }, dir);
    const dist = join(dir, "dist");
    const home = await readFile(join(dist, "index.html"), "utf8");
    assert.match(home, /ep-mascot\.\w+\.js/);
    const host = home.match(/ep-host\.\w+\.js/)?.[0];
    assert.ok(host);
    assert.doesNotMatch(await readFile(join(dist, "assets", host), "utf8"), /ep-orbiting/);
    const article = (await readdir(dist, { recursive: true })).find(path => /hello.*html$/.test(path));
    assert.ok(article);
    const html = await readFile(join(dist, article), "utf8");
    assert.doesNotMatch(html, /ep-(host|spatial|mascot)\.\w+\.(js|css)/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("building twice keeps editable localized pages and mascot copy in content/pages", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ep-edit-"));
  try {
    await mkdir(join(dir, "content/pages/home"), { recursive: true });
    const path = join(dir, "content/pages/home/en.md");
    const config = { site: { title: "Demo", language: "en", url: "https://example.org" }, theme: { name: "canvas" } };
    for (const word of ["Hello", "Welcome"]) {
      const source = `---
title: Demo
homepage: true
url: /
lang: en
---
{% object3d shape="custom:bear-host" habitat="orbit" greeting="${word}" ask="Ready?" reply="A & B" /%}`;
      await writeFile(path, source);
      await buildSite(config, dir);
      assert.equal(await readFile(path, "utf8"), source);
      const html = await readFile(join(dir, "dist/index.html"), "utf8");
      assert.ok(html.includes(`data-ep-greeting="${word}"`));
      assert.ok(html.includes('data-ep-reply="A &amp; B"'));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Canvas renders illustration planes in HTML and excludes the model engine by default",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"ep-planes-"));
  try {
    await mkdir(join(dir,"content/pages/home"),{recursive:true});
    await writeFile(join(dir,"content/pages/home/en.md"),`---
title: Coast
lang: en
homepage: true
url: /
---
{% scene class="ep-spatial-hero" %}
{% object3d renderer="layers" poster="/back.svg" foreground="/front.svg" label="Fan" /%}
{% /scene %}`);
    await buildSite({site:{title:"Coast",language:"en",url:"https://example.org"},theme:{name:"canvas"},components:{dataSaver:{enabled:true}}},dir);
    const html=await readFile(join(dir,"dist/index.html"),"utf8");
    assert.match(html,/data-ep-depth-mode="2\.5d"/);
    assert.match(html,/class="ep-horizon"/);
    assert.match(html,/class="ep-planes".*back\.svg.*front\.svg/);
    assert.match(html,/<img\b[^>]*\ssrc="\/front\.svg"/);
    assert.doesNotMatch(html,/<canvas|ep-glb\.|ep-spatial\.\w+\.js|office-bear-3d\./);
    const script=html.match(/ep-planes\.\w+\.js/)?.[0];
    assert.ok(script);
    assert.doesNotMatch(await readFile(join(dir,"dist/assets",script),"utf8"),/getContext|WebGL|parseGLB|mountThree/);
  } finally {await rm(dir,{recursive:true,force:true});}
});
