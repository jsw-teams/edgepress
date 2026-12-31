---
title: "自然观察图谱：标本、部位与记录"
lang: zh-CN
url: /design-lab/naturalist/
summary: "围绕一条样本记录展开部位观察、环境注记和可复查资料。"
design:
  preset: naturalist
  palette: naturalist
  layout: orbital
---

## 野外记录 / 样本 A

以下是填写结构示例，不代表已采集到的物种或实地结果。中心是样本编号，外围节点分别对应可以核对的观察字段。

{% collection id="specimen-ring" title="观察记录结构" layout="orbital" %}
{% entry id="sample" title="样本 A · 待填写" eyebrow="记录中心" %}
记录采集日期、观察者、地点精度和样本保存方式；未填写的字段不得推断。
{% /entry %}
{% entry id="leaf" title="叶片" status="形态" %}
记录叶序、叶缘与叶脉特征，并附带比例尺和采集角度。
{% /entry %}
{% entry id="stem" title="茎与分枝" status="结构" %}
描述节点间距、分枝顺序及与叶片相连的位置。
{% /entry %}
{% entry id="flower" title="花或繁殖结构" status="时令" %}
只记录实际可见结构；缺失时标记为未观察。
{% /entry %}
{% entry id="habitat" title="微生境" status="环境" %}
记录阴影、基质和周围植被，不把未测量的环境写成数值。
{% /entry %}
{% /collection %}

## 归档方式

原始照片、手写批注和整理后的字段应能互相追溯。阅读时按中心记录和外围主题浏览；小屏会回到线性顺序。
