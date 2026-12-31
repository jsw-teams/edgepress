---
title: "科学实验过程回放"
lang: zh-CN
url: /design-lab/scientific-notebook/
summary: "按假设、测量方法、观测和限制记录一次可复现的过程。页面明确区分观察和推断。"
design:
  preset: scientific-notebook
  palette: scientific-notebook
  layout: research-desk
---

{% section id="scientific-notebook-structure" layout="experiment" title="可复现实验步骤" %}
按假设、测量方法、观测和限制记录一次可复现的过程。页面明确区分观察和推断。

{% section layout="task-flow" title="记录过程" %}
{% slot name="body" %}
### 01 · 提出假设

写明要验证的问题、预期变化和适用范围。
{% /slot %}
{% slot name="aside" %}
### 02 · 记录方法

列出输入、设备、单位与重复步骤，让他人可以复查。
{% /slot %}
{% /section %}

### 03 · 报告观察

把实际观察和解释分开，附上误差、缺失值与尚未验证的部分。
{% /section %}
