---
title: "建筑剖面及光影空间"
lang: zh-CN
url: /design-lab/architectural/
summary: "从平面、剖面、光线方向和材料说明构成空间阅读，层次明确服务于结构理解。"
design:
  preset: architectural
  palette: architectural
  layout: architectural-section
---

{% section id="architectural-structure" layout="architectural-section" title="剖面阅读" %}
从平面、剖面、光线方向和材料说明构成空间阅读，层次明确服务于结构理解。

{% scene id="architecture-section" layout="architectural-section" lighting="studio" scroll3d=false %}
{% object3d shape="custom:section-model" label="建筑剖面示意结构" spin=false height=300 /%}
{% /scene %}

剖面状态具有清楚的文字说明，模型是示意几何，不代表真实建筑测量。
{% /section %}

{% section id="architectural-behavior" layout="long-read" title="光线与材料" %}
剖面与说明可以独立阅读；变化尊重减少动态偏好。
{% /section %}
