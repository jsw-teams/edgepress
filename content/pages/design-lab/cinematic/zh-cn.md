---
title: "电影叙事：一次发布的三个镜头"
lang: zh-CN
url: /design-lab/cinematic/
summary: "原创场景图与章节推进组成连续镜头，依次观察工作台、装配细节和日出后的检查记录。"
design:
  preset: cinematic
  palette: cinematic
  layout: scroll-chapters
---

这是一组示例镜头，不代表真实产品发布记录。画面从夜间工作台横移到装配细节，最后停在晨光中的检查纸页。

{% section id="cinematic-reel" title="镜头一 · 工作台" layout="full-bleed-story" %}
![原创电影式场景：夜间工作台、纸质工程图、正在装配的小型电路和远处的服务器架，画面从蓝黑过渡到晨光琥珀色。](/brand/cinematic-story.webp)

夜色中的工作台先交代环境。镜头沿图纸向中央移动，重要对象仍有可读的文字说明。
{% /section %}

```experience
{
  "trigger": "scroll",
  "range": "section",
  "anchor": "#cinematic-reel",
  "tracks": [{
    "target": "#cinematic-reel img",
    "easing": "ease-in-out",
    "keyframes": [
      { "at": 0, "scale": 0.96, "x": -22, "opacity": 0.72 },
      { "at": 0.5, "scale": 1, "x": 0, "opacity": 1 },
      { "at": 1, "scale": 1.04, "x": 18, "opacity": 0.78 }
    ]
  }]
}
```

{% section id="cinematic-detail" title="镜头二 · 装配细节" layout="marginalia" %}
手指、接头与电路板进入画面。这里的文字说明对应图像里的具体对象，而不是泛化的产品卖点。
{% /section %}

{% section id="cinematic-check" title="镜头三 · 检查结果" layout="long-read" %}
日光从右侧窗口进入。画面中可见服务器架和纸面检查记录；示例图没有写入虚构的测试结论。
{% /section %}

[回到设计展览索引](/design-lab/)
