---
title: EdgePress
homepage: true
description: 用 Markdown 搭起一片海岸，分层插画表现远近，在独立模型查看器里转动台扇。
---

{% scene class="ep-spatial-hero" layout="split" lighting="studio" depth="deep" %}
{% layer3d z=32 %}
EdgePress　/　Canvas

# 让一阵风吹进网页

用 Markdown 搭起一片海岸。移动指针，看远山、帆船和台扇在不同的景深里错开。

- [查看 3D 模型](/pages/fan/)
- [阅读组件指南](/pages/component-guide/)

{% /layer3d %}

{% layer3d z=48 %}
{% object3d renderer="layers" poster="/models/fan-back.svg" foreground="/models/fan-front.svg" spin=false label="海边的薄荷绿台扇，扇叶旋转，红飘带迎风起伏" height=500 scale=206 /%}
{% /layer3d %}
{% /scene %}

{% collection class="ep-architectural-rail" title="从一行文字到一个场景" layout="stack" %}
{% entry title="放入模型" eyebrow="MODEL" depth="medium" motion="rise" %}
把 GLB 放进静态目录。用 `object3d` 指向文件，就能在文章里转动模型，查看金属、搪瓷和织物的不同反光。
{% /entry %}

{% entry title="编排动作" eyebrow="MOTION" depth="medium" motion="rise" %}
用 `clip` 选择动画，用 `speed` 调整播放速度。台扇的机头和扇叶各自转动，两根骨骼和一组形态变化让飘带起伏。
{% /entry %}

{% entry title="保留景深" eyebrow="LAYERS" depth="medium" motion="rise" %}
首页用两幅插画表现台扇。扇叶仍在网罩后转动，远处的帆船比岸边的灯塔移动得慢。
{% /entry %}
{% /collection %}

{% section title="换个视角看模型" eyebrow="模型查看器" %}
{% carousel3d %}
{% entry title="一阵桌上的风" %}
[转动台扇](/pages/fan/)，从侧面看飘带怎么从网罩上扬起。
{% /entry %}
{% entry title="围绕光核的卫星" %}
[打开星环](/pages/orbits/)，查看场景代码怎样让一颗卫星沿轨道运行。
{% /entry %}
{% entry title="自己的第一个场景" %}
[阅读组件指南](/pages/component-guide/)，把文章里的插图、模型和介绍文字排在一起。
{% /entry %}
{% /carousel3d %}
{% /section %}
