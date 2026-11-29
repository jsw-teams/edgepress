---
title: "EdgePress Studio：Markdown 与可视化元素共存"
date: "2026-11-28"
category: "产品更新"
tags: [Markdown, Studio, 静态网站]
summary: "EdgePress 保留 Markdown 写作方式，并提供本地 Studio、可复用布局和按需生成的静态资源。"
---

## 一份内容，两种编辑方式

普通文章仍然写在 Markdown 文件中。需要自定义布局时，可以在本地 Studio 添加元素、调整容器属性，并把元素组合保存为组件。布局数据保存在 Markdown 邻近的 JSON sidecar 中，便于 Git 审阅和版本管理。

## 本地预览

运行 `npm run s` 后，Studio 会构建一个隔离的本地预览。作者可以切换视口、编辑 Markdown、配置元素属性，保存后再生成静态站点。

## 按需运行

普通内容页不加载交互与动画模块。只有配置了相关能力的页面才会获得对应运行时；主题和运行时静态资源使用内容哈希文件名，便于 CDN 长期缓存。

```sh
npm run s
npm run build
```
