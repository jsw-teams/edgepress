import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  Group, Line, LineBasicMaterial, Mesh, MeshStandardMaterial, PerspectiveCamera, Points, PointsMaterial, Raycaster, Vector2,
  QuadraticBezierCurve3, RingGeometry, Scene, TorusGeometry, Vector3, WebGLRenderer
} from "three";

const overview = new Vector3(9.6, 9.8, 14.3);
const centers = [[-3.2, 0, .9], [2.7, .65, -.9], [-.65, .1, -4.45]];
const palettes = [0x68ead8, 0xced0ff, 0xffc997];

function architecture(scene) {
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

    mesh(island, new CylinderGeometry(width, width * .96, .18, 6), soil, 0, 0, 0);
    mesh(island, new CylinderGeometry(width * .96, width * .7, .72, 6), edge, 0, -.44, 0);
    mesh(island, new CylinderGeometry(width * .7, width * .44, .45, 6), edge, 0, -1.03, 0);
    mesh(island, new CylinderGeometry(width * .96, width * .955, .035, 6), light, 0, -.125, 0);
    mesh(island, new CylinderGeometry(.92, 1.07, .26, 6), edge, 0, .2, 0);

    const halo = mesh(island, new RingGeometry(width * 1.08, width * 1.09, 72), light, 0, .03, 0);
    halo.rotation.x = -Math.PI / 2;
    landmarks.push({ position: island.position, halo, island });

    if (index === 0) {
      for (let row = 0; row < 4; row++) {
        const z = .7 - row * .47;
        mesh(island, new BoxGeometry(1.23, .18, .38), light, 0, .34 + row * .15, z);
        const arch = mesh(island, new TorusGeometry(.68, .065, 8, 28, Math.PI), structure, 0, .49 + row * .15, z);
        arch.rotation.y = .14;
      }
      for (const side of [-1, 1]) mesh(island, new BoxGeometry(.21, .42, 1.95), structure, side * .88, .34, 0);
    } else if (index === 1) {
      for (let layer = 0; layer < 4; layer++) {
        const width = 1.55 - layer * .21;
        const slab = mesh(island, new BoxGeometry(width, .15, width), layer === 2 ? light : structure, 0, .45 + layer * .37, 0);
        slab.rotation.y = Math.PI / 4 + layer * .2;
      }
      mesh(island, new CylinderGeometry(.14, .19, 1.54, 6), light, 0, 1, 0);
    } else {
      const dome = mesh(island, new ConeGeometry(.84, 1.75, 6), structure, 0, 1.25, 0);
      dome.rotation.y = Math.PI / 6;
      mesh(island, new CylinderGeometry(.86, .86, .075, 6), light, 0, .44, 0);
      mesh(island, new TorusGeometry(1.09, .027, 8, 60), light, 0, 1.33, 0).rotation.x = 1;
    }

    for (let step = 0; step < 6; step++) {
      const angle = step * Math.PI / 3 + .25;
      const radius = width * .74;
      mesh(island, new CylinderGeometry(.04, .07, .25, 6), structure, Math.cos(angle) * radius, .2, Math.sin(angle) * radius);
      mesh(island, new BoxGeometry(.105, .06, .105), light, Math.cos(angle) * radius, .35, Math.sin(angle) * radius);
    }
  });

  const pathMaterial = new LineBasicMaterial({ color: 0x8f9cf7, transparent: true, opacity: .62 });
  for (let index = 0; index < centers.length; index++) {
    const start = new Vector3(...centers[index]);
    const end = new Vector3(...centers[(index + 1) % centers.length]);
    const between = new Vector3().addVectors(start, end).multiplyScalar(.5);
    between.y += 1.25;
    const points = new QuadraticBezierCurve3(start, between, end).getPoints(40);
    scene.add(new Line(new BufferGeometry().setFromPoints(points), pathMaterial));
  }

  const stars = Array.from({ length: 180 }, (_, index) => {
    const a = index * 2.399963;
    const radius = 5.8 + (index % 29) * .28;
    return new Vector3(Math.cos(a) * radius, (index % 31) * .14 - 3.3, Math.sin(a) * radius);
  });
  scene.add(new Points(new BufferGeometry().setFromPoints(stars), new PointsMaterial({
    color: new Color(0xa5b4ff), size: .05, transparent: true, opacity: .58
  })));
  return landmarks;
}

export function mountWorld(figure) {
  const viewport = figure.querySelector("[data-world-viewport]");
  const scene = new Scene();
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65));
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
  const landmarks = architecture(scene);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  camera.position.copy(overview);
  let selected = -1;
  let motion;
  const draw = () => {
    camera.lookAt(target);
    renderer.render(scene, camera);
  };
  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1 ? 51 : 37;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }
  resize();
  new ResizeObserver(resize).observe(viewport);

  function focus(index) {
    if (selected === index) return;
    selected = index;
    const destination = landmarks[index]?.position || new Vector3(0, 0, -.55);
    const end = index < 0 ? overview : new Vector3(8.8, 7.2, 12.6).add(destination);
    for (const [i, landmark] of landmarks.entries()) landmark.halo.scale.setScalar(i === index ? 1.13 : 1);
    cancelAnimationFrame(motion);
    const from = camera.position.clone();
    const lastTarget = target.clone();
    const started = performance.now();
    const move = (now) => {
      const progress = reducedMotion.matches ? 1 : Math.min(1, (now - started) / 560);
      const step = 1 - (1 - progress) ** 3;
      camera.position.lerpVectors(from, end, step);
      target.lerpVectors(lastTarget, destination, step);
      draw();
      if (progress < 1) motion = requestAnimationFrame(move);
    };
    motion = requestAnimationFrame(move);
  }

  const links = [...figure.querySelectorAll("[data-world-place]")];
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
  viewport.addEventListener("pointermove", (event) => {
    viewport.style.cursor = hit(event) >= 0 ? "pointer" : "";
  });
  viewport.addEventListener("click", (event) => {
    const index = hit(event);
    if (index >= 0) links[index].click();
  });
  const reset = figure.querySelector("[data-world-reset]");
  links.forEach((link, index) => {
    link.addEventListener("pointerenter", () => focus(index));
    link.addEventListener("focus", () => focus(index));
  });
  reset.hidden = false;
  reset.addEventListener("click", () => focus(-1));
}
