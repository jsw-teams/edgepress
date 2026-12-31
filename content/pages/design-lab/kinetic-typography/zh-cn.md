---
title: "动态字体：字形作为场景"
lang: zh-CN
url: /design-lab/kinetic-typography/
summary: "标题直接承担空间构图；沿章节阅读时，字号、字重和字距连续改变。"
design:
  preset: kinetic-typography
  palette: kinetic-typography
  layout: free-composition
---

## 阅读状态实验

### 字体是一种空间 {#kinetic-title}

#### 行距

这一页把标题当作空间对象。阅读到章节末尾时，字号和字距连续展开；正文与链接始终保留原生可读性。

滚动到下方，再回到此处，观察标题如何随章节进度收紧和展开。动态减少偏好会保留页面的初始排版。

```experience
{
  "trigger": "scroll",
  "range": "section",
  "anchor": "#kinetic-field",
  "tracks": [{
    "target": "#kinetic-title",
    "easing": "ease-in-out",
    "keyframes": [
      { "at": 0, "fontSize": 34, "fontWeight": 420, "letterSpacing": 1 },
      { "at": 0.5, "fontSize": 74, "fontWeight": 720, "letterSpacing": -2 },
      { "at": 1, "fontSize": 128, "fontWeight": 880, "letterSpacing": -7 }
    ]
  }]
}
```

{% section id="kinetic-field" title="标题作为画面" layout="full-bleed-story" %}
## 字形 / 字距 / 方向

大标题不是装饰标签：字的宽度与重量指示章节状态。缩窄窗口时，它回到一列，阅读顺序不变。

**静态入口** · [回到设计展览](/design-lab/)
{% /section %}
