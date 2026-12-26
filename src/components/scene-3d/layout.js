import {
  AmbientLight, BoxGeometry, CanvasTexture, Color, DirectionalLight, Mesh,
  Group, MeshStandardMaterial, PerspectiveCamera, Scene, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer
} from "three";

const stock = "#f3eee2";
const ink = "#262928";
const cobalt = "#3549a8";
const clay = "#ca613e";

function artwork(paint) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 864;
  const pen = canvas.getContext("2d");
  pen.fillStyle = stock;
  pen.fillRect(0, 0, 768, 864);
  paint(pen);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function marks(pen, x, y, widths, color) {
  pen.fillStyle = color;
  widths.forEach((width, index) => pen.fillRect(x, y + index * 27, width, 8));
}

function createSheets(scene, design, names) {
  const designs = {
    lab: ["#e2ebf1", "#455b66", "#297a86", 2.85, 2.3, "tiles"],
    journal: ["#f0e6d8", "#414134", "#903d29", 2.55, 3.55, "columns"],
    workshop: ["#dceee9", "#183e3b", "#c67843", 3.25, 2.4, "blocks"],
    fieldbook: ["#f7eacc", "#523820", "#75532d", 2.78, 3.45, "rules"],
    media: ["#ece6f7", "#3c315f", "#8043a8", 3.45, 2.65, "frames"],
    status: ["#e1edf2", "#263c57", "#16746e", 3.5, 2.1, "signal"]
  };
  const preset = designs[design];
  if (preset) {
    const [paper, foreground, accent, width, height, style] = preset;
    const shape = new BoxGeometry(width, height, .14);
    const edge = new MeshStandardMaterial({ color: foreground, roughness: .84 });
    const base = new MeshStandardMaterial({ color: paper, roughness: .82 });
    const relief = new MeshStandardMaterial({ color: accent, roughness: .69 });
    const tile = (group, x, y, w, h, depth) => {
      const mesh = new Mesh(new BoxGeometry(w, h, depth), relief);
      mesh.position.set(x, y, .075 + depth / 2);
      group.add(mesh);
    };
    return names.map((name, index) => {
      const texture = artwork((pen) => {
        pen.fillStyle = paper; pen.fillRect(0, 0, 768, 864);
        pen.fillStyle = foreground; pen.font = "700 66px system-ui";
        pen.fillText(name, 50, 145, 670);
        marks(pen, 53, 723, [320, 250], foreground);
      });
      const face = new MeshStandardMaterial({ map: texture, roughness: .79 });
      const group = new Group();
      group.add(new Mesh(shape, [edge, edge, edge, edge, face, base]));
      if (style === "tiles") {
        for (let i = 0; i <= index; i++) tile(group, (i - index / 2) * .71, -.04, .49, .76, .13 + .09 * i);
      } else if (style === "columns") {
        for (let col = 0; col < 2; col++) for (let row = 0; row < 4; row++) {
          tile(group, col ? .46 : -.47, .47 - row * .28, .58 - (row + index) % 3 * .09, .05, .065);
        }
      } else if (style === "blocks") {
        for (let i = 0; i < 3; i++) {
          const riser = .18 + (i + index) % 3 * .17;
          tile(group, -.82 + i * .81, -.17, .5, .7, riser);
        }
      } else if (style === "rules") {
        for (let row = 0; row < 5; row++) {
          tile(group, -.06, .53 - row * .27, 1.84 - row % 2 * .28, .035, .045);
        }
        tile(group, -.99, -.01, .035, 1.28, .08 + index * .045);
      } else if (style === "frames") {
        const frame = new Mesh(new TorusGeometry(.54 + .04 * index, .065, 6, 4), relief);
        frame.rotation.z = Math.PI / 4;
        frame.position.set(0, -.12, .16);
        group.add(frame);
        tile(group, .32, -.25, .23, .21, .14);
      } else {
        for (let i = 0; i < 8; i++) {
          const h = .18 + ((i + index * 2) % 5) * .12;
          tile(group, -1.15 + i * .33, -.34 + h / 2, .16, h, .12);
        }
      }
      scene.add(group);
      return group;
    });
  }
  const cover = artwork((pen) => {
    pen.fillStyle = cobalt;
    pen.fillRect(0, 0, 768, 14);
    pen.fillRect(52, 70, 96, 12);
    pen.font = "700 118px Georgia";
    pen.fillStyle = ink;
    pen.fillText("Canvas", 45, 232);
    marks(pen, 55, 292, [540, 440, 280], "#777b76");
    pen.fillStyle = "#e4d6bf";
    pen.fillRect(55, 412, 656, 370);
    pen.fillStyle = clay;
    pen.fillRect(85, 453, 222, 280);
    pen.fillStyle = "#efca9e";
    pen.beginPath(); pen.arc(196, 593, 73, 0, Math.PI * 2); pen.fill();
    marks(pen, 350, 483, [285, 245, 271, 229, 130], "#666c65");
    pen.fillStyle = cobalt;
    pen.fillRect(350, 676, 130, 28);
  });
  const source = artwork((pen) => {
    pen.fillStyle = ink;
    pen.font = "600 42px monospace";
    pen.fillText("page.md", 56, 112);
    pen.fillStyle = cobalt;
    pen.font = "500 34px monospace";
    pen.fillText("# Canvas", 56, 235);
    marks(pen, 58, 295, [510, 580, 430], "#868a81");
    pen.fillStyle = clay;
    pen.fillText("[link](/docs/)", 56, 445);
    marks(pen, 58, 515, [510, 370, 420], "#868a81");
  });
  const blocks = artwork((pen) => {
    pen.strokeStyle = cobalt;
    pen.setLineDash([13, 8]);
    for (const [x, y, width, height] of [[48, 70, 674, 210], [48, 312, 674, 102], [48, 450, 275, 302], [353, 450, 369, 302]]) {
      pen.lineWidth = 4;
      pen.strokeRect(x, y, width, height);
    }
    marks(pen, 80, 121, [438, 315, 380], cobalt);
    marks(pen, 80, 349, [440, 355], "#6e756f");
    pen.fillStyle = clay;
    pen.fillRect(80, 485, 210, 225);
    marks(pen, 385, 497, [293, 242, 265, 130], cobalt);
  });
  const edge = new MeshStandardMaterial({ color: "#d7cbbb", roughness: .94 });
  const geometry = new BoxGeometry(3.15, 3.55, .065);
  return [source, blocks, cover].map((map) => {
    const face = new MeshStandardMaterial({ map, roughness: .88 });
    const sheet = new Mesh(geometry, [edge, edge, edge, edge, face, edge]);
    scene.add(sheet);
    return sheet;
  });
}

