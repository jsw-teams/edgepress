/**
 * EdgePress site configuration.
 * 单主色（palette.seed）自动派生明暗无障碍配色，
 * 空间 3D 引擎不依赖 WebGL2，不锁定预设，支持像 Three.js 一样通过代码扩展几何体、材质与行为。
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "用 Markdown 展示交互式 3D 模型。",
    description: "用 Markdown 编排文字和 2.5D 插画，在模型查看器里观察 3D 动画。",
    url: "https://example.org",
    logo: "/edgepress.webp",
    faviconImage: "/edgepress-icon.png",
    stylesheets: ["/studio.css"],
    ogImage: "/share.png",
    ogImageAlt: "EdgePress Canvas · 海边的台扇",
    language: "zh-CN",
    author: "EdgePress Team",
    footer: "© 2026 EdgePress"
  },

  navigation: [
    { label: "首页", url: "/" },
    { label: "组件开发", url: "/pages/component-guide/" },
    { label: "文章", url: "/archives/" },
    { label: "设计实验室", url: "/design-lab/" },
    { label: "主题开发", url: "/pages/theme-guide/" },
    { label: "关于", url: "/pages/about/" }
  ],

  theme: {
    name: "canvas",
    palette: {
      seed: "#183e6b",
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

  build: { spatialByPage: true, staticDir: "static", pagesDir: "content/pages" },
  components: {
    consent: { enabled: true },
    toc: { enabled: true },
    dataSaver: { enabled: true, slowAfterMs: 2800 },
    sound: { enabled: true, volume: 14, footer: true }
  }
};
