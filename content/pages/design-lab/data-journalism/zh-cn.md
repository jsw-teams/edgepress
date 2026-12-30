---
title: "数据新闻滚动叙事"
lang: zh-CN
url: /design-lab/data-journalism/
summary: "用真实数据来源、口径、图表说明和结论边界组织报道。示例页只提供结构，不填虚构统计。"
design:
  preset: data-journalism
  palette: data-journalism
  layout: data-story
---

{% section id="data-journalism-structure" layout="data-story" title="构图与信息关系" %}
用真实数据来源、口径、图表说明和结论边界组织报道。示例页只提供结构，不填虚构统计。

### 内容顺序

先确认标题、上下文和可直接访问的主要入口，再进入补充说明。页面根据屏幕宽度重排内容关系；窄屏保持相同的阅读顺序，宽屏才使用多栏或空间布局。
{% /section %}

{% section id="data-journalism-behavior" layout="long-read" title="交互与动态节奏" %}
章节切换会选中对应说明并同步进度标记，跳过章节仍能恢复正确状态。

### 访问方式

页面中的链接、目录和原生展开控件都能通过键盘操作。启用减少动态偏好时，主要信息仍然完整可见。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [
    {
      "target": "#data-journalism-structure h2",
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