const poses = [
  [[.12, 0, .55, 0, -.22, .08], [1.15, -.07, -.15, .12, -.24, -.14], [.8, -.3, -.6, .1, -.2, -.17]],
  [[-1.47, .14, -.36, .1, .43, .12], [0, .12, .26, -.08, -.12, .035], [1.5, -.09, -.32, .09, -.44, -.11]],
  [[-.75, -.12, -.38, -.08, -.25, .14], [-.24, -.05, -.12, -.05, -.32, .07], [.38, .04, .32, -.08, -.34, -.045]]
];

export function mountLayout(figure, initial) {
  const host = figure.querySelector("[data-layout-display]");
  const controls = figure.querySelector("[data-layout-controls]");
  const steps = [...controls.querySelectorAll("[data-layout-step]")];
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.append(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, .1, 50);
  camera.position.set(.05, .18, 9.6);
  camera.lookAt(new Vector3(0, 0, 0));
  const light = new DirectionalLight(new Color("#ffefe0"), 1.7);
  light.position.set(2, 5, 7);
  scene.add(light, new AmbientLight(0xffffff, 1.45));
  const sheets = createSheets(scene, figure.dataset.sceneLayout, steps.map((step) => step.textContent));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let selected = initial;
  let frame = 0;
  let previousTime = 0;
  let onscreen = true;

  function pose(weight) {
    let moving = false;
    for (const [index, sheet] of sheets.entries()) {
      const [x, y, z, rx, ry, rz] = poses[selected][index];
      for (const [vector, axis, goal] of [
        [sheet.position, "x", x], [sheet.position, "y", y], [sheet.position, "z", z],
        [sheet.rotation, "x", rx], [sheet.rotation, "y", ry], [sheet.rotation, "z", rz]
      ]) {
        const difference = goal - vector[axis];
        if (Math.abs(difference) < .002) vector[axis] = goal;
        else {
          vector[axis] += difference * weight;
          moving = true;
        }
      }
    }
    return moving;
  }

  function render(time) {
    frame = 0;
    if (!onscreen || document.hidden) return;
    const weight = reduced.matches ? 1 : 1 - Math.exp(-Math.min(34, time - previousTime || 16) / 85);
    previousTime = time;
    const moving = pose(weight);
    renderer.render(scene, camera);
    if (moving && weight !== 1) schedule();
  }
  function schedule() {
    if (!frame && onscreen && !document.hidden) frame = requestAnimationFrame(render);
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = width / height < .9 ? 46 : 35;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.4, Math.sqrt(780000 / (width * height))));
    renderer.setSize(width, height, false);
    schedule();
  }
  new ResizeObserver(resize).observe(host);
  new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    if (onscreen) schedule();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(figure);
  document.addEventListener("visibilitychange", schedule);
  pose(1);
  resize();
  return (index) => { selected = index; schedule(); };
}
