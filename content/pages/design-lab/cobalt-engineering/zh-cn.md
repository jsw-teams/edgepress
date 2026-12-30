---
title: "软件架构交互拆解"
lang: zh-CN
url: /design-lab/cobalt-engineering/
summary: "从边界、处理、存储到输出逐层说明工程模块，并标出接口和数据方向。"
design:
  preset: cobalt-engineering
  palette: cobalt-engineering
  layout: assembly
---

{% section id="cobalt-engineering-structure" layout="assembly" title="实际模型节点" %}
从边界、处理、存储到输出逐层说明工程模块，并标出接口和数据方向。

{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=420 scale=176 hud=true label="EdgePress 台扇模型，可旋转、缩放并查看 Breeze 节点动画" /%}

模型来自 EdgePress 仓库的真实 GLB 资源。静态说明同步列出节点动画用途，模型加载失败时仍保留文字结构。
{% /section %}

{% section id="cobalt-engineering-behavior" layout="engineering-console" title="模型与交互状态" %}
- 旋转与自动旋转由独立状态控制。
- 用户缩放后按实际节点比例显示。
- 选择动画后使用模型自身时间，而不是独立定时器。
{% /section %}
