---
title: "报纸编辑：主稿、侧栏与来源"
lang: zh-CN
url: /design-lab/newspaper-grid/
summary: "以真实项目说明构造头条、补充栏目和来源索引，宽屏跨栏、窄屏顺读。"
design:
  preset: newspaper-grid
  palette: newspaper-grid
  layout: newspaper
---

EdgePress 设计展览 / 现场出版专题
# 一个页面可以有几种阅读宽度？

这篇专题是设计演示，不是外部新闻报道。主稿说明 Canvas 的静态出版方式；旁栏补充布局、运行时和构建入口。

{% collection id="newspaper-issue" title="编辑版面" layout="newspaper" %}
{% entry id="lead-story" eyebrow="头条 · Canvas" title="内容关系先于网格" status="专题" %}
普通文章是一条连续的文字流；项目索引、媒体章节和关系节点则根据内容模型生成不同容器。作者在 Markdown 里声明结构，静态构建负责输出页面。
{% /entry %}
{% entry id="column-layout" eyebrow="栏目 01" title="跨栏文字" %}
多栏只用于长文编辑区；条目索引不被强行切成相同宽度的小块。
{% /entry %}
{% entry id="column-runtime" eyebrow="栏目 02" title="交互何时加载" %}
没有交互声明的文章页不加载体验或 3D 运行时。
{% /entry %}
{% entry id="column-source" eyebrow="来源" title="回到构建说明" %}
[查看 EdgePress v2 发布记录](/posts/2026-11-28-welcome-edgepress-v2/)。
{% /entry %}
{% /collection %}

## 编辑说明

主稿占据更长的阅读宽度；两段栏目文字作为侧向材料穿插。窄屏会按头条、栏目、来源的顺序依次阅读。
