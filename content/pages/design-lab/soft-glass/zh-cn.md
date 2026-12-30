---
title: "跨页面连续媒体转换"
lang: zh-CN
url: /design-lab/soft-glass/
summary: "媒体章节按同一对象与时间关系组织。没有媒体文件的项目显示明确说明，不编造播放状态。"
design:
  preset: soft-glass
  palette: soft-glass
  layout: media-chapters
---

{% section id="soft-glass-structure" layout="media-chapters" title="连续页面媒体" %}
媒体章节按同一对象与时间关系组织。没有媒体文件的项目显示明确说明，不编造播放状态。

### 章节一 · 对象

媒体可在支持 View Transition 的同源静态页面之间保持视觉连续，链接仍是标准页面地址。

### 章节二 · 时间

当存在实际音视频时，章节状态读取媒体播放时间；本示例没有嵌入虚构媒体。

### 章节三 · 备用入口

浏览器不支持连续转换时，直接使用正常页面导航。
{% /section %}
