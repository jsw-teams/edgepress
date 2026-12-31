---
title: EdgePress: 用文本组织网页
homepage: true
description: Markdown 内容、声明式布局与按需交互构成可移植的静态网站。
design:
  preset: swiss-editorial
  palette: cobalt-engineering
  layout: project-index
---

独立出版引擎、默认 Canvas 主题
# 内容先行，结构随之展开。

EdgePress 把文章、项目和页面保存在 Markdown 与配置文件中。构建生成普通静态文件；Canvas 根据内容关系安排文字、媒体、索引和空间对象。

![EdgePress 原创出版插画：纸页穿过开放文字网格，形成长文、报纸跨栏与关系图。](/brand/edgepress-brand.webp)

[浏览设计展览](/design-lab/)、[阅读组件指南](/pages/component-guide/)、[查看构建过程](/posts/2026-11-28-welcome-edgepress-v2/)

{% collection title="从内容到发布文件" layout="project-index" %}
{% entry eyebrow="01 来源" title="Markdown 与声明式块" %}
<span class="ep-capability-icon ep-capability-icon--publication" aria-hidden="true"></span>
文章、章节、集合、媒体和可交互对象都留在可审阅的文本文件中。
{% /entry %}
{% entry eyebrow="02 结构" title="布局由信息关系决定" %}
<span class="ep-capability-icon ep-capability-icon--relations" aria-hidden="true"></span>
连续叙事、并列比较、项目索引与知识关系拥有不同的 HTML 容器和阅读路径。
{% /entry %}
{% entry eyebrow="03 构建" title="输出可直接托管" %}
<span class="ep-capability-icon ep-capability-icon--motion" aria-hidden="true"></span>
在站点目录运行 `npm run build`，命令执行 `edgepress g` 并输出纯静态文件。
{% /entry %}
{% entry eyebrow="04 交互" title="媒体与空间按需加载" %}
<span class="ep-capability-icon ep-capability-icon--media" aria-hidden="true"></span>
阅读页保持安静；只有声明了播放器、动态体验或模型查看器的页面才加载相应运行时。
{% /entry %}
{% /collection %}

{% section id="canvas-capabilities" title="同一主题里的不同表达" layout="free-composition" %}
Canvas 是 EdgePress 的默认主题。配色、排版、导航、布局和动态可以组合；预设提供语法与默认值，页面仍可按内容覆写布局。

- [用报纸跨栏组织专题](/design-lab/newspaper-grid/)
- [沿明确引用浏览知识节点](/design-lab/knowledge-atlas/)
- [在真实坐标中移动内容对象](/design-lab/infinite-atelier/)
- [查看轻量模型和空间示例](/pages/fan/)
{% /section %}
