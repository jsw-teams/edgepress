---
title: "时间地图：版本关系与阅读定位"
lang: zh-CN
url: /design-lab/temporal-atlas/
summary: "用时间定位 EdgePress 的发布结构变化；记录为架构示意，不伪装成外部历史数据。"
design:
  preset: temporal-atlas
  palette: temporal-atlas
  layout: orbital
---

## 阅读这条时间线

时间线记录本次 Canvas 架构整理中的三项结构决策。它们是产品设计记录，不代表外部统计或历史事件。选择任一节点可进入对应发布说明。

{% collection id="temporal-records" title="架构记录" layout="timeline" %}
{% entry id="record-content-model" title="统一内容模型" status="结构" tags="语义,集合" %}
手写与查询生成的集合条目共享 `items` 槽位；章节说明留在 `body`，避免同一布局对两类来源产生不同结构。
{% /entry %}
{% entry id="record-layout-resolution" title="布局解析" status="设计" tags="布局,覆盖" %}
预设提供合理默认布局，页面级 `design.layout` 可覆盖；区块仍能声明自身的布局。
{% /entry %}
{% entry id="record-runtime" title="按需运行时" status="运行" tags="动态,静态" %}
动态组件随实际页面内容加载。正文与公共信息页面保留静态阅读路径。
{% /entry %}
{% /collection %}

<details><summary>时间范围与来源说明</summary>

这些节点总结当前源码的设计关系，没有添加虚构日期、指标或外部事件。可从 [Canvas 实现说明](/design-lab/) 返回设计展览。
</details>
