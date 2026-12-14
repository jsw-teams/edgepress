---
title: "主题二次开发指南"
date: "2026-11-28"
category: "文档"
tags: [主题开发, ThemeSDK]
summary: "三层自由度：10 秒 Token 换肤、子主题局部继承、完整自定义布局与生命周期 Hooks。"
---

## Level 1：零代码 Token 换肤（10 秒完成）

直接打开根目录 `site.config.js`，修改 `theme.tokens` 即可覆盖全局主色、圆角或内容宽度：

```js
theme: {
  name: "default",
  tokens: {
    "--ep-accent": "#0f766e",
    "--ep-radius-inner": "8px"
  }
}
```

## Level 2：直接创建主题文件

在 `themes/my-theme/` 下直接编写 `theme.json`、`layouts/` 和 `assets/` 文件，然后在 `site.config.js` 设置 `theme.name`。主题可以选择从 `default` 继承缺少的模板与资源；默认主题本身保持独立，可直接修改，不需要先运行生成命令。

## Level 3：命名插槽与 Hooks

通过 `theme.hooks.js` 中的 `provideSlots(context)` 和 `transformHtml(html, context)`，你可以向 `beforeHeader`、`afterHeader`、`sidebar`、`afterContent`、`beforeFooter` 插槽提供自定义内容，或按需处理 HTML。
