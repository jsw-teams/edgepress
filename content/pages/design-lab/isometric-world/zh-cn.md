---
title: "等距空间：来源、转换与输出"
lang: zh-CN
url: /design-lab/isometric-world/
summary: "以明确的高度层级和阅读方向说明静态构建路径，不把位置伪装成数据关系。"
design:
  preset: isometric-world
  palette: isometric-world
  layout: isometric
---

## 一份静态发布物的空间剖面

从左上角的内容来源开始，向右下方阅读构建过程，再沿高度差看到静态输出。深度只表达层级，不代表测量数据。

{% collection id="isometric-build" title="发布路径的空间层" layout="isometric" %}
{% entry id="source" z=0 status="底层 · 01" title="Markdown 来源" %}
文章与声明式块是可版本管理的输入。
{% /entry %}
{% entry id="compiler" z=32 status="中层 · 02" title="EdgePress 构建" %}
内容、主题和配置在本地构建阶段汇合。
{% /entry %}
{% entry id="static" z=64 status="上层 · 03" title="静态文件" %}
HTML、CSS、脚本和媒体生成到站点输出目录。
{% /entry %}
{% entry id="host" z=96 status="发布 · 04" title="托管与访问" %}
把输出目录发布到现有静态托管平台即可。
{% /entry %}
{% /collection %}

## 非空间阅读顺序

即使去掉投影和阴影，四个节点仍按来源、构建、输出、发布的顺序构成一条可读流程。小屏会收成单列。
