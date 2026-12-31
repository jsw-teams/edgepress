---
title: "组件开发"
lang: zh-CN
summary: "为 EdgePress 编写可复用的页面区块、浏览器交互和构建功能。"
---

先在 Markdown 中组合已有组件。搜索、目录、3D 等站点功能可在 `site.config.js` 的 `components` 中启用，也可以为当前站点添加组件。组件输出语义和必要操作；Canvas 决定视觉语言，页面内容决定组件之间的关系。

## 先用静态内容表达

组件应先输出完整 HTML，再按需加载交互代码。比如媒体块会保留标题、说明与原生媒体降级；`object3d` 在不支持的设备上仍应保留模型说明和海报；目录、搜索和播放器都按实际页面需要加载。

```md
{% section layout="split" title="实验记录" %}
左侧说明研究问题，右侧放置数据或媒体。窄屏时内容按阅读顺序展开。
{% /section %}
```

避免把每个区块都包装成独立面板。连贯叙述、跨栏图文、时间关系、路径和空间节点都可以直接由 Canvas 布局承载。

## 注册站点组件

在 `components/` 中创建 JavaScript 模块，导出 `register(api, options)`。通过 `api.addComponent` 定义标签、参数与静态 HTML。如果组件需要浏览器交互，用 `api.addAsset` 注册 JavaScript 或 CSS，并用 `component`、`routes` 限定依赖范围。`api.addComponent` 发生在构建期，交互脚本只对实际使用组件的页面加载。

组件要处理缺少资源、重复扫描和节点移除；优先使用原生表单和链接，保证键盘与无 JavaScript 阅读路径。看[真实关系场插件示例](/pages/plugin-guide/)。

需要调整全站布局或外观时，见[主题开发](/pages/theme-guide/)。
