import { localeFamily } from "../i18n.js";

const names = {
  en: ["Load 3D viewer", "Loading 3D viewer", "Rotate left", "Rotate right", "Zoom in", "Zoom out", "Reset view"],
  "zh-CN": ["加载 3D 查看器", "正在加载 3D 查看器", "向左旋转", "向右旋转", "放大", "缩小", "重置视角"],
  "zh-TW": ["載入 3D 檢視器", "正在載入 3D 檢視器", "向左旋轉", "向右旋轉", "放大", "縮小", "重設視角"],
  ja: ["3D ビューアーを読み込む", "3D ビューアーを読み込み中", "左に回転", "右に回転", "拡大", "縮小", "表示をリセット"]
};

function layout(settings, { attrs, body, language, html, escapeHtml }) {
  const { steps, design = "press" } = { ...settings, ...settings?.locales?.[String(language).toLowerCase()] };
  if (!attrs.label?.trim() || !Array.isArray(steps) || steps.length !== 3 ||
      steps.some((step) => !step?.label || !step.description)) {
    throw new Error("A scene-3d layout requires a label and three described steps");
  }
  const [load, loading] = names[localeFamily(language)];
  if (!["press", "lab", "journal", "workshop", "fieldbook", "media", "status"].includes(design)) {
    throw new Error("Unknown scene-3d layout design");
  }
  const preview = html("div", { class: "ep-layout-stack" }, steps.map(({ label }, index) =>
    html("div", { class: "ep-layout-layer", "data-layer-index": String(index) }, [
      html("strong", {}, escapeHtml(label)),
      html("span", { class: "ep-layout-layer-mark" }, ""),
      html("span", { class: "ep-layout-layer-rule" }, "")
    ].join(""))
  ).join(""));
  return html("figure", {
    class: `ep-layout-lab ep-layout-lab--${design}`, "data-ep-component": "scene-3d", "data-scene-layout": design,
    "aria-label": attrs.label, "data-layout-active": "2", "data-layout-labels": JSON.stringify({ loading })
  }, [
    html("div", { class: "ep-layout-display", "data-layout-display": "", "aria-hidden": "true" }, preview),
    html("div", { class: "ep-layout-lab-panel" }, [
      html("div", { role: "group", "aria-label": attrs.label, hidden: "", "data-layout-controls": "" }, steps.map(({ label }, index) =>
        html("button", { type: "button", "data-layout-step": String(index), "aria-pressed": String(index === 2) }, escapeHtml(label))
      ).join("")),
      html("div", { class: "ep-layout-lab-operate" }, [
        html("button", { type: "button", hidden: "", "data-layout-load": "" }, escapeHtml(load)),
        html("button", { type: "button", hidden: "", "data-ep-sound-switch": "", "aria-label": "Interface sound", "aria-pressed": "false" }, ""),
        html("span", { role: "status", class: "ep-layout-status" }, "")
      ].join("")),
      html("dl", { class: "ep-layout-steps" }, steps.map(({ label, description }, index) =>
        html("div", { "data-layout-note": String(index) }, html("dt", {}, escapeHtml(label)) + html("dd", {}, escapeHtml(description)))
      ).join(""))
    ].join("")),
    body && html("figcaption", {}, body)
  ].filter(Boolean).join(""));
}

export function registerScene3d(api, options) {
  api.addComponent("scene-3d", {
    attributes: {
      label: { type: "string" },
      mode: { type: "enum", values: ["viewer", "layout"] },
      shape: { type: "enum", values: ["box", "sphere", "torus"] },
      color: { type: "string" },
      model: { type: "string" }
    },
    render({ attrs, body, language, html, escapeHtml }) {
      if (attrs.mode === "layout") return layout(options.layout, { attrs, body, language, html, escapeHtml });
      const { label, color = "#5575ba", shape = "box", model } = { ...options, ...attrs };
      if (typeof label !== "string" || !label.trim()) throw new Error("scene-3d requires a descriptive label");
      if (!/^#[a-f\d]{6}$/i.test(color)) throw new Error("scene-3d color must be a six-digit hex color");
      if (!["box", "sphere", "torus"].includes(shape)) throw new Error("scene-3d shape must be box, sphere, or torus");
      if (model !== undefined && !/^\/(?!\/)[\w./%~-]+\.glb$/i.test(model)) throw new Error("scene-3d model must be a local .glb path");
      const family = localeFamily(language);
      const [load, loading, ...controls] = options.labels?.[language] ?? options.labels?.[family] ?? names[family];
      const actions = ["left", "right", "in", "out", "reset"];
      return html("figure", {
        class: "ep-scene", "aria-label": label, "data-ep-component": "scene-3d",
        "data-scene-shape": shape, style: `--scene-color:${color}`,
        "data-scene": JSON.stringify({ shape, color, model, loading })
      }, [
        html("div", { class: "ep-scene-viewport", "data-scene-viewport": "" },
          html("div", { class: "ep-scene-model", "aria-hidden": "true" },
            [0, 1, 2, 3].map((side) => html("i", { "data-side": String(side) }, "")).join(""))),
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
