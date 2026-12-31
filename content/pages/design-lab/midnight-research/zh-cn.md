---
title: "58 · Midnight Research 网页实例"
lang: zh-CN
url: /design-lab/midnight-research/
summary: "研究问题分成三条可追踪路径：复现实验、检查证据和阅读系统结构。"
design:
  preset: midnight-research
  palette: midnight-research
  layout: branching-story
---

{% section id="midnight-research-structure" layout="branching-story" title="研究路径" %}
从同一个研究问题出发，沿着实际文档链接进入方法、证据或系统结构。这里只提供阅读入口，不预设结论。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% collection id="midnight-research-paths" title="选择后续阅读路径" layout="branching-story" %}
{% entry id="method" title="检查方法" href="/design-lab/scientific-notebook/" status="方法" %}
查看实验如何记录假设、步骤和限制。
{% /entry %}
{% entry id="evidence" title="查看证据表达" href="/design-lab/data-journalism/" status="证据" %}
区分示例数据、观察和解释。
{% /entry %}
{% entry id="system" title="阅读系统结构" href="/design-lab/technical-schematic/" status="结构" %}
沿组件与关系说明理解系统边界。
{% /entry %}
{% /collection %}

{% section id="midnight-research-behavior" layout="long-read" title="交互与动态节奏" %}
这份实例用真实标题、段落与导航组成页面；Midnight Research 的视觉重点来自内容结构和页面状态，而不是持续播放的背景动画。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}
