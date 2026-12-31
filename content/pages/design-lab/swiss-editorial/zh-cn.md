---
title: "瑞士现代主义：版面对齐与主次秩序"
lang: zh-CN
url: /design-lab/swiss-editorial/
summary: "用宽窄不同的栏位、朱红标记和清晰对齐线组织一份静态出版说明。"
design:
  preset: swiss-editorial
  palette: swiss-editorial
  layout: swiss-grid
---

独立出版系统 / 结构说明
# 页面不是一个容器。

封面、目录、专题和长文承担不同任务。先用最短的文字说明内容，再让阅读路径按实际关系展开。

{% collection id="swiss-publication" title="出版结构" layout="swiss-grid" %}
{% entry id="lead" span=6 eyebrow="主栏 · 入口" title="Markdown 是内容来源" %}
文章、页面与配置写入可审阅的文本文件；内容版本与站点代码一起管理。
{% /entry %}
{% entry id="grid" span=3 eyebrow="栏 02" title="关系决定布局" %}
项目索引、连续文字、并列比较和空间节点使用不同结构。
{% /entry %}
{% entry id="runtime" span=3 eyebrow="栏 03" title="按需加载" %}
普通文章保持静态；声明了播放器或空间对象的页面再加载对应运行时。
{% /entry %}
{% entry id="output" span=6 eyebrow="跨栏结论" title="输出可迁移" %}
`edgepress g` 生成常见托管平台可以直接发布的 HTML、CSS、JavaScript 与媒体文件。
{% /entry %}
{% /collection %}

## 读者从标题进入，再沿栏线找到结构、交互和发布结果。
