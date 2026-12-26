import { localeFamily } from "../i18n.js";

const names = {
  en: ["Load 3D viewer", "Loading 3D viewer", "The 3D viewer is unavailable.", "Rotate left", "Rotate right", "Zoom in", "Zoom out", "Reset view"],
  "zh-CN": ["加载 3D 查看器", "正在加载 3D 查看器", "无法使用 3D 查看器。", "向左旋转", "向右旋转", "放大", "缩小", "重置视角"],
  "zh-TW": ["載入 3D 檢視器", "正在載入 3D 檢視器", "無法使用 3D 檢視器。", "向左旋轉", "向右旋轉", "放大", "縮小", "重設視角"],
  ja: ["3D ビューアーを読み込む", "3D ビューアーを読み込み中", "3D ビューアーを利用できません。", "左に回転", "右に回転", "拡大", "縮小", "表示をリセット"]
};

const worldLabels = {
  en: ["Explore", "Overview", "Explode layers", "Assemble layers", "Open section", "Drag to orbit · Select a station to explore", "View changed"],
  "zh-CN": ["场景导航", "全景", "拆解地层", "合拢地层", "进入栏目", "拖动旋转 · 选中站点查看", "视角已切换"],
  "zh-TW": ["場景導覽", "全景", "拆解地層", "合攏地層", "進入欄目", "拖曳旋轉 · 選取站點查看", "視角已切換"],
  ja: ["シーン案内", "全景", "レイヤーを分解", "レイヤーを戻す", "セクションを開く", "ドラッグで回転・地点を選択", "視点が切り替わりました"]
};

