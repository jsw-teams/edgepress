import {
  AmbientLight, Box3, BoxGeometry, DirectionalLight, Group, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

async function createObject({ shape, color, model }) {
  if (model) {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    return (await new GLTFLoader().loadAsync(model)).scene;
  }
  const geometry = shape === "sphere" ? new SphereGeometry(1, 32, 24)
    : shape === "torus" ? new TorusGeometry(0.75, 0.3, 24, 48) : new BoxGeometry(1.5, 1.5, 1.5);
  return new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.65 }));
}

export async function mountScene(figure, settings) {
  const viewport = figure.querySelector("[data-scene-viewport]");
  const saver = document.documentElement.dataset.epDataSaver === "low";
  const renderer = new WebGLRenderer({ alpha: true, antialias: !saver, powerPreference: "low-power" });
  let object;
  try {
    object = await createObject(settings);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  const bounds = new Box3().setFromObject(object);
  const size = bounds.getSize(new Vector3()).length();
  const pivot = new Group();
  pivot.add(object);
  if (Number.isFinite(size) && size > 0) {
    const scale = 3 / size;
    pivot.scale.setScalar(scale);
    pivot.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-scale);
  }
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(3, 2, 4.5);
  const key = new DirectionalLight(0xffffff, 2.5);
  key.position.set(3, 4, 5);
  scene.add(pivot, key, new AmbientLight(0xffffff, 1.4));
  renderer.domElement.setAttribute("aria-hidden", "true");
  viewport.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.saveState();
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  const resize = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width <= 0 || height <= 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, saver ? 1 : 1.55, Math.sqrt(950000 / (width * height))));
    renderer.setSize(width, height, false);
    draw();
  });
  resize.observe(viewport);

  const actions = figure.querySelector(".ep-scene-actions");
  actions.hidden = false;
  actions.addEventListener("click", (event) => {
    const action = event.target.closest("[data-scene-action]")?.dataset.sceneAction;
    if (action === "reset") {
      controls.reset();
      return;
    }
    if (action === "left" || action === "right") {
      camera.position.applyAxisAngle(camera.up, action === "left" ? -Math.PI / 8 : Math.PI / 8);
    } else if (action === "in" || action === "out") {
      camera.position.setLength(Math.max(2.8, Math.min(14, camera.position.length() * (action === "in" ? 0.8 : 1.25))));
    }
    controls.update();
    draw();
  });
}
