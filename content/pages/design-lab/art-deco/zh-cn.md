---
title: "装饰艺术：以轴线组织建筑信息"
lang: zh-CN
url: /design-lab/art-deco/
summary: "用中心轴、同心构造和分级节点组织立面、入口与材料说明。"
design:
  preset: art-deco
  palette: art-deco
  layout: orbital
---

## 建筑立面的阅读轴

中央入口先给出主题，其他节点围绕它展开。节点只表示这张立面说明的阅读关系，不代替建筑测绘图或实测尺寸。

{% collection id="deco-elevation" title="立面构造索引" layout="orbital" %}
{% entry id="axis" title="中央入口" eyebrow="立面基准" %}
从入口轴线向两侧观察对称关系，确认主次构件的位置。
{% /entry %}
{% entry id="base" title="基座" status="01" %}
标注底层开口、地坪线和连续阴影。
{% /entry %}
{% entry id="vertical" title="垂直分格" status="02" %}
比较柱线、窗带与顶部收束之间的间距。
{% /entry %}
{% entry id="material" title="表面材料" status="03" %}
把材料名称、表面处理与来源说明放在一起。
{% /entry %}
{% entry id="light" title="光线方向" status="04" %}
记录投影方向如何帮助分辨凸出和凹入的立面层次。
{% /entry %}
{% /collection %}

## 构图规则

对称轴提供稳定基准，宽度不同的节点保留中心与外围的层级。小屏按构件顺序阅读，不依赖圆周位置或金色区分信息。
