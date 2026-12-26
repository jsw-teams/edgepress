import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  GridHelper, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PerspectiveCamera, Points, PointsMaterial, Raycaster, Spherical, Vector2,
  QuadraticBezierCurve3, RingGeometry, Scene, TorusGeometry, Vector3, WebGLRenderer
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const overview = new Vector3(9.6, 9.8, 14.3);
const centers = [[-3.2, 0, .9], [2.7, .65, -.9], [-.65, .1, -4.45]];

function batchStaticMeshes(group) {
  const materials = new Map();
  for (const object of [...group.children]) {
    if (!object.isMesh || object.userData.reactive) continue;
    object.updateMatrix();
    object.geometry.applyMatrix4(object.matrix);
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    if (geometry !== object.geometry) object.geometry.dispose();
    const list = materials.get(object.material) ?? [];
    list.push(geometry);
    materials.set(object.material, list);
    group.remove(object);
  }
  for (const [material, parts] of materials) {
    const merged = mergeGeometries(parts);
    merged.computeBoundingSphere();
    for (const part of parts) part.dispose();
    group.add(new Mesh(merged, material));
  }
}

function architecture(scene, palettes) {
  const landmarks = [];
  const edge = new MeshStandardMaterial({ color: 0x252d54, roughness: .52, metalness: .38 });
  const soil = new MeshStandardMaterial({ color: 0x5661a0, roughness: .66 });
  const structure = new MeshStandardMaterial({ color: 0xdddffa, roughness: .4, metalness: .24 });
  const mesh = (group, geometry, material, x, y, z) => {
    const object = new Mesh(geometry, material);
    object.position.set(x, y, z);
    group.add(object);
    return object;
  };
  centers.forEach(([x, y, z], index) => {
    const island = new Group();
    island.position.set(x, y, z);
    scene.add(island);
    const width = [2.65, 2.16, 1.83][index];
    const light = new MeshStandardMaterial({
      color: palettes[index], emissive: palettes[index], emissiveIntensity: .52, roughness: .34
    });

    const foundation = new Group();
    const deck = new Group();
    const tower = new Group();
    island.add(foundation, deck, tower);
    const base = mesh(foundation, new CylinderGeometry(width * .96, width * .7, .72, 6), edge, 0, -.44, 0);
    mesh(foundation, new CylinderGeometry(width * .7, width * .44, .45, 6), edge, 0, -1.03, 0);
    mesh(foundation, new CylinderGeometry(width * .96, width * .955, .035, 6), light, 0, -.125, 0);
    mesh(deck, new CylinderGeometry(width, width * .96, .18, 6), soil, 0, 0, 0);
    mesh(deck, new CylinderGeometry(.92, 1.07, .26, 6), edge, 0, .2, 0);

    const halo = mesh(deck, new RingGeometry(width * 1.1, width * 1.12, 72), light, 0, .03, 0);
    halo.rotation.x = -Math.PI / 2;
    halo.userData.reactive = true;
    const beacon = mesh(tower, new OctahedronGeometry(.16), light, 0, 2.15, 0);
    beacon.visible = false;
    beacon.userData.reactive = true;
    landmarks.push({ position: island.position, halo, island, foundation, tower, light, beacon });

    for (let facet = 0; facet < 6; facet++) {
      const angle = facet * Math.PI / 3;
      const brace = mesh(foundation, new BoxGeometry(.045, .45, .11), light,
        Math.cos(angle) * width * .75, base.position.y, Math.sin(angle) * width * .75);
      brace.rotation.y = -angle;
      const contour = mesh(deck, new RingGeometry(width * (.78 + facet * .027), width * (.784 + facet * .027), 6), light, 0, .095, 0);
      contour.rotation.x = -Math.PI / 2;
      contour.rotation.z = Math.PI / 2;
    }

    if (index === 0) {
      for (let row = 0; row < 4; row++) {
        const z = .7 - row * .47;
        mesh(tower, new BoxGeometry(1.23, .18, .38), light, 0, .34 + row * .15, z);
        const arch = mesh(tower, new TorusGeometry(.68, .065, 8, 28, Math.PI), structure, 0, .49 + row * .15, z);
        arch.rotation.y = .14;
      }
      for (const side of [-1, 1]) mesh(tower, new BoxGeometry(.21, .42, 1.95), structure, side * .88, .34, 0);
    } else if (index === 1) {
      for (let layer = 0; layer < 4; layer++) {
        const width = 1.55 - layer * .21;
        const slab = mesh(tower, new BoxGeometry(width, .15, width), layer === 2 ? light : structure, 0, .45 + layer * .37, 0);
        slab.rotation.y = Math.PI / 4 + layer * .2;
      }
      mesh(tower, new CylinderGeometry(.14, .19, 1.54, 6), light, 0, 1, 0);
    } else {
      const dome = mesh(tower, new ConeGeometry(.84, 1.75, 6), structure, 0, 1.25, 0);
      dome.rotation.y = Math.PI / 6;
      mesh(tower, new CylinderGeometry(.86, .86, .075, 6), light, 0, .44, 0);
      mesh(tower, new TorusGeometry(1.09, .027, 8, 60), light, 0, 1.33, 0).rotation.x = 1;
    }

    for (let step = 0; step < 6; step++) {
      const angle = step * Math.PI / 3 + .25;
      const radius = width * .74;
      mesh(deck, new CylinderGeometry(.04, .07, .25, 6), structure, Math.cos(angle) * radius, .2, Math.sin(angle) * radius);
      mesh(deck, new BoxGeometry(.105, .06, .105), light, Math.cos(angle) * radius, .35, Math.sin(angle) * radius);
    }
    for (const layer of [foundation, deck, tower]) batchStaticMeshes(layer);
  });

  const routes = [];
  const pathMaterial = new LineBasicMaterial({ color: 0x8f9cf7, transparent: true, opacity: .62 });
  for (let index = 0; index < centers.length; index++) {
    const start = new Vector3(...centers[index]);
    const end = new Vector3(...centers[(index + 1) % centers.length]);
    const between = new Vector3().addVectors(start, end).multiplyScalar(.5);
    between.y += 1.25;
    const curve = new QuadraticBezierCurve3(start, between, end);
    const line = new Line(new BufferGeometry().setFromPoints(curve.getPoints(40)), pathMaterial.clone());
    scene.add(line);
    routes.push({ curve, line });
  }

  const stars = Array.from({ length: 180 }, (_, index) => {
    const a = index * 2.399963;
    const radius = 5.8 + (index % 29) * .28;
    return new Vector3(Math.cos(a) * radius, (index % 31) * .14 - 3.3, Math.sin(a) * radius);
  });
  scene.add(new Points(new BufferGeometry().setFromPoints(stars), new PointsMaterial({
    color: new Color(0xa5b4ff), size: .05, transparent: true, opacity: .58
  })));
  const grid = new GridHelper(26, 26, 0x626dbe, 0x424c82);
  grid.position.y = -2.85;
  grid.material.transparent = true;
  grid.material.opacity = .22;
  scene.add(grid);
  return { landmarks, routes };
}

