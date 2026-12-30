---
title: "原位展开及流体布局"
lang: zh-CN
url: /design-lab/material-expressive/
summary: "内容根据用户选择让出空间，展开状态直接对应真实说明，不把全部内容预先塞入卡片。"
design:
  preset: material-expressive
  palette: material-expressive
  layout: inline-expansion
---

{% section id="material-expressive-structure" layout="inline-expansion" title="原位内容展开" %}
内容根据用户选择让出空间，展开状态直接对应真实说明，不把全部内容预先塞入卡片。

{% details label="查看项目结构" %}
项目说明、版本和相关链接在同一个内容位置展开。关闭后恢复目录空间。
{% /details %}

{% details label="查看研究记录" %}
研究记录保留来源、日期与关联文章，选择后仍可直接访问独立页面。
{% /details %}
{% /section %}

{% section id="material-expressive-behavior" layout="long-read" title="状态说明" %}
原生 details 元素支持键盘、触摸和无脚本访问。
{% /section %}
