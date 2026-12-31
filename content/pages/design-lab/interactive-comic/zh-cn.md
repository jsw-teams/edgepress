---
title: "互动漫画：一次静态发布"
lang: zh-CN
url: /design-lab/interactive-comic/
summary: "四格原创插画与四个对应步骤按镜头顺序组成可横向浏览的分镜。"
design:
  preset: interactive-comic
  palette: interactive-comic
  layout: storyboard
---

## 阅读顺序：从左到右，再向下

![EdgePress 原创四格漫画：写 Markdown、运行 edgepress g、得到静态网页，再由读者在手机打开。](/brand/publishing-comic.webp)

{% collection id="comic-sequence" title="发布的四个分镜" layout="comic-panels" ordered=true %}
{% entry title="01 · 写作" status="输入" %}
作者先把内容写在可版本管理的 Markdown 文件中。
{% /entry %}
{% entry title="02 · 构建" status="命令" %}
运行 `edgepress g`，构建器读取配置和内容。
{% /entry %}
{% entry title="03 · 输出" status="文件" %}
页面变成普通静态文件，可以直接托管。
{% /entry %}
{% entry title="04 · 阅读" status="浏览" %}
读者通过桌面或手机访问同一份发布内容。
{% /entry %}
{% /collection %}

画面标题和正文重复说明了四格顺序。窄屏按同样顺序向下排列，键盘用户可以通过文章标题逐格浏览。
