# EdgePress

EdgePress 把 Markdown、组件和主题构建为可直接部署的静态文件。默认主题 **Canvas** 提供首页、导航和阅读布局。站点可以在配置中调整主题变量，组件可以独立使用 浏览器模块或原生 HTML 交互。

```sh
npm test
npm run build
```

用任意静态服务器预览 `dist/`。新项目安装 EdgePress 后，可以运行 `npx edgepress init` 和 `npx edgepress g`。

## Canvas 设计实验室

EdgePress 只用一个 Canvas 默认主题承载不同的设计语言。设计参数可以在站点配置或单篇 Markdown frontmatter 中组合，包含 60 种预设、独立配色、字体、构图、材质、密度、导航和 40 种布局。设计预设是配置组合，不会复制出新的主题。

本仓库构建了 60 个独立的设计实例，位于 [`/design-lab/`](content/pages/design-lab/zh-cn.md)。其中包含动态字体、瑞士编辑式索引、包豪斯标签、东方长卷、真实 GLB 模型、知识关系、时间轴、原位展开、连续页面转换和完全静态的公共信息页。每个实例都保留可访问的 HTML 内容与窄屏阅读顺序。

```yaml
---
title: 一个页面
design:
  preset: paper-ink
  palette: cobalt-engineering
  layout: marginalia
  motion: measured
---
```

声明式 `experience` 区块可以将滚动、媒体或输入进度映射到安全的属性关键帧；它不会执行 Markdown 中的任意脚本。完整示例见 [设计系统指南](docs/DESIGN.md)。

## Open Graph 分享卡片

在 `site.config.js` 的 `site` 内设置 `url` 为站点的公开来源（如 `https://example.org`），设置 `ogImage: "/share.png"` 和 `ogImageAlt`。把默认分享图放在静态目录，如 `static/share.png`。示例站使用 1200 × 630 的 PNG。

单篇文章可以在 Markdown 文件开头指定独立的图片和说明。

```yaml
---
title: 海边的台扇
ogImage: /images/fan.png
ogImageAlt: 海边桌上转动的绿色台扇
---
```

构建时按页面的 `ogImage`、`image`、`cover`、站点的 `ogImage` 顺序选取可解析的 HTTP(S) 地址，分别使用对应的 `ogImageAlt`、`imageAlt` 或 `coverAlt`。本地路径从站点根目录解析。Canvas 在静态 HTML 中输出 Open Graph、Twitter Card 和 JSON-LD，翻译页面还会列出可用的其他语言。自定义页面的 `<head>` 也可以通过 `{{> head}}` 复用这些标签。

## Canvas 的 2.5D 页面

[桌面预览](docs/assets/canvas-home.png) · [手机预览](docs/assets/canvas-mobile.png)

页面使用分层插画、视差与投影。首页台扇的网罩和扇叶各用一幅透明插画，首屏无需创建图形上下文。把 [后层](static/models/fan-back.svg) 和 [前层](static/models/fan-front.svg) 放进静态目录即可复用。

```md
{% object3d renderer="layers" poster="/models/fan-back.svg" foreground="/models/fan-front.svg" label="海边的台扇" /%}
```

## 交互式 3D 模型

构建后打开 `/pages/fan/`，可以转动带有骨骼和形态动画的台扇。将 [模型](static/models/desk-fan.glb) 放进站点的 `static/models/`，配置 `build.staticDir` 为 `"static"`，在 Markdown 中写入下面一行。

```md
{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=440 scale=192 /%}
```

EdgePress 使用自研 Canvas 2D 软件渲染器解析和绘制 GLB。模型页面才加载模型运行时，静态文章只加载实际需要的模块。组件接口与页面加载边界见 [组件指南](docs/COMPONENTS.md)，模型查看器示例位于官网 `/pages/fan/` 页面。

## 组件开发 · 优先

先在 Markdown 中使用已有组件。站点功能需要开关或参数时，在 `site.config.js` 的 `components` 中配置。配置较长时，可以把组件设置放到根目录的 `components.json`，同名对象的字段会覆盖站点配置。组件可提供 Markdown 标签、浏览器交互、静态页面生成和构建钩子。

```js
export default {
  site: { title: "我的站点", language: "zh-CN" },
  build: { pagesDir: "content/pages", staticDir: "static" },
  components: {
    search: { enabled: true },
    dataSaver: { enabled: true }
  }
};
```

把本地组件放进 `components/`，用 `register(api, options)` 注册。把交互入口与组件渲染放在同一个组件目录，按组件标记加载页面资源。浏览器代码使用原生 ES modules，模块依赖放进 `static/` 并以站点路径引用。配置示例和注册接口见[组件开发](docs/COMPONENTS.md)。

## 主题开发

需要调整全站视觉时，先覆盖 Canvas 的颜色、字体和宽度变量。需要改动全站布局结构时，在 `themes/` 中继承 Canvas 并覆盖所需模板。详见[主题开发](docs/THEME_DEV.md)。

## 迁移和验证

- 将旧 `plugins/`、`plugins.json` 和配置中的 `plugins` 改为 `components/`、`components.json` 和 `components`，用 `api.addComponent` 注册标签。将同意管理和省流量设置移入 `components`。
- 语言选择组件从 `i18n.languageNames` 读取显示名称，默认显示语言的本地名称。语言代码用于文档属性、路由和链接元数据。
- `cn-web` 与 `web` 的站点锁定对应的 EdgePress 版本。跨仓库联调时可在各站点目录内用 `node ../../edgepress/src/cli.js g` 构建，三个仓库需位于同一父目录。
- 修改后运行构建，检查目标页面、窄屏、键盘操作、语言名称与控制台。新增交互时，在禁用脚本 的情况下检查文字说明。

更多说明见 [Markdown 与内容组件](docs/CONTENT.md)、[多语言](docs/I18N.md)和[静态部署](docs/DEPLOYMENT.md)。
