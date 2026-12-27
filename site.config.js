/**
 * EdgePress site configuration.
 * 单主色（palette.seed）自动派生明暗无障碍配色，
 * 空间 3D 引擎不依赖 WebGL2，不锁定预设，支持像 Three.js 一样通过代码扩展几何体、材质与行为。
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "Markdown 驱动、零 WebGL2 依赖的可扩展 3D 静态站点构建器。",
    description: "EdgePress 提供通用 Canvas 主题、单主色无障碍自动配色，以及类似 Three.js 的纯软件渲染 + CSS 3D 可编程空间引擎。",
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

  build: { pagesDir: "content/pages" },
  components: {
    consent: { enabled: true },
    toc: { enabled: true },
    dataSaver: { enabled: true, slowAfterMs: 2800 },
    sound: { enabled: true, volume: 14, footer: true }
  }
};
