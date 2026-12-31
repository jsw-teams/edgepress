---
title: "技术蓝图：静态构建剖面"
lang: zh-CN
url: /design-lab/blueprint/
summary: "真实构建步骤以有向依赖关系排列，节点说明对应当前源码入口。"
design:
  preset: blueprint
  palette: blueprint
  layout: knowledge-network
---

这张结构图按依赖关系连接流程节点。它展示的是 EdgePress 的静态构建路径，不是网络拓扑或性能数据。

{% collection id="build-blueprint" title="构建关系与操作路径" layout="knowledge-network" %}
{% entry id="markdown-source" related="config" tags="source,file" title="Markdown 文件" status="内容" %}
文章和页面保留为项目中的文本文件。
{% /entry %}
{% entry id="config" related="markdown-source,command" tags="config,build" title="站点配置" status="配置" %}
主题、导航和输出目录由配置文件决定。
{% /entry %}
{% entry id="command" related="config,validation" tags="command,build" title="edgepress g" status="执行" %}
构建器读取内容与配置并生成静态站点。
{% /entry %}
{% entry id="validation" related="command,html-output" tags="checks,build" title="构建检查" status="检查" %}
链接、媒体和访问性检查可以在发布前运行。
{% /entry %}
{% entry id="html-output" related="validation" tags="output,static" title="静态文件" status="输出" %}
HTML、CSS、JavaScript 和媒体文件可由静态托管服务交付。
{% /entry %}
{% /collection %}

## 方向与剖面

箭头表示作者声明的依赖关系；从任一节点的文字链接或目录都能继续阅读。没有 JavaScript 时，这些步骤仍按文档顺序显示。
