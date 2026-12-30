---
title: "无限二维作品画布"
lang: zh-CN
url: /design-lab/infinite-atelier/
summary: "将作品说明放在可探索的二维空间中；内容仍是普通链接和文本，不依赖游戏式入口。"
design:
  preset: infinite-atelier
  palette: infinite-atelier
  layout: infinite-canvas
---

{% section id="infinite-atelier-structure" layout="infinite-canvas" title="二维空间内容" %}
将作品说明放在可探索的二维空间中；内容仍是普通链接和文本，不依赖游戏式入口。

{% collection id="atelier-nodes" layout="grid" label="作品节点" %}
{% entry title="研究入口" href="#research" status="01" %}
查看研究主题、过程和来源。
{% /entry %}
{% entry title="项目入口" href="#project" status="02" %}
查看项目摘要、版本和技术说明。
{% /entry %}
{% entry title="档案入口" href="#archive" status="03" %}
查看按日期排序的原始记录。
{% /entry %}
{% /collection %}
{% /section %}

{% section id="infinite-atelier-detail" layout="long-read" title="空间探索说明" %}
### 研究入口 {#research}

可通过普通链接进入。

### 项目入口 {#project}

项目与说明使用真实页面地址。

### 档案入口 {#archive}

返回目录时保留用户的浏览位置。
{% /section %}
