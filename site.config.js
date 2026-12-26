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

  build: { pagesDir: "pages" },
  components: {
    consent: { enabled: true },
    toc: { enabled: true },
    dataSaver: { enabled: true, slowAfterMs: 2800 },
    sound: { enabled: true, volume: 14 },
    scene3d: {
      layout: {
        steps: [
          { label: "写下内容", description: "标题、段落和链接保存在可编辑的 Markdown 文本中。" },
          { label: "组合组件", description: "把说明、代码和媒体分成可复用的区块，再组合进页面。" },
          { label: "应用主题", description: "Canvas 把页面排成统一的版面，构建后可直接部署。" }
        ]
      }
    }
  }
};
