---
title: "构成主义动态海报"
lang: zh-CN
url: /design-lab/constructivism/
summary: "文字、斜向边界和编号组成一条向前的视觉路径，页面以编辑式海报呈现技术主题。"
design:
  preset: constructivism
  palette: constructivism
  layout: full-bleed-story
---

{% section id="constructivism-structure" layout="full-bleed-story" title="构图与信息关系" %}
文字、斜向边界和编号组成一条向前的视觉路径，页面以编辑式海报呈现技术主题。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="constructivism-behavior" layout="long-read" title="交互与动态节奏" %}
向下阅读时海报标题沿斜线展开，反向滚动恢复起始构图。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [
    {
      "target": "#constructivism-structure h2",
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

