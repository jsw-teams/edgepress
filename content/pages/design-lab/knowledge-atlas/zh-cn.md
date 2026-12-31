---
title: "知识星图：可追溯的关系节点"
lang: zh-CN
url: /design-lab/knowledge-atlas/
summary: "节点关系来自页面里明确声明的引用；文字节点与普通链接构成无图形替代路径。"
design:
  preset: knowledge-atlas
  palette: knowledge-atlas
  layout: knowledge-network
---

这张图只画出本页声明的关系。节点位置由内容次序确定，连线来自 `related` 字段；主题筛选保留普通文章标题和正文。

{% collection id="knowledge-map" title="知识节点与明确引用" layout="knowledge-network" %}
{% entry id="markdown" related="layout" tags="source,content" title="Markdown 内容源" status="来源" %}
文章、页面和声明式块组成可版本管理的来源文件。
{% /entry %}
{% entry id="layout" related="markdown,rendering" tags="composition,layout" title="布局语义" status="结构" %}
章节正文、集合条目和空间对象通过不同区域表达。
{% /entry %}
{% entry id="rendering" related="layout,static-output" tags="build,output" title="静态渲染" status="输出" %}
构建把内容关系转换成普通 HTML、CSS 和按需脚本。
{% /entry %}
{% entry id="static-output" related="markdown,rendering" tags="distribution,output" title="可移植文件" status="结果" %}
生成结果可以部署在常见静态托管平台，不要求运行内容数据库。
{% /entry %}
{% /collection %}

## 线性阅读顺序

如果图形交互不可用，以上节点仍按来源、结构、输出和结果的顺序阅读。每条关系都来自可检查的节点 ID，不根据颜色或位置猜测。
