/* ==========================================================================
   EdgePress3D — Canvas 2D and CSS, Code-Extensible 3D Spatial Engine
   - Pure Canvas 2D software 3D rasterizer (Blinn-Phong, Fresnel, Glass, Clay,
     Toon, Hologram, Wireframe) + CSS 3D hardware-accelerated DOM motion.
   - Open programmable API on `window.EdgePress3D`:
     Scene, PerspectiveCamera, Geometry, Material, Light, Mesh,
     SoftwareRenderer, OrbitControls, parseOBJ,
     registerGeometry, registerMaterial, registerLighting, registerBehavior,
     mount, use.
   ========================================================================== */
(() => {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  // ---- Config & Environment ----
  function readConfig() {
    const meta = document.querySelector('meta[name="ep-spatial-config"]');
    if (!meta || !meta.content) return {};
    try {
      const bin = atob(meta.content);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder("utf-8").decode(bytes));
    } catch {
      return {};
    }
  }

  const CONFIG = Object.assign({
    perspective: 1200,
    tiltMax: 10,
    depthScale: 1,
    ambient: true,
    nav3d: true,
    footer3d: true,
    scroll3d: true,
    glare: true,
    particleCount: 32,
    gridOpacity: 0.14,
    labels: {}
  }, readConfig());

  const LABELS = Object.assign({
    pauseMotion: "Pause",
    resumeMotion: "Rotate",
    resetView: "Reset",
    wireframe: "Wire",
    flipToBack: "Flip",
    flipToFront: "Front",
    materials: { metallic: "Metal", glass: "Glass", hologram: "Holo", clay: "Clay", toon: "Toon", "neon-wire": "Wire" }
  }, CONFIG.labels || {});

  const REDUCED_MOTION = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const IS_LOW_MODE = () => document.documentElement.getAttribute("data-ep-data-saver") === "low";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let activeDrags = 0;
  const mountedCleanups = new WeakMap();
  function registerMountedCleanup(element, cleanup) {
    disposeMounted(element);
    element.dataset.epSpatialMounted = "true";
    mountedCleanups.set(element, cleanup);
  }
  function disposeMounted(element) {
    const cleanup = mountedCleanups.get(element);
    if (!cleanup) return;
    mountedCleanups.delete(element);
    try { cleanup(); } catch (error) { console.warn("EdgePress spatial cleanup failed", error); }
    delete element.dataset.epSpatialMounted;
    delete element.dataset.epHydrated;
  }
  if (typeof MutationObserver !== "undefined" && document.documentElement) {
    new MutationObserver((records) => {
      for (const record of records) for (const removed of record.removedNodes) {
        if (removed.nodeType !== 1 || removed.isConnected) continue;
        if (removed.matches?.("[data-ep-spatial-mounted]")) disposeMounted(removed);
        for (const element of removed.querySelectorAll?.("[data-ep-spatial-mounted]") || []) disposeMounted(element);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  const horizon = document.querySelector(".ep-horizon");
  if (horizon) {
    const stage = horizon.parentElement;
    const clear = () => {
      horizon.style.removeProperty("--look-x");
      horizon.style.removeProperty("--look-y");
    };
    trackPointer(stage, e=>{
      const r=stage.getBoundingClientRect();
      horizon.style.setProperty("--look-x", (e.clientX-r.left)/r.width-.5);
      horizon.style.setProperty("--look-y", (e.clientY-r.top)/r.height-.5);
    });
    stage.addEventListener("pointerleave",clear);
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener?.("change",clear);
  }
  function hydrateSurfaces(root) {
    if (CONFIG.autoUpgradeTheme !== false) {
      const surfaces = [".ep-main .ep-block--entry", ".ep-main .ep-post[role=listitem]", ".ep-main .ep-card"];
      if (CONFIG.nav3d) surfaces.push(".ep-nav a", ".ep-header .ep-brand");
      if (CONFIG.footer3d) surfaces.push(".ep-footer-inner");
      root.querySelectorAll(surfaces.join(",")).forEach(el => {
        if (el.hasAttribute("data-ep-tilt") || el.closest("[data-ep-scene], [data-ep-carousel3d], [data-ep-cube3d]")) return;
        el.dataset.epTilt = "subtle";
        el.classList.add("ep-depth-surface");
      });
    }
    root.querySelectorAll("[data-ep-tilt]").forEach(hydrateTilt);
  }

  // One read/write per animation frame, regardless of device polling rate.
  function trackPointer(el, paint) {
    let pending = null, frame = 0;
    el.addEventListener("pointermove", e => {
      if (activeDrags || e.pointerType === "touch") return;
      pending = e;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        if (!activeDrags && pending && !REDUCED_MOTION() && !IS_LOW_MODE()) paint(pending);
        pending = null;
      });
    }, { passive: true });
    el.addEventListener("pointerleave", () => { pending = null; });
  }

  function hydrateTilt(el) {
    if (el.dataset.epTiltHydrated) return;
    el.dataset.epTiltHydrated = "1";
    const mode = el.getAttribute("data-ep-tilt");
    if (!mode || mode === "none" || REDUCED_MOTION()) return;
    const distance = el.matches(".ep-footer-inner") ? 1.3 : mode === "strong" ? CONFIG.tiltMax * 1.35 : mode === "subtle" ? CONFIG.tiltMax * 0.55 : CONFIG.tiltMax;

    trackPointer(el, (e) => {
      if (e.pointerType === "touch" || REDUCED_MOTION() || IS_LOW_MODE()) return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / Math.max(1, r.width);
      const py = (e.clientY - r.top) / Math.max(1, r.height);
      const rx = (py - .5) * distance * .6;
      const ry = (px - 0.5) * distance * .7;
      el.classList.add("is-tilting");
      el.style.setProperty("--ep-float-y", `${rx.toFixed(2)}px`);
      el.style.setProperty("--ep-float-x", `${ry.toFixed(2)}px`);
      if (CONFIG.glare) {
        el.style.setProperty("--ep-glare-x", `${(px * 100).toFixed(1)}%`);
        el.style.setProperty("--ep-glare-y", `${(py * 100).toFixed(1)}%`);
        el.style.setProperty("--ep-glare-opacity", "1");
      }
    });

    el.addEventListener("pointerleave", () => {
      el.classList.remove("is-tilting");
      el.style.setProperty("--ep-float-y", "0px");
      el.style.setProperty("--ep-float-x", "0px");
      el.style.setProperty("--ep-glare-opacity", "0");
    });
  }

  // ---- Scroll progress, navigation and layer displacement ----
  function initScrollDynamics() {
    if (REDUCED_MOTION()) return;
    if (!document.querySelector(".ep-scroll-depth-bar")) {
      const bar = document.createElement("div");
      bar.className = "ep-scroll-depth-bar";
      bar.setAttribute("aria-hidden", "true");
      document.body.prepend(bar);
    }

    const scrollEls = Array.from(document.querySelectorAll('[data-ep-scroll3d="true"]'));
    const headerEl = document.querySelector(".ep-header");
    let ticking = false;
    let prevY = window.scrollY;

    // Always reveal nav when user tabs into header or hovers near top edge
    if (headerEl) {
      headerEl.addEventListener("focusin", () => document.documentElement.classList.remove("ep-nav-hidden"));
    }
    window.addEventListener("pointermove", (e) => {
      if (e.clientY <= 36 && document.documentElement.classList.contains("ep-nav-hidden")) document.documentElement.classList.remove("ep-nav-hidden");
    }, { passive: true });

    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const dy = y - prevY;
      prevY = y;
      const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      document.documentElement.style.setProperty("--ep-scroll-progress", clamp(y / maxY, 0, 1).toFixed(4));
      document.documentElement.classList.toggle("ep-scrolled", y > 24);

      const menuOpen = headerEl && (headerEl.dataset.menuOpen === "true" || headerEl.querySelector("details[open]"));
      if (y <= 72 || menuOpen || headerEl?.matches(":focus-within") || REDUCED_MOTION() || IS_LOW_MODE()) {
        document.documentElement.classList.remove("ep-nav-hidden");
      } else if (dy > 8 && y > 110) {
        document.documentElement.classList.add("ep-nav-hidden");
      } else if (dy < -6) {
        document.documentElement.classList.remove("ep-nav-hidden");
      }

      if (CONFIG.scroll3d && !IS_LOW_MODE()) {
        const vh = window.innerHeight || 800;
        for (const el of scrollEls) {
          const r = el.getBoundingClientRect();
          const center = (r.top + r.height * 0.5 - vh * 0.5) / vh;
          const clamped = clamp(center, -1, 1);
          const ty = clamped * 10;
          const sc = 1 - Math.abs(clamped) * 0.02;
          el.style.setProperty("--ep-scroll-ty", `${ty.toFixed(1)}px`);
          el.style.setProperty("--ep-scroll-scale", sc.toFixed(4));
        }
      }
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    update();
  }

  // The build-time spatial profile keeps text-only routes free of the scene engine.
  if (typeof EP_SURFACES_ONLY !== "undefined" && EP_SURFACES_ONLY) {
    hydrateSurfaces(document);
    initScrollDynamics();
    return;
  }
  /* @illustration-start */
  // Existing cube and carousel markup shares a layered, swipeable reading deck.
  function hydrateDeck(root) {
    if(root.dataset.epHydrated) return;
    const viewport=root.querySelector(".ep-cube3d__stage,.ep-carousel3d__viewport");
    const items=[...root.querySelectorAll(".ep-cube3d__face,.ep-carousel3d__slide")];
    const buttons=[...root.querySelectorAll("[data-ep-carousel-dot],[data-ep-cube-face]")];
    if(!viewport || !items.length) return;
    root.dataset.epHydrated="1";
    let active=0, start;
    function select(index) {
      active=(index+items.length)%items.length;
      items.forEach((el,i)=>{
        let offset=(i-active+items.length)%items.length;
        if(offset>items.length/2) offset-=items.length;
        el.dataset.epActive=String(i===active);
        el.inert=i!==active;
        el.setAttribute("aria-hidden",String(i!==active));
        el.style.setProperty("--step",Math.sign(offset));
        el.style.setProperty("--away",Math.abs(offset));
        buttons[i]?.setAttribute("aria-current",String(i===active));
      });
    }
    buttons.forEach((btn,i)=>btn.addEventListener("click",()=>select(i)));
    root.querySelector("[data-ep-carousel-prev]")?.addEventListener("click",()=>select(active-1));
    root.querySelector("[data-ep-carousel-next]")?.addEventListener("click",()=>select(active+1));
    viewport.addEventListener("keydown",e=>{
      if(e.key!=="ArrowLeft" && e.key!=="ArrowRight") return;
      e.preventDefault();
      select(active+(e.key==="ArrowRight"?1:-1));
    });
    viewport.addEventListener("pointerdown",e=>{
      if(!e.isPrimary || e.button!==0 || e.target.closest("button,a,input,summary")) return;
      start=e.clientX;
      viewport.setPointerCapture(e.pointerId);
    });
    viewport.addEventListener("pointerup",e=>{
      if(start==null) return;
      const dx=e.clientX-start;
      start=null;
      if(Math.abs(dx)>24) select(active-Math.sign(dx));
      else {
        const r=viewport.getBoundingClientRect(), x=(e.clientX-r.left)/r.width;
        if(x<.2 || x>.8) select(active+(x<.2?-1:1));
      }
    });
    viewport.addEventListener("pointercancel",()=>{start=null;});
    select(0);
  }

  // ---- Scene depth and pointer parallax ----
  function hydrateScene(sceneEl) {
    if (sceneEl.dataset.epHydrated) return;
    sceneEl.dataset.epHydrated = "1";
    const stage = sceneEl.querySelector(".ep-scene__stage");
    const layers = Array.from(sceneEl.querySelectorAll(".ep-layer3d, .ep-block--layer3d"));
    if (!stage || REDUCED_MOTION() || sceneEl.querySelector(".ep-horizon")) return;

    trackPointer(sceneEl, (e) => {
      if (IS_LOW_MODE() || e.target.closest("button, a, input")) return;
      const r = sceneEl.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      const ny = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
      stage.classList.add("is-tracking");
      layers.forEach((layer) => {
        const z = parseFloat(layer.style.getPropertyValue("--ep-layer-z") || "24px");
        const factor = clamp(z / 48,-2,2) * 8 * CONFIG.depthScale;
        layer.style.setProperty("--ep-parallax-x", `${(nx * factor).toFixed(1)}px`);
        layer.style.setProperty("--ep-parallax-y", `${(ny * factor).toFixed(1)}px`);
      });
    });

    sceneEl.addEventListener("pointerleave", () => {
      stage.classList.remove("is-tracking");
      layers.forEach((layer) => {
        layer.style.setProperty("--ep-parallax-x", "0px");
        layer.style.setProperty("--ep-parallax-y", "0px");
      });
    });
  }

  // ---- Entrance IntersectionObserver ----
  function initMotionReveal() {
    const els = Array.from(document.querySelectorAll('[data-ep-motion]:not([data-ep-motion="none"])'));
    if (!els.length) return;
    if (REDUCED_MOTION() || typeof IntersectionObserver === "undefined") {
      els.forEach((el) => el.classList.add("is-inview"));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const delay = Number(entry.target.getAttribute("data-ep-motion-delay")) || 0;
          if (delay > 0) entry.target.style.transitionDelay = `${delay}ms`;
          entry.target.classList.add("is-inview");
          io.unobserve(entry.target);
        }
      }
    }, { threshold: 0.08, rootMargin: "0px 0px -4% 0px" });
    els.forEach((el) => io.observe(el));
  }

  if (typeof EP_PLANES_ONLY !== "undefined" && EP_PLANES_ONLY) {
    hydrateSurfaces(document);
    initScrollDynamics();
    initMotionReveal();
    document.querySelectorAll("[data-ep-scene]").forEach(hydrateScene);
    document.querySelectorAll("[data-ep-carousel3d],[data-ep-cube3d]").forEach(hydrateDeck);
    const illustrations = document.querySelectorAll('[data-ep-renderer="layers"]');
    if (illustrations.length) import(CONFIG.layers).then(({mount})=>{
      for (const figure of illustrations) {
        figure.dataset.epBackend="layers";
        mount(figure,figure.querySelector(".ep-object3d__viewport"),null,null,REDUCED_MOTION,IS_LOW_MODE);
      }
    }).catch(error=>console.warn("EdgePress layer interaction unavailable",error));
    return;
  }

  /* @illustration-end */
  /* @model-start */
  (() => {
  function announceSR(message) {
    if (!message) return;
    if (typeof window.EdgePressAnnounce === "function") {
      window.EdgePressAnnounce(message);
      return;
    }
    let live = document.getElementById("ep-sr-announcer");
    if (!live) {
      live = document.createElement("div");
      live.id = "ep-sr-announcer";
      live.className = "ep-sr-only";
      live.setAttribute("role", "status");
      live.setAttribute("aria-live", "polite");
      live.setAttribute("aria-atomic", "true");
      document.body.appendChild(live);
    }
    live.textContent = "";
    requestAnimationFrame(() => { live.textContent = String(message); });
  }

  // ---- Color Parsing Helpers ----
  function parseCssColor(str, fallback = [79, 91, 213]) {
    if (!str) return fallback;
    const s = String(str).trim();
    if (s.startsWith("#")) {
      const h = s.slice(1);
      if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
      if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const m = s.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return fallback;
  }

  function themeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      brand: parseCssColor(cs.getPropertyValue("--ep-color-brand"), [56, 61, 165]),
      accent: parseCssColor(cs.getPropertyValue("--ep-color-accent"), [14, 165, 233]),
      surface: parseCssColor(cs.getPropertyValue("--ep-color-surface"), [255, 255, 255]),
      text: parseCssColor(cs.getPropertyValue("--ep-color-text"), [24, 28, 42]),
      isDark: document.documentElement.dataset.theme === "dark" ||
        (document.documentElement.dataset.theme !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
    };
  }

  // ---- 3D Vector & Matrix Math (Three.js-style primitives) ----
  const Vec3 = {
    create(x = 0, y = 0, z = 0) { return [x, y, z]; },
    add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
      ];
    },
    len(a) { return Math.hypot(a[0], a[1], a[2]); },
    norm(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp(a, b, t) {
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  };

  function rotateEuler(v, rx, ry, rz) {
    let [x, y, z] = v;
    if (ry) {
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const nx = x * cy + z * sy;
      const nz = -x * sy + z * cy;
      x = nx; z = nz;
    }
    if (rx) {
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const ny = y * cx - z * sx;
      const nz = y * sx + z * cx;
      y = ny; z = nz;
    }
    if (rz) {
      const cz = Math.cos(rz), sz = Math.sin(rz);
      const nx = x * cz - y * sz;
      const ny = x * sz + y * cz;
      x = nx; y = ny;
    }
    return [x, y, z];
  }

  // ---- Core Scene Graph Classes ----
  class Geometry {
    constructor(vertices = [], faces = [], options = {}) {
      this.vertices = vertices; // array of [x,y,z]
      this.faces = faces;       // array of [i0, i1, i2, ...]
      this.dynamic = Boolean(options.dynamic);
      this.updateVertices = options.updateVertices || null;
      this.baseVertices = this.dynamic ? vertices.map((v) => v.slice()) : null;
      if (options.normalize !== false) this.normalize();
    }
    normalize() {
      if (!this.vertices.length) return this;
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (const v of this.vertices) {
        if (v[0] < minX) minX = v[0]; if (v[0] > maxX) maxX = v[0];
        if (v[1] < minY) minY = v[1]; if (v[1] > maxY) maxY = v[1];
        if (v[2] < minZ) minZ = v[2]; if (v[2] > maxZ) maxZ = v[2];
      }
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
      const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
      const s = 2.05 / span;
      for (let i = 0; i < this.vertices.length; i++) {
        const v = this.vertices[i];
        v[0] = (v[0] - cx) * s;
        v[1] = (v[1] - cy) * s;
        v[2] = (v[2] - cz) * s;
      }
      if (this.baseVertices) {
        this.baseVertices = this.vertices.map((v) => v.slice());
      }
      return this;
    }
  }

  class Material {
    constructor(opts = {}) {
      this.type = opts.type || "metallic";
      this.color = opts.color || null;
      this.accent = opts.accent || null;
      this.metalness = opts.metalness ?? 0.72;
      this.roughness = opts.roughness ?? 0.24;
      this.opacity = opts.opacity ?? 1;
      this.wireframe = Boolean(opts.wireframe);
      this.doubleSided = Boolean(opts.doubleSided);
      this.shade = typeof opts.shade === "function" ? opts.shade : null;
    }
  }

  class Light {
    constructor({ type = "directional", direction = [0.6, 0.8, 1], color = [255, 255, 255], intensity = 1 } = {}) {
      this.type = type;
      this.direction = Vec3.norm(direction);
      this.color = color;
      this.intensity = intensity;
    }
  }

  class Mesh {
    constructor(geometry, material = new Material()) {
      this.geometry = geometry;
      this.material = material;
      this.position = [0, 0, 0];
      this.rotation = [0, 0, 0];
      this.scale = [1, 1, 1];
      this.visible = true;
      this.userData = {};
      this.onUpdate = null;
    }
  }

  class PerspectiveCamera {
    constructor({ fov = 46, distance = 4.2, zoom = 1 } = {}) {
      this.fov = fov;
      this.distance = distance;
      this.zoom = zoom;
      this.rotation = [0.34, 0.52, 0];
    }
  }

  class Scene {
    constructor() {
      this.children = [];
      this.lights = [];
      this.depthTest = true;
    }
    add(...objs) {
      for (const o of objs) if (o && !this.children.includes(o)) this.children.push(o);
      return this;
    }
    remove(obj) {
      this.children = this.children.filter((c) => c !== obj);
      return this;
    }
    setLights(lights) {
      this.lights = lights;
      return this;
    }
  }

  // ---- Wavefront .OBJ Parser ----
  function parseOBJ(text) {
    const verts = [];
    const faces = [];
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const parts = line.split(/\s+/);
      if (parts[0] === "v" && parts.length >= 4) {
        verts.push([parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0]);
      } else if (parts[0] === "f" && parts.length >= 4) {
        const idx = parts.slice(1).map((tok) => {
          const i = parseInt(tok.split("/")[0], 10);
          return i < 0 ? verts.length + i : i - 1;
        }).filter((i) => i >= 0 && i < verts.length);
        for (let k = 1; k + 1 < idx.length; k++) {
          faces.push([idx[0], idx[k], idx[k + 1]]);
        }
      }
    }
    return new Geometry(verts, faces);
  }

  // ---- Extensible Registries (Geometries, Materials, Lightings, Behaviors) ----
  const geometryRegistry = new Map();
  const sceneRegistry = new Map();
  const materialRegistry = new Map();
  const lightingRegistry = new Map();
  const behaviorRegistry = new Map();

  // Three.js-style procedural primitive builders (un-normalized so parts compose in world units)
  const Primitives = {
    // Revolve a radial profile for pottery, rolled lips and tapered bases.
    lathe(profile, segments = 40) {
      const vertices = [], faces = [], normals = [];
      for (let i = 0; i <= segments; i++) {
        const angle = i * Math.PI * 2 / segments;
        for (const [radius, y] of profile) {
          const k = vertices.length;
          vertices.push([radius * Math.cos(angle), y, radius * Math.sin(angle)]);
          const index = k % profile.length;
          const prevPoint = profile[Math.max(0,index-1)], nextPoint = profile[Math.min(profile.length-1,index+1)];
          const dy = nextPoint[1]-prevPoint[1];
          normals.push(Vec3.norm([dy*Math.cos(angle),prevPoint[0]-nextPoint[0],dy*Math.sin(angle)]));
          if (i && k % profile.length) {
            const prev = k - profile.length;
            faces.push([prev - 1, prev, k], [prev - 1, k, k - 1]);
          }
        }
      }
      const result = new Geometry(vertices, faces, { normalize: false });
      result.normals = normals;
      return result;
    },
    handle(radius, thickness, segments = 22) {
      const vertices = [], faces = [];
      for (let i = 0; i <= segments; i++) {
        const a = Math.PI * (i / segments - .5);
        for (let j = 0; j <= 10; j++) {
          const b = j * Math.PI / 5;
          const r = radius + thickness * Math.cos(b);
          const k = vertices.length;
          vertices.push([r * Math.cos(a), r * Math.sin(a), thickness * Math.sin(b)]);
          if (i && j) faces.push([k - 12, k - 11, k], [k - 12, k, k - 1]);
        }
      }
      return new Geometry(vertices, faces, { normalize: false });
    },
    // A reusable, baked tabletop. Shadow centres and radii are fractions
    // of the local top face, measured from the far left corner.
    wood(color, shadows = []) {
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 320;
      const ctx = canvas.getContext("2d");
      const stain = ctx.createLinearGradient(0,0,512,320);
      stain.addColorStop(0,"rgb("+color.map(v=>v+24).join(",")+")");
      stain.addColorStop(1,"rgb("+color.join(",")+")");
      ctx.fillStyle=stain;
      ctx.fillRect(0,0,512,320);
      for (let i=0;i<156;i++) {
        const y = i*2.1;
        ctx.strokeStyle = i%3 ? "rgba(255,228,160,.105)" : "rgba(70,26,13,.13)";
        ctx.beginPath(); ctx.moveTo(0,y);
        ctx.bezierCurveTo(160,y+7*Math.sin(i*.44),240,y+10*Math.sin(i*.17),512,y+3*Math.cos(i));
        ctx.stroke();
      }
      for (const [x,y,rx,ry] of shadows) {
        ctx.save();
        ctx.translate(x*512,y*320);
        ctx.scale(rx*512,ry*320);
        const shade = ctx.createRadialGradient(0,0,0,0,0,1);
        shade.addColorStop(0,"rgba(42,20,16,.68)");
        shade.addColorStop(.55,"rgba(42,20,16,.41)");
        shade.addColorStop(1,"rgba(42,20,16,0)");
        ctx.fillStyle=shade;
        ctx.fillRect(-1,-1,2,2);
        ctx.restore();
      }
      return ctx.getImageData(0,0,512,320);
    },
    box(w = 1, h = 1, d = 1) {
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const v = [
        [-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd],
        [-hw, -hh, -hd], [hw, -hh, -hd], [hw, hh, -hd], [-hw, hh, -hd]
      ];
      const f = [
        [0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6],
        [4, 0, 3], [4, 3, 7], [1, 5, 6], [1, 6, 2],
        [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]
      ];
      return new Geometry(v, f, { normalize: false });
    },
    sphere(r = 0.5, lat = 8, lon = 12) {
      const v = [], f = [];
      for (let i = 0; i <= lat; i++) {
        const th = (i / lat) * Math.PI;
        for (let j = 0; j < lon; j++) {
          const ph = (j / lon) * Math.PI * 2;
          v.push([Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r]);
        }
      }
      for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
          const nj = (j + 1) % lon;
          const a = i * lon + j, b = i * lon + nj;
          const c = (i + 1) * lon + j, d = (i + 1) * lon + nj;
          if (i > 0) f.push([a, b, d]);
          if (i < lat - 1) f.push([a, d, c]);
        }
      }
      return new Geometry(v, f, { normalize: false });
    },
    cylinder(rt = 0.25, rb = 0.25, h = 1, seg = 10) {
      const hh = h * 0.5;
      const v = [[0, hh, 0], [0, -hh, 0]];
      const f = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        v.push([ca * rt, hh, sa * rt], [ca * rb, -hh, sa * rb]);
      }
      for (let i = 0; i < seg; i++) {
        const ni = (i + 1) % seg;
        const t0 = 2 + i * 2, b0 = 3 + i * 2, t1 = 2 + ni * 2, b1 = 3 + ni * 2;
        f.push([t0, b0, b1], [t0, b1, t1], [0, t1, t0], [1, b0, b1]);
      }
      const result = new Geometry(v, f, { normalize: false });
      result.normals = v.map((_,i) => {
        if (i<2) return null;
        const a = Math.floor((i-2)/2)*2*Math.PI/seg;
        return Vec3.norm([Math.cos(a),(rb-rt)/h,Math.sin(a)]);
      });
      return result;
    },
    // High-precision analytical 3D sphere (zero jagged polygon edges, silky radial specular + Fresnel rim)
    smoothSphere(r = 0.5) {
      const g = new Geometry([[0, 0, 0]], [], { normalize: false });
      g.kind = "sphere";
      g.radius = r;
      return g;
    },
    // Subdivided 3D box (eliminates painter's-algorithm Z-fighting on large surfaces like desks)
    boxGrid(w = 1, h = 1, d = 1, segX = 4, segZ = 3) {
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const v = [], f = [];
      const addPlane = (y, flip) => {
        const base = v.length;
        for (let ix = 0; ix <= segX; ix++) {
          for (let iz = 0; iz <= segZ; iz++) {
            v.push([-hw + (ix / segX) * w, y, -hd + (iz / segZ) * d]);
          }
        }
        const stride = segZ + 1;
        for (let ix = 0; ix < segX; ix++) {
          for (let iz = 0; iz < segZ; iz++) {
            const a = base + ix * stride + iz, b = base + (ix + 1) * stride + iz;
            const c = base + (ix + 1) * stride + iz + 1, dd = base + ix * stride + iz + 1;
            if (flip) f.push([a, b, c], [a, c, dd]);
            else f.push([a, c, b], [a, dd, c]);
          }
        }
      };
      addPlane(hh, false);
      addPlane(-hh, true);
      // 4 side rims
      const b = v.length;
      v.push([-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd],
             [-hw, -hh, -hd], [hw, -hh, -hd], [hw, hh, -hd], [-hw, hh, -hd]);
      f.push(
        [b+0, b+1, b+2], [b+0, b+2, b+3],
        [b+5, b+4, b+7], [b+5, b+7, b+6],
        [b+4, b+0, b+3], [b+4, b+3, b+7],
        [b+1, b+5, b+6], [b+1, b+6, b+2]
      );
      return new Geometry(v, f, { normalize: false });
    },
    // 3D-projected floating glyph / spark particle
    spark(text = "✦", size = 14) {
      const g = new Geometry([[0, 0, 0]], [], { normalize: false });
      g.kind = "spark";
      g.text = text;
      g.size = size;
      return g;
    }
  };

  function registerScene(name, builder) {
    const k = normalizeKey(name);
    if (k && typeof builder === "function") sceneRegistry.set(k, builder);
  }

  function normalizeKey(name) {
    return String(name || "").trim().replace(/^custom:/, "");
  }

  function registerGeometry(name, builder) {
    const k = normalizeKey(name);
    if (k && typeof builder === "function") geometryRegistry.set(k, builder);
  }

  function registerMaterial(name, def) {
    const k = normalizeKey(name);
    if (k && (typeof def === "function" || (def && typeof def === "object"))) {
      materialRegistry.set(k, def);
    }
  }

  function registerLighting(name, lightsOrFn) {
    const k = normalizeKey(name);
    if (k) lightingRegistry.set(k, lightsOrFn);
  }

  let EdgePress3D;
  function registerBehavior(name, attachFn) {
    const k = normalizeKey(name);
    if (k && typeof attachFn === "function") {
      behaviorRegistry.set(k, attachFn);
      // Immediately hydrate any matching elements already in DOM
      document.querySelectorAll(`[data-ep-behavior="${k}"]`).forEach((el) => {
        if (!el.dataset.epBehaviorBound) {
          el.dataset.epBehaviorBound = "1";
          try { attachFn(el, EdgePress3D); } catch {}
        }
      });
    }
  }

  if ((typeof EP_MASCOT_ONLY === "undefined" || !EP_MASCOT_ONLY) && (typeof EP_SOLID_ONLY === "undefined" || !EP_SOLID_ONLY)) {
  // ---- 10 Built-in Procedural Geometries ----
  registerGeometry("icosahedron", () => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const f = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];
    return new Geometry(v, f);
  });

  registerGeometry("cube", () => {
    const v = [
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]
    ];
    const f = [
      [0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6],
      [4, 0, 3], [4, 3, 7], [1, 5, 6], [1, 6, 2],
      [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]
    ];
    return new Geometry(v, f);
  });

  registerGeometry("crystal", () => {
    const v = [[0, 1.55, 0], [0, -1.55, 0]];
    const sides = 7;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      v.push([Math.cos(a) * 0.92, 0.12, Math.sin(a) * 0.92]);
    }
    const f = [];
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      f.push([0, 2 + n, 2 + i], [1, 2 + i, 2 + n]);
    }
    return new Geometry(v, f);
  });

  registerGeometry("sphere", () => {
    const lat = 14, lon = 20;
    const v = [], f = [];
    for (let i = 0; i <= lat; i++) {
      const th = (i / lat) * Math.PI;
      for (let j = 0; j < lon; j++) {
        const ph = (j / lon) * Math.PI * 2;
        v.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]);
      }
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const nj = (j + 1) % lon;
        const a = i * lon + j, b = i * lon + nj;
        const c = (i + 1) * lon + j, d = (i + 1) * lon + nj;
        if (i > 0) f.push([a, b, d]);
        if (i < lat - 1) f.push([a, d, c]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("torus", () => {
    const R = 1.0, r = 0.38, segU = 26, segV = 12;
    const v = [], f = [];
    for (let i = 0; i < segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j < segV; j++) {
        const vv = (j / segV) * Math.PI * 2;
        const cv = Math.cos(vv), sv = Math.sin(vv);
        v.push([(R + r * cv) * cu, r * sv, (R + r * cv) * su]);
      }
    }
    for (let i = 0; i < segU; i++) {
      const ni = (i + 1) % segU;
      for (let j = 0; j < segV; j++) {
        const nj = (j + 1) % segV;
        const a = i * segV + j, b = ni * segV + j, c = ni * segV + nj, d = i * segV + nj;
        f.push([a, b, c], [a, c, d]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("torus-knot", () => {
    const p = 2, q = 3, segU = 64, segV = 9, tube = 0.24;
    const v = [], f = [];
    const pointAt = (t) => {
      const r = Math.cos(q * t) + 2.0;
      return [r * Math.cos(p * t) * 0.45, Math.sin(q * t) * 0.55, r * Math.sin(p * t) * 0.45];
    };
    for (let i = 0; i < segU; i++) {
      const t = (i / segU) * Math.PI * 2;
      const c = pointAt(t);
      const next = pointAt(t + 0.01);
      const T = Vec3.norm(Vec3.sub(next, c));
      const up = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const N = Vec3.norm(Vec3.cross(T, up));
      const B = Vec3.cross(T, N);
      for (let j = 0; j < segV; j++) {
        const a = (j / segV) * Math.PI * 2;
        const ca = Math.cos(a) * tube, sa = Math.sin(a) * tube;
        v.push([
          c[0] + N[0] * ca + B[0] * sa,
          c[1] + N[1] * ca + B[1] * sa,
          c[2] + N[2] * ca + B[2] * sa
        ]);
      }
    }
    for (let i = 0; i < segU; i++) {
      const ni = (i + 1) % segU;
      for (let j = 0; j < segV; j++) {
        const nj = (j + 1) % segV;
        const a = i * segV + j, b = ni * segV + j, c = ni * segV + nj, d = i * segV + nj;
        f.push([a, b, c], [a, c, d]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("mobius", () => {
    const segU = 44, segV = 6;
    const v = [], f = [];
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      for (let j = 0; j <= segV; j++) {
        const w = ((j / segV) - 0.5) * 0.72;
        const r = 1.0 + w * Math.cos(u * 0.5);
        v.push([r * Math.cos(u), w * Math.sin(u * 0.5), r * Math.sin(u)]);
      }
    }
    const stride = segV + 1;
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < segV; j++) {
        const a = i * stride + j, b = (i + 1) * stride + j;
        const c = (i + 1) * stride + j + 1, d = i * stride + j + 1;
        f.push([a, b, c], [a, c, d], [a, c, b], [a, d, c]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("helix", () => {
    const segU = 54, segV = 7, tube = 0.14;
    const v = [], f = [];
    const pt = (u, phase) => [Math.cos(u + phase) * 0.68, (u / (Math.PI * 4) - 0.5) * 2.2, Math.sin(u + phase) * 0.68];
    for (let strand = 0; strand < 2; strand++) {
      const phase = strand * Math.PI;
      const base = v.length;
      for (let i = 0; i <= segU; i++) {
        const u = (i / segU) * Math.PI * 4;
        const c = pt(u, phase);
        const nxt = pt(u + 0.02, phase);
        const T = Vec3.norm(Vec3.sub(nxt, c));
        const N = Vec3.norm(Vec3.cross(T, [0, 1, 0]));
        const B = Vec3.cross(T, N);
        for (let j = 0; j < segV; j++) {
          const a = (j / segV) * Math.PI * 2;
          v.push([
            c[0] + (N[0] * Math.cos(a) + B[0] * Math.sin(a)) * tube,
            c[1] + (N[1] * Math.cos(a) + B[1] * Math.sin(a)) * tube,
            c[2] + (N[2] * Math.cos(a) + B[2] * Math.sin(a)) * tube
          ]);
        }
      }
      for (let i = 0; i < segU; i++) {
        for (let j = 0; j < segV; j++) {
          const nj = (j + 1) % segV;
          const a = base + i * segV + j, b = base + (i + 1) * segV + j;
          const c = base + (i + 1) * segV + nj, d = base + i * segV + nj;
          f.push([a, b, c], [a, c, d]);
        }
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("grid-wave", () => {
    const N = 14;
    const v = [], f = [];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const x = (i / N - 0.5) * 2.2;
        const z = (j / N - 0.5) * 2.2;
        const y = Math.sin(x * 2.6) * Math.cos(z * 2.6) * 0.28;
        v.push([x, y, z]);
      }
    }
    const s = N + 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const a = i * s + j, b = (i + 1) * s + j, c = (i + 1) * s + j + 1, d = i * s + j + 1;
        f.push([a, b, c], [a, c, d], [a, c, b], [a, d, c]);
      }
    }
    return new Geometry(v, f, {
      dynamic: true,
      updateVertices(verts, base, t) {
        for (let i = 0; i < verts.length; i++) {
          const bx = base[i][0], bz = base[i][2];
          verts[i][1] = Math.sin(bx * 2.7 + t * 1.9) * Math.cos(bz * 2.5 - t * 1.3) * 0.3;
        }
      }
    });
  });

  registerGeometry("orbit-rings", () => {
    const v = [], f = [];
    const addRing = (R, r, rx, rz) => {
      const base = v.length, segU = 28, segV = 7;
      for (let i = 0; i < segU; i++) {
        const u = (i / segU) * Math.PI * 2;
        for (let j = 0; j < segV; j++) {
          const vv = (j / segV) * Math.PI * 2;
          const p = [(R + r * Math.cos(vv)) * Math.cos(u), r * Math.sin(vv), (R + r * Math.cos(vv)) * Math.sin(u)];
          v.push(rotateEuler(p, rx, 0, rz));
        }
      }
      for (let i = 0; i < segU; i++) {
        const ni = (i + 1) % segU;
        for (let j = 0; j < segV; j++) {
          const nj = (j + 1) % segV;
          const a = base + i * segV + j, b = base + ni * segV + j, c = base + ni * segV + nj, d = base + i * segV + nj;
          f.push([a, b, c], [a, c, d]);
        }
      }
    };
    addRing(1.05, 0.08, 0.25, 0.15);
    addRing(0.76, 0.075, -0.75, 0.8);
    addRing(0.46, 0.07, 1.15, -0.5);
    return new Geometry(v, f);
  });

  }

  // ---- Built-in Light Rigs ----
  registerLighting("studio", () => [
    new Light({ type: "directional", direction: [0.65, 0.78, 0.85], color: [255, 252, 248], intensity: 1.05 }),
    new Light({ type: "directional", direction: [-0.8, 0.25, 0.4], color: [168, 198, 255], intensity: 0.48 }),
    new Light({ type: "rim", direction: [0.1, -0.5, -0.9], color: [210, 224, 255], intensity: 0.55 })
  ]);
  registerLighting("neon", () => [
    new Light({ type: "directional", direction: [0.8, 0.6, 0.7], color: [56, 232, 255], intensity: 1.15 }),
    new Light({ type: "directional", direction: [-0.85, -0.35, 0.5], color: [244, 114, 182], intensity: 0.85 }),
    new Light({ type: "rim", direction: [0, 0.9, -0.6], color: [167, 139, 250], intensity: 0.7 })
  ]);
  registerLighting("sunset", () => [
    new Light({ type: "directional", direction: [0.85, 0.55, 0.65], color: [255, 178, 110], intensity: 1.15 }),
    new Light({ type: "directional", direction: [-0.7, 0.2, 0.5], color: [147, 112, 219], intensity: 0.55 }),
    new Light({ type: "rim", direction: [0, -0.6, -0.8], color: [255, 110, 130], intensity: 0.55 })
  ]);
  registerLighting("arctic", () => [
    new Light({ type: "directional", direction: [0.5, 0.9, 0.75], color: [232, 248, 255], intensity: 1.1 }),
    new Light({ type: "directional", direction: [-0.7, 0.4, 0.5], color: [125, 211, 252], intensity: 0.65 }),
    new Light({ type: "rim", direction: [0.2, -0.4, -0.9], color: [186, 230, 253], intensity: 0.55 })
  ]);
  registerLighting("dramatic", () => [
    new Light({ type: "directional", direction: [0.9, 0.85, 0.55], color: [255, 245, 230], intensity: 1.3 }),
    new Light({ type: "rim", direction: [-0.8, -0.3, -0.7], color: [99, 102, 241], intensity: 0.8 })
  ]);

  // ---- Pure Canvas 2D Software 3D Rasterizer (ZERO WebGL2) ----
  // Depth-buffered pass for solid scenes. Reciprocal camera distance is
  // linear in screen space, including when two surfaces cross in one face.
  class DepthPass {
    constructor(ctx) {
      this.ctx = ctx;
      this.ball = Primitives.sphere(1, 16, 24);
      this.smallBall = Primitives.sphere(1, 9, 14);
    }

    // Bounds of animated pixels, including their previous locations.
    include(left,top,right,bottom) {
      if (!this.tracking) return;
      this.minX = Math.min(this.minX,left);
      this.minY = Math.min(this.minY,top);
      this.maxX = Math.max(this.maxX,right);
      this.maxY = Math.max(this.maxY,bottom);
    }

    // Intersect camera rays with the rotated ellipsoid. The same depth and
    // hit buffers serve the triangle pass (glasses, props) and curved parts.
    ellipsoid(center, size, rotate, camera, focal, base, gloss) {
      const { width, height, data } = this.image;
      const [x,y,z] = center;
      const depth = camera.distance - z;
      const axes = [[1,0,0],[0,1,0],[0,0,1]].map(rotate);
      const extent = j => Math.sqrt(axes.reduce((sum, v, i) => sum + (v[j]*size[i])**2, 0));
      const ez = extent(2);
      if (depth <= ez || Math.min(...size) <= 0) return;
      const rx = (extent(0) + Math.abs(x)*ez/depth)*focal/(depth-ez);
      const ry = (extent(1) + Math.abs(y)*ez/depth)*focal/(depth-ez);
      const ox = width*.5, oy = height*.49;
      const px = ox + focal*x/depth, py = oy - focal*y/depth;
      const left = Math.max(0,Math.floor(px-rx)), right = Math.min(width-1,Math.ceil(px+rx));
      const top = Math.max(0,Math.floor(py-ry)), bottom = Math.min(height-1,Math.ceil(py+ry));
      this.include(left,top,right,bottom);
      // Q = R diag(1/r²) Rᵀ, with camera-space centre (x, y, -depth).
      const q = (j,k) => axes.reduce((sum,v,i) => sum + v[j]*v[k]/(size[i]*size[i]), 0);
      const a=q(0,0), b=q(0,1), c=q(0,2), d=q(1,1), e=q(1,2), f=q(2,2);
      const u=a*x+b*y-c*depth, v=b*x+d*y-e*depth, w=c*x+e*y-f*depth;
      const C=x*u+y*v-depth*w-1;
      for (let row=top; row<=bottom; row++) {
        const Y=(oy-row)/focal;
        let i=row*width+left;
        for (let col=left; col<=right; col++,i++) {
          const X=(col-ox)/focal;
          const h=a*X+b*Y-c, j=b*X+d*Y-e, k=c*X+e*Y-f;
          const B=X*u+Y*v-w, delta=B*B-C*(X*h+Y*j-k);
          if (delta < 0) continue;
          const inv=(B+Math.sqrt(delta))/C;
          if (inv <= this.z[i]) continue;
          this.z[i]=inv;
          if (this.hits) this.hits[i]=this.region;
          let nx=h-u*inv, ny=j-v*inv, nz=k-w*inv;
          const len=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
          nx*=len; ny*=len; nz*=len;
          const key=Math.max(0,-.48*nx+.68*ny+.55*nz);
          const fill=Math.max(0,.81*nx+.25*ny+.52*nz);
          const rim=1-Math.max(0,nz);
          const light=.49+.51*key+.17*fill+.08*ny;
          let highlight=Math.max(0,-.28*nx+.39*ny+.876*nz);
          highlight*=highlight; highlight*=highlight; highlight*=highlight; highlight*=highlight;
          const shine=gloss ? 95*highlight*highlight*highlight : 13*highlight;
          const edge=rim*rim*(22+17*ny);
          const o=i*4;
          data[o]=base[0]*light+shine+edge;
          data[o+1]=base[1]*light+shine+edge*.9;
          data[o+2]=base[2]*light+shine+edge*.85+6*fill;
          data[o+3]=this.alpha;
        }
      }
    }

    triangle(a, b, c, flat, texture) {
      const width = this.image.width;
      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
      const right = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
      const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
      const bottom = Math.min(this.image.height - 1, Math.floor(Math.max(a.y, b.y, c.y)));
      const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-7 || right < left || bottom < top) return;
      this.include(left,top,right,bottom);
      const du = ey / det, dv = -dy / det;
      const pixels = this.image.data;
      for (let y = top; y <= bottom; y++) {
        let u = (left - a.x) * du - (y - a.y) * ex / det;
        let v = (left - a.x) * dv + (y - a.y) * dx / det;
        let i = y * width + left;
        for (let x = left; x <= right; x++, i++, u += du, v += dv) {
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const q = w * a.q + u * b.q + v * c.q;
          if (q <= this.z[i]) continue;
          this.z[i] = q;
          if (this.hits) this.hits[i] = this.region;
          const k = i * 4;
          if (texture) {
            // Perspective-correct UVs share the mesh depth and picking tests.
            const s = w*a.q/q, t = u*b.q/q, r = 1-s-t;
            const U = s*a.u + t*b.u + r*c.u, V = s*a.v + t*b.v + r*c.v;
            const tx = clamp(Math.floor((this.diffuse ? U-Math.floor(U) : U)*texture.width), 0, texture.width-1);
            const ty = clamp(Math.floor((this.diffuse ? V-Math.floor(V) : V)*texture.height), 0, texture.height-1);
            const offset = (ty*texture.width+tx)*4;
            if (this.screenMap) {
              const map = this.screenMap;
              map.target[map.count] = i;
              map.source[map.count++] = offset >>> 2;
            }
            pixels[k] = texture.data[offset];
            pixels[k+1] = texture.data[offset+1];
            pixels[k+2] = texture.data[offset+2];
            if (this.diffuse && flat) {
              for (let j=0;j<3;j++) pixels[k+j] *= flat[j]/255;
            }
          } else if (flat) {
            pixels[k] = flat[0]; pixels[k + 1] = flat[1]; pixels[k + 2] = flat[2];
          } else {
            const s = w * a.q / q, t = u * b.q / q, r = 1 - s - t;
            for (let j = 0; j < 3; j++) pixels[k + j] = s * a.rgb[j] + t * b.rgb[j] + r * c.rgb[j];
          }
          pixels[k + 3] = this.alpha;
        }
      }
    }

    draw(scene, camera, time, theme) {
      const ctx = this.ctx;
      const { width, height } = ctx.canvas;
      if (this.image?.width !== width || this.image.height !== height) {
        this.image = ctx.createImageData(width, height);
        this.z = new Float32Array(width * height);
        this.hits = null;
        this.backplate = null;
      }

      if (scene.pickRegions) {
        this.hits ??= new Uint8Array(width * height);
      } else this.hits = null;
      const focal = Math.min(width, height) * .68 * camera.zoom;
      const lights = scene.lights.length ? scene.lights : lightingRegistry.get("studio")();
      const halves = lights.map(light => Vec3.norm(Vec3.add(light.direction, [0, 0, 1])));
      const sparks = [];
      // A stable view can reuse static geometry, including its depth. Always
      // redraw moving parts against that depth so occluded objects stay hidden.
      const cache = scene.movingParts && !this.interacting;
      if (!cache) this.backplate = null;
      const screen = scene.liveScreen?.userData.frontTexture;
      const view = cache && [camera.distance, camera.zoom, ...camera.rotation, screen?.width, screen?.height].join(",");
      const reuse = cache && this.backplate?.view === view && this.backplate.scene === scene && Boolean(this.hits) === Boolean(this.backplate.hits);
      let parts = scene.children;
      this.tracking = reuse;
      this.minX = width; this.minY = height;
      this.maxX = this.maxY = -1;
      const previous = this.dirty;
      if (reuse) {
        // Restore only rows touched by the last moving parts. Static pixels
        // and depth values elsewhere are already correct.
        if (previous) {
          const first = previous[1]*width, end = (previous[3]+1)*width;
          this.image.data.set(this.backplate.color.subarray(first*4,end*4),first*4);
          this.z.set(this.backplate.depth.subarray(first,end),first);
          if (this.hits) this.hits.set(this.backplate.hits.subarray(first,end),first);
        }
        // A stationary opaque screen only changes texels. Reuse the projected
        // pixel coordinates until the camera or viewport changes.
        const map = this.backplate.screen;
        if (map) {
          const tex = scene.liveScreen.userData.frontTexture;
          const src = new Uint32Array(tex.data.buffer,tex.data.byteOffset,tex.width*tex.height);
          const dst = new Uint32Array(this.image.data.buffer);
          for (let n=0;n<map.count;n++) dst[map.target[n]] = src[map.source[n]];
          this.include(...map.bounds);
        }
        parts = scene.movingParts;
      } else {
        this.image.data.fill(0);
        this.z.fill(0);
        this.hits?.fill(0);
        if (cache) parts = [...scene.fixedParts, ...scene.movingParts];
      }
      for (const mesh of parts) {
        if (cache && !reuse && mesh === scene.movingParts[0]) {
          this.backplate ??= { color: new Uint8ClampedArray(this.image.data.length), depth: new Float32Array(this.z.length) };
          this.backplate.color.set(this.image.data);
          this.backplate.depth.set(this.z);
          if (this.hits) {
            this.backplate.hits ??= new Uint8Array(this.hits.length);
            this.backplate.hits.set(this.hits);
          } else this.backplate.hits = null;
          this.backplate.view = view;
          this.backplate.scene = scene;
          this.backplate.screen = this.screenMap;
          this.screenMap = null;
          this.tracking = true;
          if (this.backplate.screen) this.include(...this.backplate.screen.bounds);
        }
        if (!mesh.visible || !mesh.geometry || mesh.material.opacity <= 0) continue;
        const { geometry, material, position, rotation, scale } = mesh;
        this.region = mesh.userData.region || 0;
        const sphere = geometry.kind === "sphere";
        const geo = sphere ? (geometry.radius < .13 || this.interacting ? this.smallBall : this.ball) : geometry;
        const size = sphere ? scale.map(n => n * geometry.radius) : scale;
        const base = material.color || theme.brand;
        this.alpha = Math.round(255 * clamp(material.opacity, 0, 1));
        const rotate = v => rotateEuler(rotateEuler(rotateEuler(v, ...rotation), 0, mesh.userData.yaw || 0, 0), ...camera.rotation);
        const center = rotateEuler(position, ...camera.rotation);
        if (sphere && scene.analyticCurves && material.type !== "emissive") {
          this.ellipsoid(center, size, rotate, camera, focal, base, material.roughness < .35);
          continue;
        }
        const shade = n => {
          if (material.type === "emissive") return base;
          const rgb = base.map(v => .42 * v);
          for (let l = 0; l < lights.length; l++) {
            const light = lights[l];
            const diffuse = Math.max(0, Vec3.dot(n, light.direction));
            const half = halves[l];
            const spec = Math.pow(Math.max(0, Vec3.dot(n, half)), 8 + 52 * (1 - material.roughness));
            for (let j = 0; j < 3; j++) {
              rgb[j] += light.intensity * ((.74 + .26 * light.color[j] / 255) * base[j] * diffuse * .74 +
                light.color[j] * spec * (material.type === "metallic" ? .42 : .13));
            }
          }
          return rgb;
        };
        if (geo.dynamic) geo.updateVertices?.(geo.vertices, geo.baseVertices, time);
        const points = geo.vertices.map((v,index) => {
          const pos = Vec3.add(center, rotate([v[0] * size[0], v[1] * size[1], v[2] * size[2]]));
          const q = 1 / (camera.distance - pos[2]);
          const normal = sphere ? v : geo.normals?.[index];
          const rgb = normal ? shade(Vec3.norm(rotate(normal.map((n,i)=>n/Math.max(.0001,size[i]))))) : null;
          return { x: width * .5 + pos[0] * focal * q, y: height * .49 - pos[1] * focal * q, pos, q, rgb };
        });
        const texture = mesh.userData.frontTexture;
        this.diffuse = mesh.userData.diffuseMap;
        if (this.diffuse) {
          for (let i=0;i<points.length;i++) [points[i].u,points[i].v] = geo.uv[i];
        }
        const topMap = mesh.userData.topTexture;
        if (topMap) {
          for (const index of [3,2,6,7]) {
            points[index].u = index===2 || index===6 ? 1 : 0;
            points[index].v = index<4 ? 1 : 0;
          }
        }
        if (texture) {
          if (cache && !reuse && mesh === scene.liveScreen) {
            const front = points.slice(0,4);
            const xs = front.map(p=>p.x), ys = front.map(p=>p.y);
            const bounds = [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
            const count = Math.min(width*height, (Math.ceil(bounds[2]-bounds[0])+2)*(Math.ceil(bounds[3]-bounds[1])+2));
            this.screenMap = { target:new Uint32Array(count), source:new Uint32Array(count), count:0, bounds };
          }
          // First four vertices of Primitives.box form the front panel.
          for (let i=0; i<4; i++) {
            points[i].u = i === 1 || i === 2 ? 1 : 0;
            points[i].v = i < 2 ? 1 : 0;
          }
        }
        if (geometry.kind === "spark") {
          const {x,y,q} = points[0];
          const pad = Math.max(14,geometry.size*focal*q/120);
          this.include(x-pad,y-pad,x+pad,y+pad);
          sparks.push({ point: points[0], geometry, material, base });
          continue;
        }
        for (const [i, j, k] of geo.faces) {
          const a = points[i], b = points[j], c = points[k];
          if (!a || !b || !c || Math.min(a.q, b.q, c.q) <= 0 || Math.max(a.q, b.q, c.q) > 10) continue;
          let flat = null;
          if (!a.rgb || !b.rgb || !c.rgb) {
            const n = Vec3.norm(Vec3.cross(Vec3.sub(b.pos, a.pos), Vec3.sub(c.pos, a.pos)));
            const facing = n[2] / a.q - n[0] * a.pos[0] - n[1] * a.pos[1];
            flat = shade(facing < 0 ? Vec3.scale(n, -1) : n);
          }
          const front = texture && i<4 && j<4 && k<4;
          const top = topMap && i===3 && (k===6 || k===7);
          if (front && Vec3.dot(rotate([0,0,1]),Vec3.sub([0,0,camera.distance],center))<=0) continue;
          this.triangle(a,b,c,flat,front ? texture : top ? topMap : this.diffuse);
        }
      }
      const bounds = () => this.minX <= this.maxX && this.minY <= this.maxY
        ? [clamp(Math.floor(this.minX),0,width-1),clamp(Math.floor(this.minY),0,height-1),
          clamp(Math.ceil(this.maxX),0,width-1),clamp(Math.ceil(this.maxY),0,height-1)] : null;
      this.dirty = bounds();
      if (reuse && previous) this.include(...previous);
      const rect = reuse && bounds();
      this.clipped = false;
      if (rect && ctx.clip) {
        const [x,y,right,bottom] = rect;
        ctx.putImageData(this.image,0,0,x,y,right-x+1,bottom-y+1);
        ctx.save();
        ctx.resetTransform();
        ctx.beginPath();
        ctx.rect(x,y,right-x+1,bottom-y+1);
        ctx.clip();
        this.clipped = true;
      } else ctx.putImageData(this.image, 0, 0);
      ctx.save();
      ctx.resetTransform();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const { point, geometry, material, base } of sparks) {
        const { x, y, q } = point;
        if (q <= 0 || q < this.z[Math.round(y) * width + Math.round(x)]) continue;
        ctx.font = "600 " + Math.max(10, geometry.size * focal * q / 145) + "px monospace";
        ctx.globalAlpha = clamp(material.opacity, 0, 1);
        ctx.fillStyle = "rgb(" + base.join(",") + ")";
        if (geometry.text === "steam") {
          const r = Math.max(4, geometry.size*focal*q/340);
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = Math.max(1,r*.24);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x,y+r);
          ctx.bezierCurveTo(x-r,y+r*.28,x+r,y-r*.28,x,y-r);
          ctx.stroke();
        } else ctx.fillText(geometry.text, x, y);
      }
      ctx.restore();
    }
  }

  class SoftwareRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.width = 0;
      this.height = 300;
      this.groundShadow = opts.groundShadow !== false;
      this.resize();
    }

    resize() {
      const rect = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
      const w = Math.max(120, Math.round(rect.width || 320));
      const h = Math.max(120, Math.round(rect.height || 300));
      const quality = this.interacting ? 1.15 : 2;
      const ratio = this.depthPass ? Math.min(quality, Math.sqrt((this.interacting ? 310000 : 760000) / (w * h))) : Math.min(window.devicePixelRatio || 1, 1.5);
      if (w !== this.width || h !== this.height || this.dpr !== ratio) {
        this.dpr = ratio;
        this.width = w;
        this.height = h;
        this.canvas.width = Math.round(w * this.dpr);
        this.canvas.height = Math.round(h * this.dpr);
      }
    }

    render(scene, camera, time = 0) {
      const ctx = this.ctx;
      if (!ctx) return;
      const solid = scene.depthTest && scene.children.every(m =>
        m.geometry?.kind === "spark" || (m.material && !m.material.wireframe && !m.material.shade &&
          !materialRegistry.has(normalizeKey(m.material.type)) && ["clay", "metallic", "emissive"].includes(m.material.type)));
      if (solid) this.depthPass ??= new DepthPass(ctx);
      this.resize();
      const W = this.width, H = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (!solid) ctx.clearRect(0, 0, W, H);

      const tc = themeColors();
      const cx = W * 0.5, cy = H * 0.49;
      const focal = Math.min(W, H) * 0.68 * (camera.zoom || 1);
      const camDist = camera.distance || 4.2;

      if (solid) {
        this.depthPass.interacting = this.interacting;
        this.depthPass.draw(scene, camera, time, tc);
        if (this.depthPass.clipped) ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
        ctx.globalCompositeOperation = "destination-over";
      }
      // Soft ambient ground shadow ellipse
      if (this.groundShadow) {
        const shY = cy + Math.min(W, H) * 0.34;
        const shRx = Math.min(W, H) * 0.25 * (camera.zoom || 1);
        const shRy = shRx * 0.24;
        const grad = ctx.createRadialGradient(cx, shY, 2, cx, shY, shRx);
        const alpha = tc.isDark ? 0.36 : 0.16;
        grad.addColorStop(0, `rgba(${tc.brand[0]},${tc.brand[1]},${tc.brand[2]},${alpha})`);
        grad.addColorStop(0.55, `rgba(${tc.text[0]},${tc.text[1]},${tc.text[2]},${alpha * 0.45})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, shY, shRx, shRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (solid) {
        ctx.globalCompositeOperation = "source-over";
        if (this.depthPass.clipped) ctx.restore();
        return;
      }
      if ((typeof EP_MASCOT_ONLY !== "undefined" && EP_MASCOT_ONLY) || (typeof EP_SOLID_ONLY !== "undefined" && EP_SOLID_ONLY)) return;
      const lights = scene.lights && scene.lights.length ? scene.lights : lightingRegistry.get("studio")();
      const triangles = [];

      for (const mesh of scene.children) {
        if (!mesh.visible || !mesh.geometry) continue;
        const geo = mesh.geometry;
        if (geo.dynamic && typeof geo.updateVertices === "function") {
          geo.updateVertices(geo.vertices, geo.baseVertices, time);
        }
        const mat = mesh.material || new Material();
        const matType = normalizeKey(mat.type);
        const baseCol = mat.color || tc.brand;
        const accentCol = mat.accent || tc.accent;
        const crx = camera.rotation[0] || 0, cry = camera.rotation[1] || 0, crz = camera.rotation[2] || 0;
        const sx = mesh.scale[0] ?? 1, sy = mesh.scale[1] ?? 1, sz = mesh.scale[2] ?? 1;
        const px = mesh.position[0] || 0, py = mesh.position[1] || 0, pz = mesh.position[2] || 0;

        // Analytical high-precision 3D smoothSphere & 3D spark particles (zero jagged edges!)
        if (geo.kind === "sphere" || geo.kind === "spark") {
          const camPos = rotateEuler([px, py, pz], crx, cry, crz);
          const zCam = camDist - camPos[2];
          if (zCam <= 0.35) continue;
          const persp = focal / zCam;
          const sx2d = cx + camPos[0] * persp;
          const sy2d = cy - camPos[1] * persp;
          if (geo.kind === "spark") {
            triangles.push({
              kind: "spark", x: sx2d, y: sy2d, depth: zCam,
              text: geo.text, size: geo.size * clamp(persp / 190, 0.55, 1.8),
              color: baseCol, opacity: mat.opacity ?? 1
            });
          } else {
            if (mesh.userData && mesh.userData.faceNormal) {
              const fn = rotateEuler(mesh.userData.faceNormal, crx, cry, crz);
              if (fn[2] < -0.08) continue;
            }
            const rx2d = geo.radius * sx * persp;
            const ry2d = geo.radius * sy * persp;
            const bias = (mesh.userData && Number(mesh.userData.depthBias)) || 0;
            triangles.push({
              kind: "sphere", x: sx2d, y: sy2d, rx: rx2d, ry: ry2d, depth: zCam - bias,
              mat, matType, baseCol, accentCol, tc, time
            });
          }
          continue;
        }
        const customDef = materialRegistry.get(matType);
        const mrx = mesh.rotation[0] || 0, mry = mesh.rotation[1] || 0, mrz = mesh.rotation[2] || 0;

        const transformed = new Array(geo.vertices.length);
        const projected = new Array(geo.vertices.length);

        for (let i = 0; i < geo.vertices.length; i++) {
          const v = geo.vertices[i];
          const local = rotateEuler(rotateEuler([v[0] * sx, v[1] * sy, v[2] * sz], mrx, mry, mrz), 0, mesh.userData.yaw || 0, 0);
          const world = [local[0] + px, local[1] + py, local[2] + pz];
          const cam = rotateEuler(world, crx, cry, crz);
          const wx = cam[0], wy = cam[1], wz = cam[2];
          transformed[i] = [wx, wy, wz];
          const zCam = camDist - wz;
          const persp = focal / Math.max(0.65, zCam);
          projected[i] = [cx + wx * persp, cy - wy * persp, zCam];
        }

        const isTranslucent = matType === "glass" || matType === "hologram" || matType === "neon-wire" || mat.wireframe;

        for (let fi = 0; fi < geo.faces.length; fi++) {
          const face = geo.faces[fi];
          const a = transformed[face[0]], b = transformed[face[1]], c = transformed[face[2]];
          if (!a || !b || !c) continue;
          const ab = Vec3.sub(b, a), ac = Vec3.sub(c, a);
          const n = Vec3.norm(Vec3.cross(ab, ac));
          const viewDir = Vec3.norm([-(a[0] + b[0] + c[0]) / 3, -(a[1] + b[1] + c[1]) / 3, camDist - (a[2] + b[2] + c[2]) / 3]);
          const ndv = Vec3.dot(n, viewDir);

          // Backface culling for opaque solids
          if (!isTranslucent && !mat.doubleSided && ndv <= -0.02) continue;

          const p0 = projected[face[0]], p1 = projected[face[1]], p2 = projected[face[2]];
          const depth = (p0[2] + p1[2] + p2[2]) / 3;
          const normal = ndv < 0 ? Vec3.scale(n, -1) : n;
          const fresnel = Math.pow(1 - clamp(Math.abs(ndv), 0, 1), 2.4);

          triangles.push({
            p0, p1, p2, depth, normal, viewDir, fresnel,
            mat, matType, customDef, baseCol, accentCol, tc, time
          });
        }
      }

      // Painter's algorithm: far to near
      triangles.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < triangles.length; i++) {
        const tri = triangles[i];
        if (tri.kind === "spark") {
          ctx.save();
          ctx.globalAlpha = clamp(tri.opacity, 0, 1);
          ctx.font = `700 ${Math.round(tri.size)}px ui-monospace, SFMono-Regular, monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = `rgb(${tri.color[0]},${tri.color[1]},${tri.color[2]})`;
          ctx.shadowColor = `rgba(${tri.color[0]},${tri.color[1]},${tri.color[2]},0.65)`;
          ctx.shadowBlur = 10;
          ctx.fillText(tri.text, tri.x, tri.y);
          ctx.restore();
          continue;
        }
        if (tri.kind === "sphere") {
          const { x, y, rx, ry, mat: sm, matType: smt, baseCol: bc, accentCol: ac } = tri;
          const rMax = Math.max(rx, ry, 1);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(rx / rMax, ry / rMax);
          if (smt === "neon-wire" || sm.wireframe) {
            ctx.strokeStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},0.85)`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(0, 0, rMax, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, 0, rMax, rMax * 0.36, 0, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            const hlx = -rMax * 0.32, hly = -rMax * 0.34;
            const grad = ctx.createRadialGradient(hlx, hly, rMax * 0.06, 0, 0, rMax * 1.04);
            const alpha = smt === "glass" ? 0.56 : smt === "hologram" ? 0.64 : (sm.opacity ?? 1);
            const litR = clamp(Math.round(bc[0] + (smt === "metallic" ? 130 : 72)), 0, 255);
            const litG = clamp(Math.round(bc[1] + (smt === "metallic" ? 130 : 72)), 0, 255);
            const litB = clamp(Math.round(bc[2] + (smt === "metallic" ? 142 : 78)), 0, 255);
            const midR = clamp(Math.round(bc[0] * 0.96), 0, 255);
            const midG = clamp(Math.round(bc[1] * 0.96), 0, 255);
            const midB = clamp(Math.round(bc[2] * 0.96), 0, 255);
            const shR = clamp(Math.round(bc[0] * 0.42), 0, 255);
            const shG = clamp(Math.round(bc[1] * 0.42), 0, 255);
            const shB = clamp(Math.round(bc[2] * 0.48), 0, 255);
            grad.addColorStop(0, `rgba(${litR},${litG},${litB},${alpha})`);
            grad.addColorStop(0.45, `rgba(${midR},${midG},${midB},${alpha})`);
            grad.addColorStop(0.86, `rgba(${shR},${shG},${shB},${alpha})`);
            grad.addColorStop(1, `rgba(${clamp(Math.round(ac[0] * 0.75 + 40), 0, 255)},${clamp(Math.round(ac[1] * 0.75 + 45), 0, 255)},${clamp(Math.round(ac[2] * 0.8 + 55), 0, 255)},${(alpha * 0.95).toFixed(2)})`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, rMax, 0, Math.PI * 2);
            ctx.fill();
            // Subtle glossy specular catchlight on glossy/eye/metallic surfaces
            if (sm.roughness < 0.35 || smt === "metallic" || smt === "glass") {
              ctx.fillStyle = "rgba(255,255,255,0.45)";
              ctx.beginPath();
              ctx.ellipse(hlx * 0.85, hly * 0.85, rMax * 0.18, rMax * 0.11, -0.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
          continue;
        }
        const { p0, p1, p2, normal, viewDir, fresnel, mat, matType, customDef, baseCol, accentCol, tc: tcol, time: t } = tri;

        // Compute Blinn-Phong lighting
        let r = baseCol[0] * (tcol.isDark ? 0.24 : 0.34);
        let g = baseCol[1] * (tcol.isDark ? 0.24 : 0.34);
        let b = baseCol[2] * (tcol.isDark ? 0.24 : 0.34);
        let specSum = 0;
        let diffMax = 0;

        for (let li = 0; li < lights.length; li++) {
          const L = lights[li];
          const ndl = Math.max(0, Vec3.dot(normal, L.direction));
          if (ndl > diffMax) diffMax = ndl;
          const half = Vec3.norm(Vec3.add(L.direction, viewDir));
          const shininess = matType === "metallic" ? 42 : matType === "glass" ? 64 : matType === "clay" ? 8 : 22;
          const spec = Math.pow(Math.max(0, Vec3.dot(normal, half)), shininess) * L.intensity;
          specSum += spec;
          const k = ndl * L.intensity;
          r += (baseCol[0] * 0.72 + L.color[0] * 0.28) * k * 0.78;
          g += (baseCol[1] * 0.72 + L.color[1] * 0.28) * k * 0.78;
          b += (baseCol[2] * 0.72 + L.color[2] * 0.28) * k * 0.78;
        }

        let fillStyle = null;
        let strokeStyle = null;
        let lineWidth = 0.65;

        // Custom code-registered material shader hook!
        if (typeof customDef === "function") {
          const res = customDef({ normal, viewDir, fresnel, diff: diffMax, spec: specSum, baseCol, accentCol, time: t, isDark: tcol.isDark });
          fillStyle = res?.fill || null;
          strokeStyle = res?.stroke || null;
          if (res?.lineWidth) lineWidth = res.lineWidth;
        } else if (mat.shade) {
          const res = mat.shade({ normal, viewDir, fresnel, diff: diffMax, spec: specSum, baseCol, accentCol, time: t, isDark: tcol.isDark });
          fillStyle = res?.fill || null;
          strokeStyle = res?.stroke || null;
        } else if (matType === "neon-wire" || mat.wireframe) {
          const alpha = clamp(0.28 + (1 - fresnel) * 0.55 + diffMax * 0.25, 0.18, 0.95);
          fillStyle = `rgba(${baseCol[0]},${baseCol[1]},${baseCol[2]},0.06)`;
          strokeStyle = `rgba(${Math.round(baseCol[0] * 0.55 + accentCol[0] * 0.45)},${Math.round(baseCol[1] * 0.55 + accentCol[1] * 0.45)},${Math.round(baseCol[2] * 0.55 + accentCol[2] * 0.45)},${alpha.toFixed(3)})`;
          lineWidth = 1.05;
        } else if (matType === "glass") {
          const alpha = clamp(0.14 + fresnel * 0.52 + specSum * 0.28, 0.12, 0.78);
          const gr = clamp(Math.round(baseCol[0] * 0.45 + accentCol[0] * 0.35 + specSum * 190 + fresnel * 90), 0, 255);
          const gg = clamp(Math.round(baseCol[1] * 0.45 + accentCol[1] * 0.35 + specSum * 190 + fresnel * 95), 0, 255);
          const gb = clamp(Math.round(baseCol[2] * 0.45 + accentCol[2] * 0.35 + specSum * 205 + fresnel * 115), 0, 255);
          fillStyle = `rgba(${gr},${gg},${gb},${alpha.toFixed(3)})`;
          strokeStyle = `rgba(255,255,255,${clamp(0.18 + fresnel * 0.55, 0.12, 0.78).toFixed(3)})`;
          lineWidth = 0.75;
        } else if (matType === "hologram") {
          const scan = 0.72 + 0.28 * Math.sin(((p0[1] + p1[1] + p2[1]) / 3) * 0.28 - t * 4.5);
          const alpha = clamp((0.2 + fresnel * 0.58) * scan, 0.14, 0.82);
          const hr = clamp(Math.round(accentCol[0] * 0.7 + fresnel * 140), 0, 255);
          const hg = clamp(Math.round(accentCol[1] * 0.85 + 70 + fresnel * 80), 0, 255);
          const hb = clamp(Math.round(accentCol[2] * 0.95 + 90), 0, 255);
          fillStyle = `rgba(${hr},${hg},${hb},${alpha.toFixed(3)})`;
          strokeStyle = `rgba(${hr},${hg},${hb},${clamp(0.32 + fresnel * 0.55, 0.22, 0.88).toFixed(3)})`;
          lineWidth = 0.8;
        } else if (matType === "clay") {
          // Blender terracotta/studio clay MatCap feel
          const clayBase = mat.color || (tcol.isDark ? [196, 152, 134] : [186, 136, 118]);
          const wrap = clamp((diffMax + 0.38) / 1.38, 0.18, 1);
          const cr = clamp(Math.round(clayBase[0] * (0.45 + wrap * 0.75) + fresnel * 32), 0, 255);
          const cg = clamp(Math.round(clayBase[1] * (0.45 + wrap * 0.75) + fresnel * 28), 0, 255);
          const cb = clamp(Math.round(clayBase[2] * (0.45 + wrap * 0.75) + fresnel * 26), 0, 255);
          fillStyle = `rgb(${cr},${cg},${cb})`;
          strokeStyle = fillStyle;
        } else if (matType === "toon") {
          const band = diffMax > 0.72 ? 1.18 : diffMax > 0.36 ? 0.84 : 0.5;
          const tr = clamp(Math.round(baseCol[0] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          const tg = clamp(Math.round(baseCol[1] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          const tb = clamp(Math.round(baseCol[2] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          fillStyle = `rgb(${tr},${tg},${tb})`;
          strokeStyle = `rgba(${tcol.text[0]},${tcol.text[1]},${tcol.text[2]},0.22)`;
          lineWidth = 0.85;
        } else {
          // metallic / standard PBR approximation
          const env = Math.max(0, normal[1] * 0.5 + 0.5);
          const mr = clamp(Math.round(r + specSum * 155 + fresnel * accentCol[0] * 0.55 + env * 18), 0, 255);
          const mg = clamp(Math.round(g + specSum * 155 + fresnel * accentCol[1] * 0.55 + env * 18), 0, 255);
          const mb = clamp(Math.round(b + specSum * 168 + fresnel * accentCol[2] * 0.55 + env * 22), 0, 255);
          fillStyle = `rgb(${mr},${mg},${mb})`;
          strokeStyle = fillStyle;
        }

        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        if (fillStyle) {
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
        if (strokeStyle) {
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineWidth;
          ctx.lineJoin = "round";
          ctx.stroke();
        }
      }
    }
  }

  if (typeof EP_MASCOT_ONLY !== "undefined" && EP_MASCOT_ONLY) {
    // Only used on opted-in pages with a single type of interactive scene.
    const api = { registerScene, Primitives, Mesh, Material };
    for (const plugin of window.EdgePress3DQueue || []) plugin(api);
    window.EdgePress3DQueue = [];
    hydrateSurfaces(document);
    initScrollDynamics();
    document.querySelectorAll("[data-ep-object3d]").forEach(figure => {
      const model = sceneRegistry.get(normalizeKey(figure.dataset.epShape))?.(api);
      if (!model) return;
      const scene = new Scene();
      scene.add(...model.meshes);
      const viewport = figure.querySelector(".ep-object3d__viewport");
      const renderer = new SoftwareRenderer(viewport.querySelector("canvas"));
      model.interact({ viewport, scene, renderer, camera: new PerspectiveCamera(),
        reduced: () => REDUCED_MOTION() || IS_LOW_MODE() });
      figure.classList.add("is-ready");
    });
  } else {
  /* @orbit-start */
  // ---- Interactive OrbitControls (Pointer Capture + Inertia + Keyboard) ----
  class OrbitControls {
    constructor(element, camera, opts = {}) {
      this.el = element;
      this.camera = camera;
      this.autoRotate = opts.autoRotate !== false;
      this.autoSpeed = opts.autoSpeed ?? 0.55;
      this.dragging = false;
      this.vx = 0;
      this.vy = 0;
      this.lastX = 0;
      this.lastY = 0;
      this.onChange = opts.onChange || null;
      this.defaultRot = camera.rotation.slice();
      this.defaultZoom = camera.zoom;
      this._bind();
    }

    _bind() {
      // Consume only the newest sample at frame time. Release flushes the last
      // delta even when a whole drag happened between two animation frames.
      let pointerId, sample, stamp, startX, startY;
      const fingers = new Map();
      let pinch;
      const distance = () => {
        const [a,b] = fingers.values();
        return Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
      };
      this.flushDrag = () => {
        if (!sample) return;
        if (Math.hypot(sample.clientX-startX,sample.clientY-startY) > 5) this.moved = true;
        const dx = (sample.clientX - this.lastX) * .009;
        const dy = (sample.clientY - this.lastY) * .009;
        const seconds = Math.max(.008, (sample.timeStamp - stamp) / 1000);
        this.lastX = sample.clientX;
        this.lastY = sample.clientY;
        stamp = sample.timeStamp;
        sample = null;
        this.vy = clamp(dx / seconds, -4, 4);
        this.vx = clamp(dy / seconds, -3, 3);
        this.camera.rotation[1] += dx;
        this.camera.rotation[0] = clamp(this.camera.rotation[0] + dy, -1.45, 1.45);
        this.onChange?.();
      };
      const onMove = e => {
        if (this.dragging && e.pointerId === pointerId) {
          if (Math.hypot(e.clientX-startX,e.clientY-startY) > 5) this.moved = true;
          sample = e;
        }
      };
      const stop = e => {
        if (!this.dragging || (e.pointerId != null && e.pointerId !== pointerId)) return;
        if (e.type === "pointerup") {
          if (sample || e.clientX !== this.lastX || e.clientY !== this.lastY) sample = e;
          this.flushDrag();
        }
        if (e.type !== "pointerup" || e.timeStamp - stamp > 70 || REDUCED_MOTION()) this.vx = this.vy = 0;
        sample = null;
        this.dragging = false;
        activeDrags--;
        if (!activeDrags) document.documentElement.classList.remove("ep-orbiting");
        this.el.classList.remove("is-dragging");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("blur", stop);
      };
      this.el.addEventListener("lostpointercapture", stop);
      this.el.addEventListener("pointermove", e => {
        if (!fingers.has(e.pointerId)) return;
        fingers.set(e.pointerId,e);
        if (pinch && fingers.size === 2) {
          this.camera.zoom = clamp(pinch.zoom * distance()/pinch.distance, .55, 3.6);
          this.onChange?.();
        }
      });
      const releaseFinger = e => {
        fingers.delete(e.pointerId);
        if (fingers.size < 2) pinch = null;
      };
      for (const event of ["pointerup","pointercancel","lostpointercapture"]) this.el.addEventListener(event, releaseFinger);
      this.el.addEventListener("pointerdown", e => {
        if (e.button !== 0 || e.target.closest("button, a, input")) return;
        if (e.pointerType === "touch") {
          if (fingers.size >= 2) return;
          fingers.set(e.pointerId,e);
          if (fingers.size === 2) {
            stop({ type: "pinch" });
            this.moved = true;
            pinch = { distance: distance(), zoom: this.camera.zoom };
            if (e.isTrusted) this.el.setPointerCapture?.(e.pointerId);
            return;
          }
        }
        if (this.dragging) return;
        e.stopPropagation();
        this.dragging = true;
        activeDrags++;
        document.documentElement.classList.add("ep-orbiting");
        pointerId = e.pointerId;
        stamp = e.timeStamp;
        this.moved = false;
        this.lastX = startX = e.clientX;
        this.lastY = startY = e.clientY;
        this.vx = this.vy = 0;
        this.el.classList.add("is-dragging");
        if (e.isTrusted) this.el.setPointerCapture?.(pointerId);
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
        window.addEventListener("blur", stop);
      });

      this.el.addEventListener("dblclick", (e) => {
        if (e.target.closest("button, a")) return;
        this.reset();
      });

      this.el.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); this.camera.rotation[1] -= 0.16; }
        else if (e.key === "ArrowRight") { e.preventDefault(); this.camera.rotation[1] += 0.16; }
        else if (e.key === "ArrowUp") { e.preventDefault(); this.camera.rotation[0] = clamp(this.camera.rotation[0] - 0.14, -1.45, 1.45); }
        else if (e.key === "ArrowDown") { e.preventDefault(); this.camera.rotation[0] = clamp(this.camera.rotation[0] + 0.14, -1.45, 1.45); }
        else if (e.key === "+" || e.key === "=") { e.preventDefault(); this.camera.zoom = clamp(this.camera.zoom + 0.12, 0.55, 3.6); }
        else if (e.key === "-") { e.preventDefault(); this.camera.zoom = clamp(this.camera.zoom - 0.12, 0.55, 3.6); }
        else return;
        if (this.onChange) this.onChange();
      });
    }

    update(dt) {
      if (this.dragging) this.flushDrag();
      else {
        if (Math.abs(this.vx) > 0.0004 || Math.abs(this.vy) > 0.0004) {
          const damping = Math.exp(-9 * dt);
          const step = (1 - damping) / 9;
          this.camera.rotation[1] += this.vy * step;
          this.camera.rotation[0] = clamp(this.camera.rotation[0] + this.vx * step, -1.45, 1.45);
          this.vx *= damping;
          this.vy *= damping;
        } else if (this.autoRotate && !REDUCED_MOTION() && !IS_LOW_MODE()) {
          this.camera.rotation[1] += this.autoSpeed * dt;
        }
      }
    }

    reset() {
      this.camera.rotation = this.defaultRot.slice();
      this.camera.zoom = this.defaultZoom;
      this.vx = 0;
      this.vy = 0;
      if (this.onChange) this.onChange();
    }
  }
  /* @orbit-end */

  /* @full-start */
  // Reusable scalar/vector animation sampler, independent of frame cadence.
  class KeyframeTrack {
    constructor(times, values, { easing = "smooth", repeat = true } = {}) {
      const size = Array.isArray(values[0]) ? values[0].length : 0;
      if (times.length < 2 || times.length !== values.length || times[0] !== 0 ||
          times.some((v,i) => !Number.isFinite(v) || (i && v<=times[i-1])) ||
          values.some(v => size ? !Array.isArray(v) || v.length !== size || !v.every(Number.isFinite) : !Number.isFinite(v)) ||
          !["smooth","linear","step"].includes(easing)) throw new TypeError("Invalid keyframe track");
      this.times = times.slice();
      this.values = values.map(v=>size ? v.slice() : v);
      this.duration = times.at(-1);
      this.repeat = repeat;
      this.easing = easing;
    }
    sample(seconds) {
      const d = this.duration;
      const t = this.repeat ? ((seconds%d)+d)%d : clamp(seconds,0,d);
      let lo=0, hi=this.times.length-1;
      while (hi-lo>1) {
        const m=(lo+hi)>>>1;
        if (this.times[m]<=t) lo=m;
        else hi=m;
      }
      let f=(t-this.times[lo])/(this.times[hi]-this.times[lo]);
      if (this.easing === "smooth") f=f*f*(3-2*f);
      if (this.easing === "step" && f<1) f=0;
      const a=this.values[lo], b=this.values[hi];
      return Array.isArray(a) ? a.map((v,i)=>v+(b[i]-v)*f) : a+(b-a)*f;
    }
  }

  // ---- Programmable Mount API (Three.js-like developer experience) ----
  const activeLoops = new Set();

  // Read the public BufferGeometry protocol without importing a renderer.
  function fromBufferGeometry(source) {
    const position = source?.attributes?.position;
    const index = source?.index;
    const count = index?.count ?? position?.count;
    if (!position || position.itemSize < 3 || !Number.isInteger(count) || count % 3) {
      throw new TypeError("Expected triangle positions or a triangle index");
    }
    const vertices = Array.from({ length: position.count }, (_, i) => {
      const v = [position.getX(i), position.getY(i), position.getZ(i)];
      if (!v.every(Number.isFinite)) throw new TypeError("Invalid vertex");
      return v;
    });
    const faces = [];
    for (let i = 0; i < count; i += 3) {
      const face = [i, i + 1, i + 2].map(n => index ? index.getX(n) : n);
      if (face.some(n => !Number.isInteger(n) || n < 0 || n >= vertices.length)) {
        throw new RangeError("Invalid triangle index");
      }
      faces.push(face);
    }
    return new Geometry(vertices, faces, { normalize: false });
  }

  function mount(target, setupFn) {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el || typeof setupFn !== "function") return null;
    let canvas = el.querySelector("canvas");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "ep-object3d__canvas";
      el.appendChild(canvas);
    }
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const renderer = new SoftwareRenderer(canvas);
    const controls = new OrbitControls(el, camera);
    const frameHooks = [];
    const api = {
      scene, camera, renderer, controls, canvas, element: el,
      EP3D: EdgePress3D,
      onFrame(fn) { if (typeof fn === "function") frameHooks.push(fn); }
    };
    const cleanup = setupFn(api);

    let rafId = 0, resumeTimer = 0;
    let last = performance.now();
    let visible = typeof IntersectionObserver === "undefined";
    const schedule = () => {
      if (!rafId && visible && !document.hidden) rafId = requestAnimationFrame(tick);
    };
    const io = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        if (visible) schedule();
        else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      }, { threshold: 0.01 })
      : null;
    if (io) io.observe(el);

    const tick = (now) => {
      rafId = 0;
      if (!visible || document.hidden) { last = now; return; }
      if (activeDrags && !controls.dragging) {
        last = now;
        resumeTimer = setTimeout(() => { resumeTimer = 0; schedule(); }, 150);
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      controls.update(dt);
      for (const fn of frameHooks) fn(t, dt);
      renderer.render(scene, camera, t);
      schedule();
    };
    const onVisibility = () => { if (!document.hidden) schedule(); };
    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    const handle = {
      ...api,
      dispose() {
        if (!activeLoops.has(handle)) return;
        cancelAnimationFrame(rafId);
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = 0;
        if (io) io.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        activeLoops.delete(handle);
        renderer.dispose?.();
        if (typeof cleanup === "function") cleanup();
      }
    };
    activeLoops.add(handle);
    registerMountedCleanup(el, () => handle.dispose());
    return handle;
  }

  /* @full-end */
  // ---- Hydrate Declarative Markdown `{% object3d %}` Elements ----
  function hydrateObject3D(figure, imported = null) {
    if (figure.dataset.epHydrated) return;
    const viewport = figure.querySelector(".ep-object3d__viewport");
    const canvas = figure.querySelector(".ep-object3d__canvas");
    if (!viewport || (!canvas && figure.dataset.epRenderer!=="layers")) return;

    let disposed = false;
    const cleanupTasks = new Set();
    const addCleanup = (cleanup) => {
      if (typeof cleanup !== "function") return;
      if (disposed) { cleanup(); return; }
      cleanupTasks.add(cleanup);
    };
    registerMountedCleanup(figure, () => {
      disposed = true;
      for (const cleanup of cleanupTasks) {
        try { cleanup(); } catch {}
      }
      cleanupTasks.clear();
    });
    figure.dataset.epHydrated = "1";

    const shapeName = normalizeKey(figure.getAttribute("data-ep-shape") || "torus-knot");
    const matName = normalizeKey(figure.getAttribute("data-ep-material") || "metallic");
    const lightName = normalizeKey(figure.getAttribute("data-ep-lighting") || "studio");
    const objSrc = figure.getAttribute("data-ep-src") || "";
    const wireInit = figure.getAttribute("data-ep-wireframe") === "true";
    const spinInit = figure.getAttribute("data-ep-spin") !== "false";
    const scaleAttr = Number(figure.getAttribute("data-ep-scale")) || 100;
    const speedAttr = Number(figure.getAttribute("data-ep-speed") ?? 100);

    const useLayers = figure.dataset.epRenderer === "layers";
    function mountLayers(meshes, camera) {
      figure.dataset.epBackend = "layers";
      if (!CONFIG.layers) return;
      import(CONFIG.layers).then(({mount}) => {
        if (figure.isConnected && !disposed) mount(figure,viewport,meshes,camera,REDUCED_MOTION,IS_LOW_MODE);
      }).catch(error=>figure.dispatchEvent(new CustomEvent("edgepress:model-error",{bubbles:true,detail:error})));
    }
    if (useLayers && figure.dataset.epPoster) { mountLayers(); return; }

    /* @full-start */
    if (objSrc && !imported && /\.glb(?:[?#]|$)/i.test(objSrc)) {
      figure.setAttribute("aria-busy","true");
      const controller = new AbortController();
      let loadObserver = null;
      addCleanup(() => { controller.abort(); loadObserver?.disconnect(); figure.removeAttribute("aria-busy"); });
      const load = async () => {
        try {
          const response = await fetch(objSrc, { signal: controller.signal });
          if (!response.ok || Number(response.headers.get("content-length")) > 16777216) throw new Error("GLB response");
          const buffer = await response.arrayBuffer();
          if (buffer.byteLength > 16777216) throw new Error("GLB size limit");
          if (!figure.isConnected || disposed) return;
          const model = EdgePress3D.parseGLB(buffer, {clip:figure.dataset.epClip, scale:clamp(scaleAttr/100,.45,2)});
          await model.loadTextures();
          if (!figure.isConnected || disposed) return;
          disposeMounted(figure);
          hydrateObject3D(figure, { ...model, onFrame:model.onFrame, onDemand:true, idleFps:model.onFrame ? 24 : 0 });
        } catch (error) {
          if (controller.signal.aborted) return;
          if (figure.dataset.epPoster) mountLayers();
          figure.dataset.epModelError = "true";
          figure.dispatchEvent(new CustomEvent("edgepress:model-error",{bubbles:true,detail:error}));
          console.warn("EdgePress model unavailable", error);
        } finally { figure.removeAttribute("aria-busy"); }
      };
      if (typeof IntersectionObserver === "undefined") void load();
      else {
        loadObserver = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) { loadObserver.disconnect(); loadObserver = null; void load(); }
        }, {rootMargin:"240px"});
        loadObserver.observe(figure);
      }
      return;
    }
    /* @full-end */
    const scene = new Scene();
    const lightFactory = lightingRegistry.get(lightName) || lightingRegistry.get("studio");
    scene.setLights(typeof lightFactory === "function" ? lightFactory() : lightFactory);

    const baseScale = clamp(scaleAttr / 100, 0.45, 2.0);
    let customOnFrame = null, interact = null, onDemand = false, idleFps = 0;
    let sceneMeshes = [], onActivate, onReset;
    const sceneBuilder = imported ? () => imported : sceneRegistry.get(shapeName);
    if (sceneBuilder) {
      const built = sceneBuilder(EdgePress3D, { material: matName, wireframe: wireInit, scale: baseScale });
      if (built && Array.isArray(built.meshes)) {
        scene.depthTest = built.depthTest !== false;
        onDemand = built.onDemand === true && (!spinInit || !!imported);
        scene.analyticCurves = onDemand;
        if (onDemand && Number.isFinite(built.idleFps)) idleFps = clamp(built.idleFps, 0, 24);
        interact = built.interact;
        sceneMeshes = built.meshes;
        if (Array.isArray(built.targets)) {
          scene.pickRegions = true;
          for (const mesh of built.targets) mesh.userData.region = 1;
        }
        onActivate = built.onActivate;
        onReset = built.onReset;
        if (idleFps && Array.isArray(built.movingParts) && built.movingParts.length) {
          scene.movingParts = built.movingParts;
          scene.fixedParts = sceneMeshes.filter(mesh => !scene.movingParts.includes(mesh));
          if (built.liveScreen && scene.fixedParts.includes(built.liveScreen)) {
            scene.liveScreen = built.liveScreen;
            scene.fixedParts = scene.fixedParts.filter(mesh=>mesh!==scene.liveScreen);
            scene.fixedParts.push(scene.liveScreen);
          }
        }
        for (const m of sceneMeshes) {
          if (wireInit) m.material.wireframe = true;
          scene.add(m);
        }
        if (built.lights) scene.setLights(built.lights);
        if (typeof built.onFrame === "function") customOnFrame = built.onFrame;
        if (built.description) {
          const srDesc = document.createElement("span");
          srDesc.className = "ep-sr-only";
          srDesc.id = `ep-3d-desc-${Math.random().toString(36).slice(2, 8)}`;
          srDesc.textContent = built.description;
          viewport.appendChild(srDesc);
          viewport.setAttribute("aria-describedby", srDesc.id);
        }
      }
    }
    if (!sceneMeshes.length) {
      const geoBuilder = geometryRegistry.get(shapeName) || geometryRegistry.get("torus-knot");
      const material = new Material({ type: matName, wireframe: wireInit });
      const mesh = new Mesh(geoBuilder(), material);
      mesh.scale = [baseScale, baseScale, baseScale];
      scene.add(mesh);
      sceneMeshes = [mesh];
    }
    /* @full-start */
    const preset = figure.dataset.epAnimate;
    if (preset && preset !== "none") {
      const track = preset === "bounce"
        ? new KeyframeTrack([0,.25,.5,.64,.78,1.6],[0,.31,0,.085,0,0])
        : new KeyframeTrack([0,1,2,3,4],[0,1,0,-1,0]);
      const frame = customOnFrame;
      const rest = sceneMeshes.map(mesh=>[mesh.position.slice(),mesh.rotation.slice(),mesh.scale.slice()]);
      scene.movingParts = null;
      customOnFrame = (t,...args) => {
        const v = track.sample(t);
        sceneMeshes.forEach((mesh,i) => {
          const [p,r,s] = rest[i];
          mesh.position = p.slice(); mesh.rotation = r.slice(); mesh.scale = s.slice();
        });
        frame?.(t,...args);
        for (const mesh of sceneMeshes) {
          if (preset === "sway") {
            mesh.position = rotateEuler(mesh.position,0,0,.18*v);
            mesh.rotation[2] += .18*v;
          }
          else if (preset === "breathe") {
            mesh.scale = mesh.scale.map(n=>n*(1+.055*v));
            mesh.position = mesh.position.map(n=>n*(1+.055*v));
          } else mesh.position[1] += (preset === "bounce" ? v : .115*v);
        }
      };
      onDemand = !spinInit || !!imported;
      idleFps = onDemand ? 24 : 0;
    }
    /* @full-end */
    const mesh = sceneMeshes[0];
    const material = mesh.material;

    // Optional external Wavefront .obj loading
    if ((typeof EP_SOLID_ONLY === "undefined" || !EP_SOLID_ONLY) && objSrc && !imported) {
      const controller = new AbortController();
      addCleanup(() => controller.abort());
      fetch(objSrc, { signal: controller.signal }).then((r) => (r.ok ? r.text() : "")).then((txt) => {
        if (txt && !disposed && figure.isConnected) {
          const parsed = parseOBJ(txt);
          if (parsed.vertices.length && parsed.faces.length) mesh.geometry = parsed;
        }
      }).catch(() => {});
    }

    const camera = new PerspectiveCamera({ distance: 4.15, zoom: 1 });
    if (useLayers) { mountLayers(sceneMeshes,camera); return; }
    let renderer;
    /* @full-start */
    if (imported) renderer = EdgePress3D.createModelRenderer(figure,canvas,imported,invalidate);
    /* @full-end */
    renderer ??= new SoftwareRenderer(canvas);
    if (renderer.ctx===null || renderer.unavailable) { mountLayers(sceneMeshes,camera); return; }

    if (typeof interact === "function") {
      const interactionCleanup = interact({ viewport, scene, camera, renderer, reduced: () => REDUCED_MOTION() || IS_LOW_MODE() });
      addCleanup(interactionCleanup);
      addCleanup(() => renderer.dispose?.());
      figure.classList.add("is-ready");
      return;
    }

    // Track natural pointer hover & click/tap interactions without parameter readout clutter
    const pointerState = { x: 0, y: 0, hovering: false, pulse: 0 };
    let hover = null;
    viewport.addEventListener("pointermove", e => { hover = e; if (!onDemand) invalidate(); }, { passive: true });
    viewport.addEventListener("pointerleave", () => { hover = null; if (!onDemand) invalidate(); });
    viewport.addEventListener("pointercancel", () => { hover = null; if (!onDemand) invalidate(); });
    function hitTarget(e) {
      if (!scene.pickRegions) return true;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX-rect.left)*canvas.width/rect.width);
      const y = Math.floor((e.clientY-rect.top)*canvas.height/rect.height);
      return x>=0 && x<canvas.width && y>=0 && y<canvas.height &&
        renderer.depthPass?.hits?.[y*canvas.width+x] === 1;
    }
    function activate() {
      pointerState.pulse = 1;
      onActivate?.(controls, REDUCED_MOTION() || IS_LOW_MODE());
    }
    let pressedTarget = false;
    viewport.addEventListener("pointerdown", e => { pressedTarget = hitTarget(e); });
    viewport.addEventListener("pointercancel", () => { pressedTarget = false; });
    viewport.addEventListener("click", e => {
      if (e.target.closest("button, a") || controls.moved || e.detail > 1) return;
      if (scene.pickRegions && (!pressedTarget || !hitTarget(e))) return;
      pressedTarget = false;
      activate();
    });
    viewport.addEventListener("wheel", (e) => {
      if (!e.shiftKey && !e.ctrlKey && !(onDemand && document.activeElement === viewport)) return;
      e.preventDefault();
      camera.zoom = clamp(camera.zoom - Math.sign(e.deltaY) * 0.08, 0.6, onActivate ? 3.6 : onDemand ? 2.5 : 1.85);
    }, { passive: false });
    const updateReadout = () => {};

    const controls = new OrbitControls(viewport, camera, {
      autoRotate: spinInit,
      autoSpeed: 0.48 * (speedAttr / 100),
      onChange: () => { updateReadout(); if (onDemand) invalidate(); }
    });

  /* @full-start */
    // Material Switcher HUD
    const hud = figure.querySelector("[data-ep-3d-hud]");
    if ((typeof EP_SOLID_ONLY === "undefined" || !EP_SOLID_ONLY) && hud) {
      const matKeys = ["metallic", "glass", "hologram", "clay", "toon", "neon-wire"];
      const originalTypes = sceneMeshes.map(m=>m.material.type);
      if (imported) matKeys.unshift("PBR");
      hud.innerHTML = "";
      for (const mk of matKeys) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ep-spatial-btn";
        btn.textContent = (LABELS.materials && LABELS.materials[mk]) || mk;
        btn.setAttribute("aria-pressed", String(imported ? mk === "PBR" : material.type === mk));
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          for (const [i,m] of sceneMeshes.entries()) {
            m.material.type = mk === "PBR" ? originalTypes[i] : mk;
            m.userData.overridePBR = mk !== "PBR";
            m.material.wireframe = mk === "neon-wire";
          }
          hud.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
          if (wireBtn) wireBtn.setAttribute("aria-pressed", String(material.wireframe));
          announceSR(`${btn.textContent}`);
          renderer.render(scene, camera, performance.now() / 1000);
        });
        hud.appendChild(btn);
      }
    }

    // Wireframe, Pause/Rotate, Reset controls
    const wireBtn = figure.querySelector("[data-ep-3d-wire]");
    const toggleBtn = figure.querySelector("[data-ep-3d-toggle]");
    const resetBtn = figure.querySelector("[data-ep-3d-reset]");

    if (wireBtn) {
      wireBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextWire = !material.wireframe;
        for (const m of sceneMeshes) m.material.wireframe = nextWire;
        wireBtn.setAttribute("aria-pressed", String(nextWire));
        announceSR(`${LABELS.wireframe}: ${nextWire ? "ON" : "OFF"}`);
        renderer.render(scene, camera, performance.now() / 1000);
      });
    }

    if (toggleBtn) {
      const syncToggle = () => {
        toggleBtn.setAttribute("aria-pressed", String(!controls.autoRotate));
        toggleBtn.textContent = controls.autoRotate ? LABELS.pauseMotion : LABELS.resumeMotion;
      };
      syncToggle();
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        controls.autoRotate = !controls.autoRotate;
        if (onDemand) invalidate();
        syncToggle();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        controls.reset();
        renderer.render(scene, camera, performance.now() / 1000);
      });
    }

  /* @full-end */
    // Position all parts even when motion is disabled.
    let elapsed = 0;
    customOnFrame?.(0, 0, controls, pointerState);
    figure.classList.add("is-ready");
    updateReadout();

    let visible = typeof IntersectionObserver === "undefined";
    let rafId = 0, frameTimer = 0, idleTimer = 0, cursorFrame = 0;
    let intersectionObserver = null, resizeObserver = null;
    const cancelScheduledFrame = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (frameTimer) clearTimeout(frameTimer);
      frameTimer = 0;
    };
    const schedule = (delay = 0) => {
      if (disposed || rafId || frameTimer || !visible || document.hidden || !figure.isConnected) return;
      if (delay > 0) {
        frameTimer = setTimeout(() => { frameTimer = 0; schedule(); }, delay);
      } else rafId = requestAnimationFrame(tick);
    };
    function invalidate() {
      if (disposed || !visible || !figure.isConnected) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = 0;
      cancelScheduledFrame();
      schedule();
    }
    intersectionObserver = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        if (!visible) {
          cancelScheduledFrame();
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = 0;
        } else invalidate();
      }, { threshold: 0.01 })
      : null;
    if (intersectionObserver) intersectionObserver.observe(viewport);

    let last = performance.now();
    const tick = (now) => {
      rafId = 0;
      if (disposed) return;
      if (!figure.isConnected) { disposeMounted(figure); return; }
      if (!visible || document.hidden) { last = now; return; }
      if (activeDrags && !controls.dragging) {
        last = now;
        schedule(150);
        return;
      }
      const minimumFrameMs = onDemand ? 24 : 30;
      if (!controls.dragging && now - last < minimumFrameMs) {
        schedule(minimumFrameMs - (now - last));
        return;
      }
      const elapsedSeconds = Math.min(.2, (now-last)/1000);
      const dt = Math.min(.05, elapsedSeconds);
      last = now;
      controls.update(dt);
      pointerState.hovering = Boolean(!onDemand && hover && !controls.dragging);
      let x = 0, y = 0;
      if (pointerState.hovering) {
        const r = viewport.getBoundingClientRect();
        x = clamp((hover.clientX - r.left) * 2 / Math.max(1, r.width) - 1, -1, 1);
        y = clamp((hover.clientY - r.top) * 2 / Math.max(1, r.height) - 1, -1, 1);
      }
      const follow = 1 - Math.exp(-18 * dt);
      pointerState.x += (x - pointerState.x) * follow;
      pointerState.y += (y - pointerState.y) * follow;
      pointerState.pulse = Math.max(0, pointerState.pulse - dt * 1.4);
      if (onDemand && (REDUCED_MOTION() || IS_LOW_MODE())) {
        pointerState.x = pointerState.y = pointerState.pulse = 0;
        customOnFrame?.(elapsed, 0, controls, pointerState);
      } else if (onDemand || (controls.autoRotate && !REDUCED_MOTION() && !IS_LOW_MODE())) {
        const step = controls.dragging ? 0 : (onDemand ? elapsedSeconds : dt) * speedAttr / 100;
        elapsed += step;
        customOnFrame?.(elapsed, step, controls, pointerState);
      }
      renderer.interacting = controls.dragging || (onDemand && Math.max(Math.abs(controls.vx), Math.abs(controls.vy)) > .05);
      renderer.render(scene, camera, elapsed);
      if (controls.dragging || controls.autoRotate) updateReadout();
      const spinning = controls.autoRotate && speedAttr>0 && !REDUCED_MOTION() && !IS_LOW_MODE();
      const inertia = Math.abs(controls.vx) > .0004 || Math.abs(controls.vy) > .0004;
      if (onDemand) {
        if (controls.dragging || spinning || inertia || pointerState.pulse) schedule(24);
        else if (idleFps && speedAttr > 0 && !REDUCED_MOTION() && !IS_LOW_MODE()) schedule(1000 / idleFps);
      } else {
        const pointerSettling = Math.abs(pointerState.x - x) > .004 || Math.abs(pointerState.y - y) > .004;
        if (controls.dragging || spinning || pointerSettling || pointerState.pulse) schedule(30);
      }
    };
    if (onDemand) {
      viewport.style.touchAction = "none";
      function resetScene() { pointerState.pulse = 0; onReset?.(); }
      viewport.addEventListener("dblclick", resetScene);
      viewport.addEventListener("pointermove", event => {
        if (controls.dragging) { invalidate(); return; }
        if (!scene.pickRegions || event.pointerType === "touch" || cursorFrame) return;
        cursorFrame = requestAnimationFrame(() => {
          cursorFrame = 0;
          viewport.style.cursor = hover && hitTarget(hover) ? "pointer" : "";
        });
      }, { passive: true });
      for (const event of ["pointerdown","pointerup","pointercancel","wheel","click","keydown","dblclick","lostpointercapture"])
        viewport.addEventListener(event, invalidate, { passive: true });
      viewport.setAttribute("role", "button");
      viewport.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown Enter Space Home");
      viewport.addEventListener("keydown", e => {
        if (e.key === "Home") { e.preventDefault(); controls.reset(); resetScene(); }
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          activate();
        }
      });
    }
    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelScheduledFrame();
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = 0;
      } else invalidate();
    };
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => invalidate();
    const onLoadingMode = () => invalidate();
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery?.addEventListener?.("change", onMotionChange);
    window.addEventListener("ep:loading-mode", onLoadingMode);
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(invalidate);
      resizeObserver.observe(viewport);
    }
    addCleanup(() => {
      cancelScheduledFrame();
      if (idleTimer) clearTimeout(idleTimer);
      if (cursorFrame) cancelAnimationFrame(cursorFrame);
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery?.removeEventListener?.("change", onMotionChange);
      window.removeEventListener("ep:loading-mode", onLoadingMode);
      renderer.dispose?.();
    });
    invalidate();
  }

  /* @full-start */
  // ---- Hydrate Interactive FlipCards ----
  function hydrateFlipCard(card) {
    if (card.dataset.epHydrated) return;
    card.dataset.epHydrated = "1";
    const triggerMode = card.getAttribute("data-ep-trigger") || "click";

    const setFlipped = (next) => {
      card.classList.toggle("is-flipped", next);
      card.setAttribute("data-ep-flipped", String(next));
      announceSR(next ? LABELS.flipToBack : LABELS.flipToFront);
      card.querySelectorAll("[data-ep-flip-trigger], [data-ep-flip-toggle]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(next));
      });
    };

    const toggle = () => setFlipped(!card.classList.contains("is-flipped"));

    card.addEventListener("click", (e) => {
      if (e.target.closest("a[href]")) return;
      toggle();
    });

    card.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.target.closest("a[href],button")) {
        e.preventDefault();
        toggle();
      }
    });

    if (triggerMode === "hover") {
      card.addEventListener("pointerenter", () => setFlipped(true));
      card.addEventListener("pointerleave", () => setFlipped(false));
    }
  }

  /* @full-end */
  // ---- Hydrate Everything in DOM ----
  function hydrateAll(root = document) {
    root.querySelectorAll("[data-ep-object3d]").forEach(figure => hydrateObject3D(figure));
    if (typeof EP_SOLID_ONLY === "undefined" || !EP_SOLID_ONLY) {
      root.querySelectorAll("[data-ep-flipcard]").forEach(hydrateFlipCard);
      root.querySelectorAll("[data-ep-carousel3d],[data-ep-cube3d]").forEach(hydrateDeck);
    }
    root.querySelectorAll("[data-ep-scene]").forEach(hydrateScene);
    hydrateSurfaces(root);
    root.querySelectorAll("[data-ep-behavior]").forEach((el) => {
      const name = normalizeKey(el.getAttribute("data-ep-behavior"));
      const fn = behaviorRegistry.get(name);
      if (fn && !el.dataset.epBehaviorBound) {
        el.dataset.epBehaviorBound = "1";
        try { fn(el, EdgePress3D); } catch {}
      }
    });
  }

  // ---- Public Three.js-Style Programmable API ----
  EdgePress3D = typeof EP_SOLID_ONLY !== "undefined" && EP_SOLID_ONLY ? {
    Primitives, Mesh, Geometry, Scene, Material, Light, Vec3, registerScene, registerLighting,
    hydrate: hydrateAll, use(plugin) { plugin(EdgePress3D); return EdgePress3D; }
  } : {
    version: "2026.12.50",
    rendererType: "software-2d-css3d",
    config: CONFIG,
    Vec3,
    Primitives,
    Geometry,
    Material,
    Light,
    Mesh,
    PerspectiveCamera,
    Scene,
    SoftwareRenderer,
    /* @orbit-start */ OrbitControls, /* @orbit-end */
    parseOBJ,
    KeyframeTrack,
    registerGeometry,
    registerScene,
    registerMaterial,
    announce: announceSR,
    registerLighting,
    registerBehavior,
    mount,
    fromBufferGeometry,
    hydrate: hydrateAll,
    use(plugin) {
      if (typeof plugin === "function") plugin(EdgePress3D);
      return EdgePress3D;
    },
    listGeometries() { return Array.from(geometryRegistry.keys()); },
    listMaterials() { return ["metallic", "glass", "hologram", "clay", "toon", "neon-wire", ...Array.from(materialRegistry.keys())]; }
  };

  /* @full-start */
  function installFoley(engine) {
    if (engine.foley || !window.AudioContext) return;
    let context;
    engine.foley = true;
    engine.registerBehavior("foley", (figure) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ep-spatial-btn ep-foley";
      const lang = document.documentElement.lang.toLowerCase();
      button.textContent = lang.startsWith("zh") ? "音效" : lang.startsWith("ja") ? "効果音" : "Sound";
      button.setAttribute("aria-pressed", "false");
      figure.append(button);
      let enabled = false;
      let last = -Infinity;
      function tap(base) {
        if (!enabled || context.state !== "running" || context.currentTime - last < 0.08) return;
        last = context.currentTime;
        // A soft impact with a short, inharmonic ceramic overtone.
        for (const [ratio, level, decay] of [[1, .052, .14], [2.73, .014, .063]]) {
          const osc = context.createOscillator();
          const gain = context.createGain();
          osc.frequency.setValueAtTime(base * ratio, last);
          osc.frequency.exponentialRampToValueAtTime(base * ratio * .88, last + .035);
          gain.gain.setValueAtTime(0, last);
          gain.gain.linearRampToValueAtTime(level, last + .004);
          gain.gain.exponentialRampToValueAtTime(.00001, last + decay);
          osc.connect(gain).connect(context.destination);
          osc.start(last);
          osc.stop(last + decay);
        }
      }
      button.addEventListener("click", async () => {
        enabled = !enabled;
        button.setAttribute("aria-pressed", String(enabled));
        if (!enabled) return;
        try {
          context ??= new AudioContext();
          await context.resume();
          tap(620);
        } catch {
          enabled = false;
          button.setAttribute("aria-pressed", "false");
          button.disabled = true;
        }
      });
      figure.addEventListener("pointerdown", e => {
        if (e.isPrimary && !e.target.closest("button")) tap(235);
      });
      figure.addEventListener("click", e => {
        if (e.target !== button && e.target.closest("button")) tap(480);
      }, true);
      figure.addEventListener("keydown", e => {
        if (!e.repeat && e.key.startsWith("Arrow")) tap(310);
      });
    });
  }
  /* @full-end */
  if (typeof EP_SOLID_ONLY === "undefined" || !EP_SOLID_ONLY) installFoley(EdgePress3D);
  window.EdgePress3D = EdgePress3D;
  window.EdgePressSpatial = EdgePress3D;

  // Drain any user plugins queued before manager.js executed
  if (Array.isArray(window.EdgePress3DQueue)) {
    for (const fn of window.EdgePress3DQueue) {
      if (typeof fn === "function") {
        try { fn(EdgePress3D); } catch {}
      }
    }
    window.EdgePress3DQueue.length = 0;
  }

  window.EdgePress3DQueue = { push: (plugin) => EdgePress3D.use(plugin) };

  const boot = () => {
    const idle = (fn, timeout) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout }) : setTimeout(fn, Math.min(timeout, 200)));
    // Defer heavy work until after first paint to keep Total Blocking Time low.
    requestAnimationFrame(() => setTimeout(() => {
      hydrateAll(document);
      idle(() => { initScrollDynamics(); initMotionReveal(); }, 800);

      window.dispatchEvent(new CustomEvent("edgepress:3d-ready", { detail: EdgePress3D }));
    }, 0));
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
  }
  })();
/* @model-end */
})();
