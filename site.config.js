/**
 * EdgePress site configuration.
 * 单主色（palette.seed）自动派生明暗无障碍配色，
 * 空间 3D 引擎不依赖 WebGL2，不锁定预设，支持像 Three.js 一样通过代码扩展几何体、材质与行为。
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "用 Markdown 展示交互式 3D 模型。",
    description: "EdgePress 提供通用 Canvas 主题、单主色无障碍自动配色，以及支持 WebGL2、Canvas 和 CSS 3D 的可编程空间引擎。",
    url: "https://example.org",
    language: "zh-CN",
    author: "EdgePress Team",
    footer: "© 2026 EdgePress"
  },

  navigation: [
    { label: "首页", url: "/" },
    { label: "组件开发", url: "/pages/component-guide/" },
    { label: "文章", url: "/archives/" },
    { label: "主题开发", url: "/pages/theme-guide/" },
    { label: "关于", url: "/pages/about/" }
  ],

  theme: {
    name: "canvas",
    palette: {
      seed: "#383da5",
      harmony: "analogous"
    },
    spatial: {
      perspective: 1200,
      tiltMax: 11,
      depthScale: 1,
      ambient: true,
      nav3d: true,
      footer3d: true,
      scroll3d: true
    }
  },

  build: { staticDir: "static", pagesDir: "content/pages" },
  components: {
    consent: { enabled: true },
    toc: { enabled: true },
    dataSaver: { enabled: true, slowAfterMs: 2800 },
    sound: { enabled: true, volume: 14, footer: true }
  }
};
