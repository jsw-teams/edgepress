---
title: "数据新闻：每一步都标明样本"
lang: zh-CN
url: /design-lab/data-journalism/
summary: "使用原生 meter 展示明确标注的构造示例值；图表不暗示它们来自真实统计。"
design:
  preset: data-journalism
  palette: data-journalism
  layout: data-story
---

## 阅读这组图表

以下数字仅是为了演示版式而构造的示例数据，不是 EdgePress 使用统计、用户数据或研究结论。每条读数同时显示数值和比较上限。

{% collection id="sample-chart" title="构造示例：一组内容处理步骤" layout="data-story" %}
{% entry title="来源文件" eyebrow="01 · INPUT" metric=18 metricMax=40 metricLabel="示例文件数" tags="sample,not-real" %}
代表送入一次演示构建的文件数量。此数值是版式样例。
{% /entry %}
{% entry title="生成页面" eyebrow="02 · RENDER" metric=27 metricMax=40 metricLabel="示例页面数" tags="sample,not-real" %}
表示示意流程中的输出量级，不能推导实际项目规模。
{% /entry %}
{% entry title="静态资源" eyebrow="03 · OUTPUT" metric=34 metricMax=40 metricLabel="示例资源数" tags="sample,not-real" %}
对照条的上限为 40；实际测量需要另外记录构建环境和统计口径。
{% /entry %}
{% /collection %}

### 口径

测量的单位是“示例对象数”，上限固定为 40；数据由本页作者为演示创建，没有外部来源，也不支持推断真实性能。

### 读图限制

真实数据新闻需要给出来源、时间范围、缺失值处理和可复查的原始数据。本页只演示语义化读数与分段解释的排版。
