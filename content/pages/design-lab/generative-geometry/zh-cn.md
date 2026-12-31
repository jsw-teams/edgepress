---
title: "程序生成几何：种子与变化"
lang: zh-CN
url: /design-lab/generative-geometry/
summary: "二十二个几何形状由可复现种子定位，按钮会重新生成实际构图。"
design:
  preset: generative-geometry
  palette: generative-geometry
  layout: constraint-canvas
---

{% section id="generative-geometry-structure" class="ep-generative-field" layout="constraint-canvas" title="二十二个可重组对象" %}
下方图形是确定性程序生成的演示构图，不代表统计数据。按钮会更换种子，位置、尺寸和旋转随之重算；无需连续动画，也可以用静态阅读顺序理解图面。
{% /section %}

{% section id="generative-geometry-behavior" layout="long-read" title="访问与响应式" %}
图形使用 DOM 与 CSS 绘制，不依赖 Canvas 画布或 GPU 帧循环。键盘聚焦按钮后按 Enter 或空格即可生成下一组；减少动态偏好下仍可切换构图。
{% /section %}
