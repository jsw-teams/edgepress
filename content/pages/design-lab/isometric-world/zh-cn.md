---
title: "可探索轴测世界"
lang: zh-CN
url: /design-lab/isometric-world/
summary: "以轴测方向排列项目模块，位置表达依赖关系，文字说明保留直接入口。"
design:
  preset: isometric-world
  palette: isometric-world
  layout: isometric
---

{% section id="isometric-world-structure" layout="isometric" title="构图与信息关系" %}
以轴测方向排列项目模块，位置表达依赖关系，文字说明保留直接入口。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="isometric-world-behavior" layout="long-read" title="交互与动态节奏" %}
点击模块查看真实项目摘要，并支持返回原位置。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}
