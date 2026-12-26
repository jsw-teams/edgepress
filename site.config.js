/**
 * EdgePress site configuration. Values here describe this demo site only.
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "Markdown 内容与可组合视觉元素的轻量静态站点构建器。",
    description: "EdgePress 是一个以 Markdown 为核心、轻量且可组合的静态网站构建器。",
    url: "https://example.org",
    language: "zh-CN",
    author: "EdgePress Team",
    footer: "© 2026 EdgePress"
  },

  // 导航菜单（自动高亮当前页，支持外部链接）
  navigation: [
    { label: "首页", url: "/" },
    { label: "组件开发", url: "/pages/component-guide/" },
    { label: "文章", url: "/archives/" },
    { label: "主题开发", url: "/pages/theme-guide/" },
    { label: "关于", url: "/pages/about/" }
  ],

  // EdgePress Canvas 是官方主题。站点可覆盖设计变量或自行编写自定义主题。
  theme: { name: "canvas" },

  build: { pagesDir: "pages", staticDir: "static" },
  components: {
    consent: { enabled: true },
    toc: { enabled: true },
    dataSaver: { enabled: true, slowAfterMs: 2800 },
    scene3d: {
      world: {
        poster: "/canvas-world.webp",
        reset: "返回全景",
        places: [
          { label: "档案岛", href: "/archives/", description: "浏览发布记录、实践文章与项目沿革。" },
          { label: "组件工坊", href: "/pages/component-guide/", description: "为 Markdown 注册组件，给静态页面加入互动。" },
          { label: "主题观测台", href: "/pages/theme-guide/", description: "从 Canvas 的排版、色彩和舞台开始定制。" }
        ]
      }
    }
  }
};
