---
title: "无限工作台：对象有真实坐标"
lang: zh-CN
url: /design-lab/infinite-atelier/
summary: "页面对象由坐标布置；拖动平移、按键缩放并复位，链接和文章文字仍可直接操作。"
design:
  preset: infinite-atelier
  palette: infinite-atelier
  layout: infinite-canvas
---

{% section id="infinite-workbench" title="项目工作台坐标" layout="infinite-canvas" %}
画布里的每个对象都使用独立坐标。拖动空白处平移；焦点在画布时可用方向键移动，`+`、`−` 调整比例，`Home` 复位。

{% collection id="atelier-nodes" title="可探索内容对象" layout="infinite-canvas" %}
{% entry id="source" x=-240 y=-110 title="Markdown 来源" status="01" %}
页面和文章保存在可检查的文本文件中。
{% /entry %}
{% entry id="build" x=120 y=-170 title="构建过程" status="02" %}
配置与内容通过 `edgepress g` 生成静态文件。
{% /entry %}
{% entry id="output" x=-80 y=140 title="HTML 输出" status="03" %}
每个链接都指向可直接读取的出版内容。
{% /entry %}
{% entry id="deploy" x=250 y=170 title="托管位置" status="04" %}
静态文件可以移动到兼容的托管平台。
{% /entry %}
{% /collection %}
{% /section %}

## 可访问的线性入口

空间对象仍然是普通文章节点。键盘用户可以按页面次序读取；不支持脚本时，节点会退回文档流，不会丢失内容。
