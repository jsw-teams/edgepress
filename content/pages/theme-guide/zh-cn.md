---
title: "EdgePress Canvas 设计定制"
lang: zh-CN
date: "2026-11-28"
category: "文档"
tags: [主题开发, ThemeSDK]
summary: "通过站点配置、页面设计语法和站点扩展调整唯一的 Canvas 主题。"
---

## 先从站点配置调整样式

在根目录的 `site.config.js` 中使用官方主题 `canvas`，并覆盖需要调整的设计令牌：

```js
theme: {
  name: "canvas",
  tokens: {
    "--ep-color-brand": "#315f46",
    "--ep-color-accent": "#a45535",
    "--ep-content-width": "1280px"
  }
}
```

Canvas 已提供完整的页面布局、响应式菜单、深浅色模式和目录。先通过令牌调整颜色、字体和内容宽度，不需要复制整个主题。

## 通过页面设计语法组合布局

Canvas 提供可组合的预设、布局、排版、导航、表面和动态参数。页面可以在 frontmatter 中覆盖站点默认值；内容区块可以用 `layout` 和语义属性安排内容关系。

```yaml
design:
  preset: swiss-editorial
  layout: newspaper
  density: balanced
```

布局和预设的可用值见 [设计语法](/design-lab/)。需要站点专属呈现时，在站点 CSS 中组合 Canvas 令牌和布局语义，不复制主题。

## 添加可复用的 EdgePress 区块

用 `components/` 下的站点扩展注册可复用区块。文章内容继续使用标准 Markdown，只在确实需要语义化交互或内容对象时写 EdgePress 标签。

```md
&#123;% notice title="发布前检查" tone="warning" %}
检查页面标题、描述和链接。
&#123;% /notice %&#125;
```

区块属性可以使用字符串、数字、布尔值、数组、对象或枚举。枚举必须声明允许值。完整示例见[组件指南](/pages/component-guide/)和[插件指南](/pages/plugin-guide/)。

## 添加构建钩子

在 `components/` 模块中用 `api.addFilter` 注册构建钩子。模板和钩子在构建时运行；仅返回经过转义且可信的 HTML。
