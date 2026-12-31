import { localeFamily } from "../i18n.js";
import { resolveSpatialConfig } from "./config.js";

const SPATIAL_MESSAGES = {
  en: {
    dragToOrbit: "Drag or use arrow keys to rotate 3D view",
    pauseMotion: "Pause",
    resumeMotion: "Rotate",
    resetView: "Reset",
    wireframe: "Wire",
    flipToBack: "Flip to back",
    flipToFront: "Flip to front",
    prevSlide: "Previous item",
    nextSlide: "Next item",
    enable3d: "Enable 3D view",
    dataSaverPaused: "3D animation paused in data-saver mode",
    reducedMotionPaused: "3D motion reduced per system preference",
    cubeFace: "Face",
    materials: { metallic: "Metal", glass: "Glass", "jade-sss": "Jade", ceramic: "Ceramic", hologram: "Holo", clay: "Clay", toon: "Toon", "neon-wire": "Wire" }
  },
  "zh-CN": {
    dragToOrbit: "拖动或使用方向键旋转 3D 视图",
    pauseMotion: "暂停",
    resumeMotion: "旋转",
    resetView: "重置",
    wireframe: "线框",
    flipToBack: "翻转查看背面",
    flipToFront: "翻转回正面",
    prevSlide: "上一项",
    nextSlide: "下一项",
    enable3d: "启用 3D 视图",
    dataSaverPaused: "省流模式下已暂停 3D 动画",
    reducedMotionPaused: "已按系统设置减弱 3D 动效",
    cubeFace: "面",
    materials: { metallic: "金属", glass: "玻璃", "jade-sss": "玉石", ceramic: "白瓷", hologram: "全息", clay: "黏土", toon: "卡通", "neon-wire": "线框" }
  },
  "zh-TW": {
    dragToOrbit: "拖曳或使用方向鍵旋轉 3D 檢視",
    pauseMotion: "暫停",
    resumeMotion: "旋轉",
    resetView: "重設",
    wireframe: "線框",
    flipToBack: "翻轉查看背面",
    flipToFront: "翻轉回正面",
    prevSlide: "上一項",
    nextSlide: "下一項",
    enable3d: "啟用 3D 檢視",
    dataSaverPaused: "省流模式下已暫停 3D 動畫",
    reducedMotionPaused: "已依系統設定減弱 3D 動效",
    cubeFace: "面",
    materials: { metallic: "金屬", glass: "玻璃", "jade-sss": "玉石", ceramic: "白瓷", hologram: "全息", clay: "黏土", toon: "卡通", "neon-wire": "線框" }
  },
  ja: {
    dragToOrbit: "ドラッグまたは矢印キーで 3D 視点を回転",
    pauseMotion: "一時停止",
    resumeMotion: "回転",
    resetView: "リセット",
    wireframe: "ワイヤー",
    flipToBack: "裏面を見る",
    flipToFront: "表面に戻る",
    prevSlide: "前へ",
    nextSlide: "次へ",
    enable3d: "3D 表示を有効にする",
    dataSaverPaused: "データ節約モードのため 3D アニメーションを停止中",
    reducedMotionPaused: "システム設定により 3D モーションを抑制中",
    cubeFace: "面",
    materials: { metallic: "金属", glass: "ガラス", "jade-sss": "翡翠", ceramic: "白磁", hologram: "ホロ", clay: "クレイ", toon: "トゥーン", "neon-wire": "線画" }
  }
};

export function createSpatialComponent(config = {}) {
  const source = config.components?.spatial;
  const enabled = source === false ? false : source?.enabled !== false;
  const siteSpatial = source && typeof source === "object" ? source : {};
  const autoUpgradeTheme = siteSpatial.autoUpgradeTheme !== false;

  return {
    name: "spatial",
    enabled,
    autoUpgradeTheme,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    resolveConfig(themeSpatial = {}) {
      return resolveSpatialConfig(themeSpatial, siteSpatial);
    },
    pageConfig(language = "en", themeSpatial = {}) {
      const family = localeFamily(language);
      const labels = SPATIAL_MESSAGES[family] || SPATIAL_MESSAGES.en;
      const resolved = resolveSpatialConfig(themeSpatial, siteSpatial);
      return {
        ...resolved,
        autoUpgradeTheme,
        labels
      };
    }
  };
}
