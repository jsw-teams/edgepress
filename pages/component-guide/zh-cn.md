---
title: "组件开发"
lang: zh-CN
summary: "为 EdgePress 编写可复用的页面区块、浏览器交互和构建功能。"
---

先在 Markdown 中组合已有组件。搜索、目录、3D 等站点功能可在 `site.config.js` 的 `components` 中启用，也可以为当前站点添加组件。

## 注册站点组件

在 `components/` 中创建 JavaScript 模块，导出 `register(api, options)`。通过 `api.addComponent` 定义标签、参数与静态 HTML。如果组件需要浏览器交互，用 `api.addAsset` 注册 JavaScript 或 CSS，再通过 `data-ep-component` 标记使用它的页面区域。

## 添加 3D 场景

配置 `components.scene3d` 后，可以在 Markdown 使用 `scene-3d`。设置形状、颜色或站内 GLB 文件，并为场景写一段可直接阅读的说明。首页可将场景放在 `canvas-stage` 中。

需要调整全站布局或外观时，见[主题开发](/pages/theme-guide/)。
