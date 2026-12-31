---
title: "终端叙事：从命令到静态输出"
lang: zh-CN
url: /design-lab/terminal/
summary: "用真实构建命令解释输入、构建和输出之间的顺序，不模拟未运行的日志。"
design:
  preset: terminal
  palette: terminal
  layout: engineering-console
---

## 一次静态构建

下面的命令来自 EdgePress 项目配置。代码块是操作说明，不是伪造的命令行输出。

### 01 / 进入站点目录

```sh
cd path/to/site
```

站点目录中保存 `site.config.js`、Markdown 内容和依赖锁文件。

### 02 / 调用统一构建入口

```sh
npm run build
```

该脚本实际执行：

```sh
edgepress g
```

### 03 / 检查静态产物

```text
dist/
  index.html
  archives/
  assets/
```

目录示例说明常见输出结构，不表示某一次构建日志。真实页面数量由每个站点的内容和配置决定。

[打开 EdgePress 构建说明](/posts/2026-11-28-welcome-edgepress-v2/)
