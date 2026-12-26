---
title: "Markdown 写作，静态站点发布"
lang: zh-CN
summary: "用 Markdown 管理内容，用可组合组件补足页面表达，构建为可直接托管的静态文件。"
homepage: true
---

# Markdown 写作，静态站点发布

EdgePress 把文章、独立页面和可复用组件放进同一个项目。日常内容保持纯文本；需要目录、卡片或交互时再加组件，最后生成可直接托管的静态文件。

[开始开发组件](/pages/component-guide/) · [调整 Canvas 主题](/pages/theme-guide/)

{% slot name="canvas-stage" %}

{% scene-3d label="可旋转的蓝色环体" shape="torus" %}
蓝色环体的外圈围绕中央孔洞。加载后可拖动模型，或用按钮旋转、缩放和重置。
{% /scene-3d %}
{% /slot %}