export function mountWorld(figure) {
  const viewport = figure.querySelector("[data-world-viewport]");
  const scene = new Scene();
  const saver = document.documentElement.dataset.epDataSaver === "low";
  const renderer = new WebGLRenderer({ alpha: true, antialias: !saver, powerPreference: "low-power" });
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.display = "block";
  viewport.append(renderer.domElement);
  const camera = new PerspectiveCamera(37, 1, .1, 90);
  const target = new Vector3(0, 0, -.55);
  const key = new DirectionalLight(0xffe9cb, 2.7);
  key.position.set(-3, 9, 4);
  const fill = new DirectionalLight(0x9894ff, 1.55);
  fill.position.set(6, 3, -6);
  scene.add(key, fill, new AmbientLight(0xc2d1ff, .9));
  const { changed, palette } = JSON.parse(figure.dataset.worldStatus);
  const palettes = palette.map((color) => Number.parseInt(color.slice(1), 16));
  const { landmarks, routes } = architecture(scene, palettes);
  const tracer = new Mesh(new OctahedronGeometry(.12), new MeshBasicMaterial());
  tracer.visible = false;
  scene.add(tracer);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const stations = [...figure.querySelectorAll("[data-world-station]")];
  const cards = [...figure.querySelectorAll("[data-world-card]")];
  const detail = figure.querySelector("[data-world-detail]");
  const reset = figure.querySelector("[data-world-reset]");
  const explode = figure.querySelector("[data-world-explode]");
  const announcement = figure.querySelector("[role=status]");
  const cameraGoal = overview.clone();
  const targetGoal = target.clone();
  camera.position.copy(cameraGoal);
  let selected = -1;
  let hovered = -1;
  let layerGoal = 0;
  let layers = 0;
  let signalStart = -Infinity;
  let frame = 0;
  let previousTime = 0;
  let visible = true;
  const maxPixels = saver ? 470000 : 1100000;
  let pendingHover = null;

  function draw() {
    camera.lookAt(target);
    renderer.render(scene, camera);
  }

  function schedule() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(update);
  }

  function update(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    if (pendingHover) {
      highlight(hit(pendingHover), false);
      pendingHover = null;
    }
    const still = reducedMotion.matches;
    const elapsed = Math.min(32, now - previousTime || 16);
    previousTime = now;
    const weight = still ? 1 : 1 - Math.exp(-elapsed / 105);
    camera.position.lerp(cameraGoal, weight);
    target.lerp(targetGoal, weight);
    layers += (layerGoal - layers) * weight;
    for (const [index, landmark] of landmarks.entries()) {
      const active = index === selected;
      const lit = active || index === hovered;
      landmark.foundation.position.y = -layers * .85;
      landmark.tower.position.y = layers * 1.05;
      landmark.light.emissiveIntensity = lit ? 1.15 : .42;
      landmark.halo.scale.setScalar(lit ? 1.08 : 1);
      landmark.beacon.visible = active;
      landmark.beacon.position.y = 2.2 + (still ? 0 : .15 * Math.sin(Math.max(0, now - signalStart) / 150));
    }
    const signal = (now - signalStart) / 980;
    tracer.visible = !still && selected >= 0 && signal < 1;
    if (tracer.visible) {
      const route = routes[(selected + routes.length - 1) % routes.length];
      tracer.material.color.setHex(palettes[selected]);
      route.curve.getPointAt(Math.max(0, signal), tracer.position);
      tracer.position.y += .16;
    }
    draw();
    const moving = camera.position.distanceToSquared(cameraGoal) > .0001 ||
      target.distanceToSquared(targetGoal) > .0001 || Math.abs(layers - layerGoal) > .004;
    if (moving || tracer.visible) schedule();
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1 ? 49 : 37;
    camera.updateProjectionMatrix();
    const ratio = Math.min(devicePixelRatio || 1, saver ? 1 : 1.55, Math.sqrt(maxPixels / (width * height)));
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    schedule();
  }
  resize();
  new ResizeObserver(resize).observe(viewport);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
      pendingHover = null;
    }
  }).observe(figure);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule();
  });

  function focus(index) {
    selected = index;
    signalStart = performance.now();
    const landmark = landmarks[index];
    if (landmark) {
      targetGoal.copy(landmark.position).add(new Vector3(0, .43 + layerGoal * .4, 0));
      cameraGoal.set(4.9, 4.8 + layerGoal * .28, 8.25).add(landmark.position);
    } else {
      cameraGoal.copy(overview);
      targetGoal.set(0, 0, -.55);
    }
    figure.dataset.worldSelection = index < 0 ? "overview" : String(index);
    stations.forEach((station, i) => station.setAttribute("aria-pressed", String(index === i)));
    cards.forEach((card, i) => { card.hidden = index !== i; });
    detail.hidden = index < 0;
    reset.setAttribute("aria-pressed", String(index < 0));
    announcement.textContent = index < 0 ? changed : stations[index].textContent.trim();
    routes.forEach(({ line }, i) => {
      const lit = index >= 0 && (i === index || (i + 1) % routes.length === index);
      line.material.color.setHex(lit ? palettes[index] : 0x8f9cf7);
      line.material.opacity = lit ? .95 : .42;
    });
    schedule();
  }

  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const islands = landmarks.map(({ island }) => island);
  function hit(event) {
    const rect = viewport.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    raycaster.setFromCamera(pointer, camera);
    let object = raycaster.intersectObjects(islands)[0]?.object;
    while (object && !islands.includes(object)) object = object.parent;
    return islands.indexOf(object);
  }

  function highlight(index, redraw = true) {
    if (hovered === index) return;
    hovered = index;
    stations.forEach((station, i) => station.toggleAttribute("data-world-highlight", index === i));
    viewport.style.cursor = index < 0 ? "" : "pointer";
    if (redraw) schedule();
  }

  const orbit = new Spherical();
  const orbitOffset = new Vector3();
  let gesture;
  viewport.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, index: hit(event), moving: false };
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!gesture || event.pointerId !== gesture.id) {
      pendingHover = event;
      schedule();
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moving && Math.hypot(dx, dy) < 6) return;
    if (!gesture.moving) {
      gesture.moving = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.dataset.worldDragging = "";
      highlight(-1);
      targetGoal.copy(target);
      cameraGoal.copy(camera.position);
    }
    orbit.setFromVector3(orbitOffset.copy(cameraGoal).sub(targetGoal));
    orbit.theta -= dx * .009;
    orbit.phi = Math.max(.3, Math.min(1.38, orbit.phi - dy * .009));
    cameraGoal.setFromSpherical(orbit).add(targetGoal);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    schedule();
  });
  const finish = (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (event.type === "pointerup" && !gesture.moving && gesture.index >= 0) focus(gesture.index);
    gesture = null;
    delete viewport.dataset.worldDragging;
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) viewport.addEventListener(type, finish);
  viewport.addEventListener("pointerleave", () => {
    if (!gesture?.moving) gesture = null;
    pendingHover = null;
    highlight(-1);
  });

  stations.forEach((station, index) => {
    station.addEventListener("click", () => focus(index));
    station.addEventListener("pointerenter", () => highlight(index));
    station.addEventListener("pointerleave", () => highlight(-1));
    station.addEventListener("keydown", (event) => {
      const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      const next = (index + direction + stations.length) % stations.length;
      stations[next].focus();
      focus(next);
    });
  });
  reset.addEventListener("click", () => focus(-1));
  explode.addEventListener("click", () => {
    layerGoal = 1 - layerGoal;
    const active = layerGoal === 1;
    if (selected >= 0) {
      targetGoal.y += active ? .4 : -.4;
      cameraGoal.y += active ? .28 : -.28;
    }
    const label = active ? explode.dataset.worldAssembleLabel : explode.dataset.worldExplodeLabel;
    explode.setAttribute("aria-pressed", String(active));
    explode.setAttribute("aria-label", label);
    explode.textContent = label;
    figure.toggleAttribute("data-world-layers", active);
    schedule();
  });

  figure.querySelector(".ep-world-stations").hidden = false;
  figure.querySelector("[data-world-hint]").hidden = false;
  reset.hidden = explode.hidden = false;
}
