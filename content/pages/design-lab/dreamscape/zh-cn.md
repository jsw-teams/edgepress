---
title: "48 · Dreamscape 网页实例"
lang: zh-CN
url: /design-lab/dreamscape/
summary: "主叙事与侧向注释并行组织，宽屏显示两条阅读路径，窄屏回到连续顺序。"
design:
  preset: dreamscape
  palette: dreamscape
  layout: hybrid-story
---

{% section id="dreamscape-structure" layout="hybrid-story" title="构图与信息关系" %}
主叙事按章节向下展开，补充说明跟随对应节点，形成两条可顺序阅读的路径。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="dreamscape-behavior" layout="long-read" title="交互与动态节奏" %}
这份实例用真实标题、段落与导航组成页面；Dreamscape 的视觉重点来自内容结构和页面状态，而不是持续播放的背景动画。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}
