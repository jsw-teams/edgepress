# EdgePress

EdgePress 把 Markdown、组件和主题构建为可直接部署的静态文件。默认主题 **Canvas** 提供可组合的设计语法、布局与省流多媒体加载机制，内置组件统一遵循主题配色、无障碍与可取消交互规范。

```sh
npm test
npm run build
```

用任意静态服务器预览 `dist/`。新项目安装 EdgePress 后，可以运行 `npx edgepress init` 和 `npx edgepress g`。

## 十四项统一内置组件

EdgePress 将常用站点能力统一收归为 `components.<name>` 一等组件，全部按页面实际使用按需加载，均可通过 `false` 或 `{ enabled: false }` 关闭，并继承当前 Canvas 主题配色与可取消交互规范：

- **音乐播放器**（`components.music`）：多曲目构建期真实时长、波形 `peaks`、顶栏/底栏/行内挂载与可收起抽屉。
- **视频与音频播放器**（`components.media` / `components.video`，标签 `{% media %}` / `{% video %}`）：统一无原生表单控件的自定义进度条、字幕、倍速、章节与画中画。
- **文档查看器**（`components.docViewer`，标签 `{% docviewer %}`）：支持 PDF/文本内联预览、展开阅读、随时卸载取消与省流手动加载。
- **图片查看器**（`components.imageViewer`，标签 `{% imageviewer %}` + 正文图片渐进增强）：与站点配色一致的 `<dialog>` 灯箱、2× 缩放拖拽与图集切换。
- **站内搜索**（`components.search`）：离线 `search-index.json` 索引、章节锚点命中、CJK 输入法安全与 `Ctrl+K` / `⌘K` 快捷键。
- **站点地图**（`components.sitemap`）：输出规范 URL 的 `sitemap.xml` 与显式 `lastmod`。
- **机器人协议**（`components.robots`）：自动生成 `robots.txt` 与绝对 `Sitemap:` 声明。
- **Cookies 与隐私选择**（`components.consent`）：图标触发入口、底边贴合通知条、自定义 `role="switch"` 开关、本地化存储说明与 GPC 信号响应。
- **文章目录 TOC**（`components.toc`）：容器查询自适应右侧轨道 / 行内折叠栏、阅读进度与当前章节同步。
- **打赏与支持卡片**（`components.sponsor`，标签 `{% sponsor %}` 或 `autoPost: true`）：克制的底栏展开条、多渠道切换与按需加载二维码。
- **无障碍化功能**（`components.accessibility`）：跳至正文链接、屏幕阅读实时播报、可取消正文朗读（Web Speech）、字号缩放（`A-`/`100%`/`A+`）与减少动态效果开关。
- **代码块**（`components.code`）：粘性语言/行数顶栏、保留 `Ctrl+F` 与完整复制的长代码折叠、自动换行与复制反馈。
- **语言选择器**（`components.languageSelector`）：多语言路由切换器与首次访问自动识别跳转，兼容旧 `i18n.languageSelector` 配置。
- **文章上下篇导航**（`components.postNavigation`）：文章页底部的上一篇、下一篇与返回归档导航条，自动继承主题配色与响应式分栏样式。

完整配置与自定义组件开发标准见 [组件开发规范](docs/COMPONENTS.md)。

## 主题开发与省流模式

EdgePress 以 **Canvas** 作为唯一默认主题，支持 60 种设计预设、独立明暗配色、自定义字体、`theme.contexts` 页面上下文以及 `components/views/` 数据驱动视图。

**省流模式（`theme.dataSaver`）** 作为主题开发能力内置于 Canvas，适用于让读者在浏览文字与版式时**手动选择加载各类多媒体组件**（图片、图片查看器、视频/音频播放器、音乐封面、3D 模型、文档查看器、打赏二维码），并在外观面板中提供可随时切换的开关：

```js
export default {
  site: { title: "我的站点", url: "https://example.org", language: "zh-CN" },
  theme: {
    name: "canvas",
    dataSaver: {
      enabled: true,
      mode: "auto",
      slowAfterMs: 3000,
      toggle: true
    }
  },
  components: {
    search: { enabled: true },
    toc: { enabled: true },
    consent: { enabled: true },
    code: { enabled: true }
  }
};
```

详见 [主题开发规范](docs/THEME_DEV.md)、[省流模式指南](docs/DATA-SAVER.md) 与 [设计系统指南](docs/DESIGN.md)。

## 交互式 3D 与 Open Graph

- **交互式 3D 模型**：在 Markdown 中写入 `{% object3d src="/models/desk-fan.glb" clip="Breeze" height=440 explode=true /%}`，支持本地解析 GLB/OBJ、WebGL 2 与软件光栅双后端，且在省流模式下支持手动触发加载。示例位于 `/pages/fan/`。
- **Open Graph 分享卡片**：配置 `site.url`、`ogImage` 与 `ogImageAlt` 后，Canvas 自动输出 Open Graph、Twitter Card、JSON-LD 与多语言 `hreflang`。

更多说明见 [Markdown 与内容组件](docs/CONTENT.md)、[多语言](docs/I18N.md) 和 [静态部署](docs/DEPLOYMENT.md)。
