---
title: "知识关系网络"
lang: zh-CN
url: /design-lab/knowledge-atlas/
summary: "以真实引用和标签连接主题节点。每个节点都有独立页面入口和说明文字。"
design:
  preset: knowledge-atlas
  palette: knowledge-atlas
  layout: knowledge-network
---

{% section id="knowledge-atlas-structure" layout="knowledge-network" title="知识节点与关系" %}
以真实引用和标签连接主题节点。每个节点都有独立页面入口和说明文字。

{% collection layout="knowledge-network" %}
{% entry title="核心概念" href="#core-node" status="索引" %}
定义、来源和本页涉及的核心主张。
{% /entry %}
{% entry title="实现方法" href="#method-node" status="方法" %}
与核心概念对应的步骤、约束及实现说明。
{% /entry %}
{% entry title="相关记录" href="#record-node" status="引用" %}
可继续阅读的原始文章及其引用位置。
{% /entry %}
{% /collection %}
{% /section %}

{% section id="knowledge-atlas-behavior" layout="long-read" title="节点说明" %}
### 核心概念 {#core-node}

关系由当前页面的语义入口表达。

### 实现方法 {#method-node}

节点链接直接定位到说明，不依赖图形点选。

### 相关记录 {#record-node}

实际站点中应由构建索引生成反向链接。
{% /section %}
