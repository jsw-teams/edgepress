import { localeFamily } from "../i18n.js";

const names = {
  en: ["Load 3D viewer", "Loading 3D viewer", "The 3D viewer is unavailable.", "Rotate left", "Rotate right", "Zoom in", "Zoom out", "Reset view"],
  "zh-CN": ["加载 3D 查看器", "正在加载 3D 查看器", "无法使用 3D 查看器。", "向左旋转", "向右旋转", "放大", "缩小", "重置视角"],
  "zh-TW": ["載入 3D 檢視器", "正在載入 3D 檢視器", "無法使用 3D 檢視器。", "向左旋轉", "向右旋轉", "放大", "縮小", "重設視角"],
  ja: ["3D ビューアーを読み込む", "3D ビューアーを読み込み中", "3D ビューアーを利用できません。", "左に回転", "右に回転", "拡大", "縮小", "表示をリセット"]
};

export function registerScene3d(api, options) {
  api.addComponent("scene-3d", {
    attributes: {
      label: { type: "string" },
      shape: { type: "enum", values: ["box", "sphere", "torus"] },
      color: { type: "string" },
      model: { type: "string" }
    },
    render({ attrs, body, language, html, escapeHtml }) {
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
