/**
 * EdgePress site configuration.
 * Composable Canvas design system with WCAG-verified Light & Dark tokens
 * and zero-WebGL CPU 3D + unified media runtimes.
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "Markdown 写作，构建静态出版物。",
    description: "EdgePress Canvas 以 Markdown、声明式内容块和静态构建流程组织出版、知识关系与空间内容。",
    url: "https://example.org",
    logo: "/edgepress.webp",
    faviconImage: "/edgepress-icon.png",
    stylesheets: ["/studio.css"],
    ogImage: "/share.png",
    ogImageAlt: "EdgePress 原创建筑与空间计算构图：折叠纸页、蓝灰折射玻璃平面与编排网格。",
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
    design: {
      preset: "swiss-editorial",
      palette: "cobalt-engineering",
      navigation: "command-strip",
      atmosphere: "studio-light",
      radius: "sharp",
      colors: {
        canvas: "#F7F8FA",
        surface: "#FFFFFF",
        ink: "#0E1621",
        brand: "#1352E2",
        accent: "#C8371D",
        line: "#C5D0DF"
      },
      darkColors: {
        canvas: "#0A0F18",
        surface: "#111826",
        ink: "#EDF2FA",
        brand: "#7EB0FF",
        accent: "#FF8970",
        line: "#293850"
      }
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
