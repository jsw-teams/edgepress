---
title: "书籍翻页阅读"
lang: zh-CN
url: /design-lab/paper-ink/
summary: "用章节号、页边批注和稳定长文呈现一段完整说明，页序与目录相互对应。"
design:
  preset: paper-ink
  palette: paper-ink
  layout: book-pages
---

{% section id="paper-ink-structure" layout="book-pages" title="页面结构" %}
用章节号、页边批注和稳定长文呈现一段完整说明，页序与目录相互对应。

### 内容入口

直接进入服务、项目或文章索引。每个入口保持完整标题和目的说明。

### 使用条件

列出需要准备的内容、系统支持范围和可能的失败状态。

### 下一步

保留清楚的后续阅读路径，避免把重要信息藏在动画状态里。
{% /section %}

{% section id="paper-ink-behavior" layout="long-read" title="访问与响应式" %}
跨页布局在窄屏自动改为连续单栏，不丢失阅读顺序。
{% /section %}
