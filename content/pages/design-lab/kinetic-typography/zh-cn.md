---
title: "动态字体主页"
lang: zh-CN
url: /design-lab/kinetic-typography/
summary: "姓名与作品目录组成页面的主视觉。每个字重变化都与章节进度相关，正文仍保持稳定阅读尺度。"
design:
  preset: kinetic-typography
  palette: kinetic-typography
  layout: free-composition
---

{% section id="kinetic-typography-structure" layout="free-composition" title="构图与信息关系" %}
姓名与作品目录组成页面的主视觉。每个字重变化都与章节进度相关，正文仍保持稳定阅读尺度。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="kinetic-typography-behavior" layout="long-read" title="交互与动态节奏" %}
标题沿阅读进度从紧凑字标展开为项目目录，提供暂停控制。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [
    {
      "target": "#kinetic-typography-structure h2",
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

