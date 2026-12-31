---
title: "数字档案：时间、主题与来源"
lang: zh-CN
url: /design-lab/digital-archive/
summary: "按实际发布日期排列文章，并将主题入口和原始链接放在同一条目中。"
design:
  preset: digital-archive
  palette: digital-archive
  layout: archive
---

## 从真实发布日期开始

这里直接查询本仓库已经发布的文章。归档时间来自文章元数据；没有记录的年份不会被补造。

{% collection id="digital-records" title="已发布文章" from="posts" order="desc" layout="archive" %}{% /collection %}

## 主题入口

- [静态出版与 Canvas 设计](/design-lab/)
- [媒体和空间组件](/pages/component-guide/)
- [主题与构建说明](/pages/theme-guide/)

每条档案保留文章标题、日期和原有 URL。窄屏按日期连续阅读，桌面页边留出主题索引空间。
