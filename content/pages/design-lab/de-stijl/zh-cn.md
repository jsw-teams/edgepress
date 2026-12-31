---
title: "风格派：不等比例平面构成"
lang: zh-CN
url: /design-lab/de-stijl/
summary: "用跨列色块、独立分区和不等比例文字面板形成真实平面构成。"
design:
  preset: de-stijl
  palette: de-stijl
  layout: free-composition
---

## 平面构成 / 01

黑线划分比例不同的平面。色块承担编号与内容类别，空白区域保持连接，不填成相同大小的入口。

{% collection id="destijl-planes" title="不等比例平面" layout="free-composition" %}
{% entry id="red-plane" class="ep-plane ep-plane--red" col=1 row=1 span=7 eyebrow="主平面" title="出版" %}
Markdown 来源与文章结构。
{% /entry %}
{% entry id="blue-plane" class="ep-plane ep-plane--blue" col=8 row=1 span=5 eyebrow="侧向平面" title="关系" %}
知识节点与交叉引用。
{% /entry %}
{% entry id="yellow-plane" class="ep-plane ep-plane--yellow" col=2 row=2 span=4 eyebrow="底边" title="索引" %}
日期和主题入口。
{% /entry %}
{% entry id="white-plane" class="ep-plane ep-plane--white" col=6 row=2 span=7 eyebrow="留白" title="阅读" %}
正文保持完整行宽，不依赖色块才能读懂。
{% /entry %}
{% /collection %}

## 对齐规则

四个面板共享垂直边界，但列宽和行距不同。缩窄视口后按主平面、关系、索引、阅读重排，标题和描述依然完整。
