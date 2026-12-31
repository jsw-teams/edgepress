---
title: "组件开发"
lang: zh-CN
summary: "用 Markdown 组合组件并按需加载交互"
---

用 Markdown 组合组件并让 Canvas 按页面内容组织视觉

## 静态内容优先

组件先输出可读 HTML 再按需加载交互资源

```md
{% section layout="split" title="实验记录" %}
左侧说明研究问题，右侧放置数据或媒体。窄屏时内容按阅读顺序展开。
{% /section %}
```

## 组合内容关系

Canvas 根据内容表达连续阅读跨栏时间路径和空间关系

## 注册站点组件

通过 register 添加静态组件并按页面加载交互资源

## 生命周期和无障碍

组件需要处理重复初始化资源缺失键盘操作和节点移除

## 主题开发

查看[主题开发指南](/pages/theme-guide/)
