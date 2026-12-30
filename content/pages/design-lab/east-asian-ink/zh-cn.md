---
title: "东方水墨长卷"
lang: zh-CN
url: /design-lab/east-asian-ink/
summary: "以远近层次、标题、留白与段落共同形成连续长卷。每一段都记录一次观察。"
design:
  preset: east-asian-ink
  palette: east-asian-ink
  layout: continuous-scroll
---

{% section id="east-asian-ink-structure" layout="continuous-scroll" title="构图与信息关系" %}
以远近层次、标题、留白与段落共同形成连续长卷。每一段都记录一次观察。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="east-asian-ink-behavior" layout="long-read" title="交互与动态节奏" %}
章节标记与正文路径相连；跳转后仍保留线性阅读次序。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [
    {
      "target": "#east-asian-ink-structure h2",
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

