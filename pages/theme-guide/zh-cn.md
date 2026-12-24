---
title: "EdgePress Canvas 主题定制指南"
lang: zh-CN
date: "2026-11-28"
category: "文档"
tags: [主题开发, ThemeSDK]
summary: "先调整 Canvas 设计令牌，再按需覆盖布局、区块和构建钩子。"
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

## 按需添加子主题

在 `themes/my-theme/theme.json` 中直接编写主题清单，并设置 `"extends": "canvas"`。只覆盖有意定制的文件；缺少的布局、局部模板、区块、资源和语言文件都会继承 Canvas。随后在 `site.config.js` 中设置 `theme.name` 为 `my-theme`。

使用子主题布局、局部模板和 CSS 时，直接编辑 `themes/my-theme/` 内的文件，再运行 `edgepress g` 查看生成结果。

## 添加可复用的 EdgePress 区块

在 `theme.json` 中声明区块名称与属性类型，再在 `blocks/` 下添加对应模板。文章内容继续使用标准 Markdown，只有需要重复呈现的部分才写 EdgePress 标签。

```md
&#123;% notice title="发布前检查" tone="warning" %}
检查页面标题、描述和链接。
&#123;% /notice %&#125;
```

区块属性可以使用字符串、数字、布尔值、数组、对象或枚举。枚举必须声明允许值。完整示例见 [主题开发文档](../../docs/THEME_DEV.md)。

## 添加构建钩子

在 `theme.hooks.js` 中导出 `provideSlots(context)`、`transformHtml(html, context)` 等受支持钩子。模板和钩子在构建时运行；仅返回经过转义且可信的 HTML。
