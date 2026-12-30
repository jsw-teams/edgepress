---
title: "程序化生成艺术"
lang: zh-CN
url: /design-lab/generative-geometry/
summary: "使用声明式参数表达密度、颜色和种子。这里的图案标记为可复现示例，不代表实时数据。"
design:
  preset: generative-geometry
  palette: generative-geometry
  layout: constraint-canvas
---

{% section id="generative-geometry-structure" layout="constraint-canvas" title="页面结构" %}
使用声明式参数表达密度、颜色和种子。这里的图案标记为可复现示例，不代表实时数据。

### 内容入口

直接进入服务、项目或文章索引。每个入口保持完整标题和目的说明。

### 使用条件

列出需要准备的内容、系统支持范围和可能的失败状态。

### 下一步

保留清楚的后续阅读路径，避免把重要信息藏在动画状态里。
{% /section %}

{% section id="generative-geometry-behavior" layout="long-read" title="访问与响应式" %}
图案由静态 CSS 网格构成，暂停时无帧循环，改变页面种子即可复现另一组构图。
{% /section %}
