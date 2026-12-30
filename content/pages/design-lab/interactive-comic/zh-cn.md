---
title: "互动漫画"
lang: zh-CN
url: /design-lab/interactive-comic/
summary: "每个分镜有编号、对白、动作说明和镜头顺序，阅读方向在窄屏也清晰。"
design:
  preset: interactive-comic
  palette: interactive-comic
  layout: comic-panels
---

{% section id="interactive-comic-structure" layout="comic-panels" title="页面结构" %}
每个分镜有编号、对白、动作说明和镜头顺序，阅读方向在窄屏也清晰。

### 内容入口

直接进入服务、项目或文章索引。每个入口保持完整标题和目的说明。

### 使用条件

列出需要准备的内容、系统支持范围和可能的失败状态。

### 下一步

保留清楚的后续阅读路径，避免把重要信息藏在动画状态里。
{% /section %}

{% section id="interactive-comic-behavior" layout="long-read" title="访问与响应式" %}
横向分镜可用键盘方向键或原生滚动条访问。
{% /section %}
