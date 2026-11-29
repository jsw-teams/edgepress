/**
 * EdgePress site configuration. Values here describe this demo site only.
 */
export default {
  site: {
    title: "EdgePress",
    tagline: "Markdown 内容与可组合视觉元素的轻量静态站点构建器。",
    description: "EdgePress 是一个以 Markdown 为主、支持可视化元素编辑的静态网站构建器。",
    url: "https://example.org",
    language: "zh-CN",
    author: "EdgePress Team",
    footer: "© 2026 EdgePress"
  },

  // 导航菜单（自动高亮当前页，支持外部链接）
  navigation: [
    { label: "首页", url: "/" },
    { label: "文章", url: "/archives/" },
    { label: "主题开发", url: "/pages/theme-guide/" },
    { label: "关于", url: "/pages/about/" }
  ],

  // 仅随包提供 default。站点可覆盖设计变量或自行编写自定义主题。
  theme: {
    name: "default",
    tokens: { "--ep-color-brand": "#315f4a", "--ep-color-accent": "#aa6138" }
  },

  // 构建与高并发性能参数
  build: {
    contentDir: "content",
    themesDir: "themes",
    outputDir: "dist",
    cacheDir: ".edgepress",
    concurrency: 8,         // 受控并发文件处理数（平衡 CPU 与 I/O）
    minifyCss: true,        // 构建时自动轻量压缩 CSS
    minifyHtml: false,      // 保留可读性或开启极致压缩
    incremental: true       // 增量 SHA-256 缓存，未变更文档零重复渲染
  },

  // 本地预览 / 生产静态服务器配置
  server: {
    host: "127.0.0.1",
    port: 8787,
    cacheMaxBytes: 16 * 1024 * 1024 // 16MB 有界 LRU 内存 + Gzip 预压缩缓存
  },
  i18n: { defaultLanguage: "zh-CN" },
  plugins: { search: { enabled: true } },
  privacy: { consent: { enabled: true, showBanner: true, version: 1, expiryDays: 180, services: [] } }
};