function world(settings, { attrs, body, language, html, escapeHtml }) {
  const locale = String(language || "en").toLowerCase();
  const family = localeFamily(language);
  const translated = settings?.locales?.[locale] ?? settings?.locales?.[family];
  const { places = [], poster, reset, palette, activation, labels = {} } = { ...settings, ...translated };
  if (!attrs.label?.trim() || !Array.isArray(places) || places.length !== 3) {
    throw new Error("A scene-3d world requires a label and three destinations");
  }
  const destinations = places.map(({ label, href, description = "" }) => {
    if (typeof label !== "string" || !label.trim() || typeof href !== "string" || !/^\/(?!\/)[^\s\\]*$/.test(href)) {
      throw new Error("Scene destinations require a label and a site-relative URL");
    }
    return { label, href, description };
  });
  const colors = palette ?? ["#94fae9", "#d6ccff", "#ffdab1"];
  if (!Array.isArray(colors) || colors.length !== 3 || !colors.every((color) => /^#[a-f0-9]{6}$/i.test(color))) {
    throw new Error("Scene palette must contain three six-digit hex colors");
  }
  const [load, loading, unavailable] = names[family];
  const [navigation, overview, explode, assemble, enter, controlsHint, changed] = worldLabels[family];
  if (poster && !/^\/(?!\/)[\w./%~-]+\.(?:webp|png|jpe?g)$/i.test(poster)) throw new Error("Scene poster must be a site-relative image");
  const preview = poster ? html("img", {
    src: poster, alt: "", class: "ep-world-poster", "data-ep-essential": "", fetchpriority: "high"
  }) : "";
  const links = destinations.map(({ label, href }, index) =>
    html("a", { href, "data-world-place": String(index) }, escapeHtml(label))).join("");
  const stations = destinations.map(({ label }, index) => html("button", {
    type: "button", "data-world-station": String(index), "aria-pressed": "false"
  }, escapeHtml(label))).join("");
  const text = (name, fallback) => escapeHtml(labels[name] || fallback);
  return html("figure", {
    class: "ep-world", "data-ep-component": "scene-3d", "data-scene-world": "",
    "aria-label": attrs.label, "data-world-manual": activation === "manual" ? "" : null, "data-world-status": JSON.stringify({ loading, unavailable, changed, palette: colors }),
    style: colors.map((color, index) => `--world-station-${index}: ${color}`).join(";")
  }, [
    html("div", { class: "ep-world-viewport", "data-world-viewport": "", "aria-hidden": "true" }, preview),
    html("div", { class: "ep-world-console" }, [
      html("div", { class: "ep-world-console-main" }, [
        html("p", { class: "ep-world-hint", hidden: "", "data-world-hint": "" }, text("hint", controlsHint)),
        html("nav", { class: "ep-world-links", "aria-label": attrs.label }, links),
        html("div", { class: "ep-world-stations", role: "group", "aria-label": labels.navigation || navigation, hidden: "" }, stations),
        html("div", { class: "ep-world-tools" }, [
          html("button", { type: "button", hidden: "", "data-world-load": "" }, escapeHtml(load)),
          html("button", { type: "button", hidden: "", "data-world-reset": "", "aria-pressed": "true" }, escapeHtml(reset || overview)),
          html("button", {
            type: "button", hidden: "", "data-world-explode": "", "aria-pressed": "false",
            "aria-label": labels.explode || explode, "data-world-explode-label": labels.explode || explode,
            "data-world-assemble-label": labels.assemble || assemble
          }, text("explode", explode))
        ].join("")),
        html("span", { class: "ep-world-status", role: "status" }, "")
      ].join("")),
      html("div", { class: "ep-world-detail", hidden: "", "data-world-detail": "" }, destinations.map(({ label, description, href }, index) =>
        html("div", { hidden: "", "data-world-card": String(index) }, [
          html("strong", {}, escapeHtml(label)),
          description && html("p", {}, escapeHtml(description)),
          html("a", { href, "data-world-enter": String(index) }, `${text("enter", enter)} <span aria-hidden="true">↗</span>`)
        ].filter(Boolean).join(""))).join(""))
    ].join("")),
    body && html("figcaption", {}, body)
  ].filter(Boolean).join(""));
}

export function registerScene3d(api, options) {
  api.addComponent("scene-3d", {
    attributes: {
      label: { type: "string" },
      mode: { type: "enum", values: ["viewer", "world"] },
      shape: { type: "enum", values: ["box", "sphere", "torus"] },
      color: { type: "string" },
      model: { type: "string" }
    },
    render({ attrs, body, language, html, escapeHtml }) {
      if (attrs.mode === "world") return world(options.world, { attrs, body, language, html, escapeHtml });
      const { label, color = "#5575ba", shape = "box", model } = { ...options, ...attrs };
      if (typeof label !== "string" || !label.trim()) throw new Error("scene-3d requires a descriptive label");
      if (!/^#[a-f\d]{6}$/i.test(color)) throw new Error("scene-3d color must be a six-digit hex color");
      if (!["box", "sphere", "torus"].includes(shape)) throw new Error("scene-3d shape must be box, sphere, or torus");
      if (model !== undefined && !/^\/(?!\/)[\w./%~-]+\.glb$/i.test(model)) throw new Error("scene-3d model must be a local .glb path");
      const family = localeFamily(language);
      const [load, loading, unavailable, ...controls] = options.labels?.[language] ?? options.labels?.[family] ?? names[family];
      const actions = ["left", "right", "in", "out", "reset"];
      return html("figure", {
        class: "ep-scene", "aria-label": label, "data-ep-component": "scene-3d",
        "data-scene": JSON.stringify({ shape, color, model, loading, unavailable })
      }, [
        html("div", { class: "ep-scene-viewport", "data-scene-viewport": "" }, ""),
        html("button", { type: "button", hidden: "", "data-scene-load": "" }, escapeHtml(load)),
        html("div", { class: "ep-scene-actions", hidden: "" }, actions.map((action, index) =>
          html("button", { type: "button", "data-scene-action": action }, escapeHtml(controls[index]))).join("")),
        html("p", { class: "ep-scene-status", role: "status" }, ""),
        body && html("figcaption", {}, body)
      ].filter(Boolean).join(""));
    }
  });
  api.addAsset({ path: new URL("./client.js", import.meta.url), type: "js", bundle: true, component: "scene-3d" });
  api.addAsset({ path: new URL("./scene.css", import.meta.url), type: "css", component: "scene-3d" });
}
