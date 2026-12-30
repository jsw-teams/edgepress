---
title: "电影式项目介绍"
lang: zh-CN
url: /design-lab/cinematic/
summary: "按镜头顺序介绍一次发布：整体、细节、决策和结果。每个段落说明镜头关注对象。"
design:
  preset: cinematic
  palette: cinematic
  layout: storyboard
---

{% section id="cinematic-structure" layout="storyboard" title="构图与信息关系" %}
按镜头顺序介绍一次发布：整体、细节、决策和结果。每个段落说明镜头关注对象。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="cinematic-behavior" layout="long-read" title="交互与动态节奏" %}
镜头进度驱动画面边界及标题尺度；用户可跳转到任一章节。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [
    {
      "target": "#cinematic-structure h2",
      "easing": "ease-out",
      "keyframes": [
        {
          "at": 0,
          "opacity": 0.62,
          "scale": 0.96,
          "x": -14
        },
        {
          "at": 1,
          "opacity": 1,
          "scale": 1,
          "x": 0
        }
      ]
    }
  ]
}
```

