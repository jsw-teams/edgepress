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
{% object3d shape="custom:section-model" label="建筑剖面示意结构" spin=false height=470 explode=true views=[{"label":"南侧剖面","rx":0.38,"ry":-0.53,"zoom":1.28,"explode":0},{"label":"分层拆解","rx":0.57,"ry":-0.69,"zoom":1.13,"explode":1},{"label":"天井平面","rx":1.43,"ry":-0.1,"zoom":1.34,"explode":0.14}] /%}
{% /scene %}

从南面看进去，首层的长桌靠近开口，夹层留出挑空，光线从屋顶的天窗落到楼梯旁。轻触模型可分离屋顶、夹层和地面，观察三个开口的相对位置。模型用于说明空间关系，尺寸仅作示意。
{% /section %}

{% section id="architectural-behavior" layout="long-read" title="光线与材料" %}
浅色楼板反射天光，深色立柱标出承重位置。西侧木格栅在保留视线的同时遮挡低角度日照，东侧楼梯把阅读区与夹层连接起来。
{% /section %}
