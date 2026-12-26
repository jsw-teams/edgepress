---
title: "Markdown 写作，静态站点发布"
lang: zh-CN
summary: "用 Markdown 管理内容，用可组合组件补足页面表达，构建为可直接托管的静态文件。"
homepage: true
---

# Canvas 三维地图

在同一张地图上浏览 EdgePress 的文章、组件和主题。每座浮岛都能独立观察，也能拆开查看它的结构。

{% slot name="canvas-stage" %}

{% scene-3d label="Canvas 浮岛导航" mode="world" %}
选择浮岛预览对应栏目。拆解可查看浮岛的底座、甲板和建筑层。
{% /scene-3d %}
{% /slot %}
