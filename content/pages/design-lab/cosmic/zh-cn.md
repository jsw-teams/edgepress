---
title: "宇宙观测：中心、轨道与尺度"
lang: zh-CN
url: /design-lab/cosmic/
summary: "以真实中心节点和轨道对象组织观测过程，刻意标明这不是按比例的天体模型。"
design:
  preset: cosmic
  palette: cosmic
  layout: orbital
---

## 观测站坐标

中心节点代表一次观测记录；外围对象表示从校准、成像、注释到复核的阅读路径。位置表达过程关系，不代表天体间的真实距离或大小。

{% collection id="observation-orbit" title="观测流程" layout="orbital" %}
{% entry id="observation" title="目标记录" status="中心" %}
指定观测对象、时间范围与仪器配置；每一项都保留文本说明。
{% /entry %}
{% entry id="calibrate" title="校准" status="01" %}
先检查焦点、视场与当前观测条件。
{% /entry %}
{% entry id="capture" title="成像" status="02" %}
保存图像来源与采集设置，避免将示意图误认成测量结果。
{% /entry %}
{% entry id="annotate" title="注释" status="03" %}
把标记和观察说明附到实际图像位置。
{% /entry %}
{% entry id="review" title="复核" status="04" %}
再次查看原始材料，并标出尚未确认的解释。
{% /entry %}
{% /collection %}

## 读图限制

窄屏按校准、成像、注释和复核的顺序阅读。即使没有空间定位脚本，中心记录和所有步骤仍是普通 HTML 文本。
