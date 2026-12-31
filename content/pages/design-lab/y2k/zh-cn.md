---
title: "34 · Y2K 网页实例"
lang: zh-CN
url: /design-lab/y2k/
summary: "Y2K 页面把不同内容放在并行视窗中；面板在宽屏并列，在窄屏按顺序阅读。"
design:
  preset: y2k
  palette: y2k
  layout: dual-screen
---

{% section id="y2k-structure" layout="dual-screen" title="构图与信息关系" %}
两个并行视窗分别承载主阅读内容和补充状态。视窗在宽屏并置，在窄屏依照文档顺序堆叠。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="y2k-behavior" layout="long-read" title="交互与动态节奏" %}
这份实例用真实标题、段落与导航组成页面；Y2K 的视觉重点来自内容结构和页面状态，而不是持续播放的背景动画。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}
