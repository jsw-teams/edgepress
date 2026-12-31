---
title: "空间画廊：一件作品的视点与展签"
lang: zh-CN
url: /design-lab/spatial-gallery/
summary: "在真实 GLB 模型上旋转观察，再沿展签和空间入口继续阅读。"
design:
  preset: spatial-gallery
  palette: spatial-gallery
  layout: exhibition
---

## 展区 A · 机械与风

这件展品使用 EdgePress 仓库中的真实台扇模型。拖动模型旋转视角，滚轮缩放；键盘方向键也可以改变观察角度。

{% section id="fan-exhibit" title="薄荷绿台扇" layout="exhibition" %}
{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=500 scale=194 poster="/models/fan-back.svg" foreground="/models/fan-front.svg" label="薄荷绿台扇，四片扇叶旋转，红飘带随风起伏" /%}

**展签 / 视点研究**

扇叶、网罩与飘带保留模型自身的材质和动画。若浏览器无法创建渲染器或模型加载失败，页面仍显示实际插画海报和这份展签。
{% /section %}

## 沿空间关系浏览

<details><summary>01 · 正面：辨认网罩和扇叶</summary>

网罩是前景结构，扇叶位于其后；拖动到侧面可观察两层之间的遮挡关系。
</details>

<details><summary>02 · 侧面：观察摇头结构</summary>

从侧视角检查机头与支架的连接，再使用模型控制重置回初始位置。
</details>

<details><summary>03 · 动画：查看 Breeze 片段</summary>

模型的机头和扇叶使用独立旋转轨道，飘带由骨骼和形态变化驱动。播放状态由查看器控制。
</details>

[查看模型组件说明](/pages/fan/)
