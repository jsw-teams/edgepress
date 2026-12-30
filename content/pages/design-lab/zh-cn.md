---
title: "Canvas 设计实验室"
lang: zh-CN
url: /design-lab/
summary: "60 种 Canvas 设计语言的独立静态网页实例；所有配置都可通过 Markdown 与声明式参数复用。"
design:
  preset: swiss-editorial
  palette: swiss-editorial
  layout: archive
---

这里的设计预设是 Canvas 统一主题上的组合参数。每个地址都生成独立静态页面，包含具体内容、导航、响应式版式与可访问的操作入口。站点作者可以查看页面源码并复制所需的 Markdown 和配置；这里没有在线编辑器或拖拽构建器。

## 设计语言索引

- [01 · Swiss Editorial](/design-lab/swiss-editorial/) — grid / paper / restrained / swiss-grid
- [02 · Paper & Ink](/design-lab/paper-ink/) — paper / paper / slow / book-pages
- [03 · Bauhaus](/design-lab/bauhaus/) — geometry / flat / snappy / comic-panels
- [04 · Constructivism](/design-lab/constructivism/) — diagonal / rough / decisive / full-bleed-story
- [05 · De Stijl](/design-lab/de-stijl/) — orthogonal / flat / snappy / continuous-scroll
- [06 · Editorial Collage](/design-lab/editorial-collage/) — collage / paper / layered / timeline
- [07 · Kinetic Typography](/design-lab/kinetic-typography/) — type / flat / kinetic / free-composition
- [08 · Digital Zine](/design-lab/digital-zine/) — zine / paper / playful / zine-spread
- [09 · Letterpress](/design-lab/letterpress/) — letterpress / ink / measured / experiment
- [10 · Newspaper Grid](/design-lab/newspaper-grid/) — newspaper / paper / measured / branching-story
- [11 · Nordic](/design-lab/nordic/) — landscape / natural / slow / full-bleed-story
- [12 · Japanese Minimal](/design-lab/japanese-minimal/) — minimal / paper / restrained / editorial-columns
- [13 · East Asian Ink](/design-lab/east-asian-ink/) — ink-landscape / ink / slow / continuous-scroll
- [14 · Botanical](/design-lab/botanical/) — botanical / natural / growth / spatial-map
- [15 · Wabi-Sabi](/design-lab/wabi-sabi/) — imperfect / rough / slow / free-composition
- [16 · Zen Garden](/design-lab/zen-garden/) — garden / sand / slow / architectural-section
- [17 · Art Nouveau](/design-lab/art-nouveau/) — curvilinear / ornamental / flowing / horizontal-sequence
- [18 · Art Deco](/design-lab/art-deco/) — radial / metal / ceremonial / knowledge-network
- [19 · Scroll Painting](/design-lab/scroll-painting/) — scroll / ink / slow / organic-composition
- [20 · Naturalist](/design-lab/naturalist/) — specimen / natural / measured / orbital
- [21 · Modern Product](/design-lab/modern-product/) — product / flat / snappy / project-index
- [22 · Cobalt Engineering](/design-lab/cobalt-engineering/) — engineering-grid / technical / precise / assembly
- [23 · Material Expressive](/design-lab/material-expressive/) — expressive / soft / elastic / inline-expansion
- [24 · Soft Glass](/design-lab/soft-glass/) — spatial-product / glass / restrained / media-chapters
- [25 · Terminal](/design-lab/terminal/) — terminal / screen / type / engineering-console
- [26 · Blueprint](/design-lab/blueprint/) — blueprint / blueprint / precise / architectural-section
- [27 · Instrument Panel](/design-lab/instrument-panel/) — instrument / screen / responsive / task-flow
- [28 · Public Information](/design-lab/public-information/) — public / flat / direct / task-flow
- [29 · Monochrome Engineering](/design-lab/monochrome-engineering/) — mono-engineering / technical / precise / inline-expansion
- [30 · Technical Schematic](/design-lab/technical-schematic/) — schematic / technical / precise / constraint-canvas
- [31 · Neo Brutalism](/design-lab/neo-brutalism/) — brutal / hard / snappy / long-read
- [32 · Raw Web](/design-lab/raw-web/) — document / browser / direct / editorial-columns
- [33 · Memphis](/design-lab/memphis/) — memphis / pattern / elastic / newspaper
- [34 · Y2K](/design-lab/y2k/) — y2k / metal / elastic / swiss-grid
- [35 · Vaporwave](/design-lab/vaporwave/) — perspective-grid / neon / cinematic / free-composition
- [36 · Glitch Art](/design-lab/glitch-art/) — glitch / screen / interruptible / marginalia
- [37 · Op Art](/design-lab/op-art/) — optical / line / interruptible / full-bleed-story
- [38 · Generative Geometry](/design-lab/generative-geometry/) — generative / geometry / procedural / constraint-canvas
- [39 · Pixel Art](/design-lab/pixel-art/) — pixel / pixel / stepped / project-index
- [40 · Risograph](/design-lab/risograph/) — risograph / halftone / layered / comic-panels
- [41 · Cinematic](/design-lab/cinematic/) — cinematic / film / cinematic / storyboard
- [42 · Spatial Gallery](/design-lab/spatial-gallery/) — gallery / space / camera / exhibition
- [43 · Isometric World](/design-lab/isometric-world/) — isometric / world / explore / isometric
- [44 · Cosmic](/design-lab/cosmic/) — orbital / space / cinematic / storyboard
- [45 · Liquid Organic](/design-lab/liquid-organic/) — fluid / liquid / flowing / continuous-scroll
- [46 · Architectural](/design-lab/architectural/) — architectural / concrete / light / architectural-section
- [47 · Museum Exhibition](/design-lab/museum-exhibition/) — exhibition / gallery / measured / media-chapters
- [48 · Dreamscape](/design-lab/dreamscape/) — surreal / soft / dream / data-story
- [49 · Infinite Atelier](/design-lab/infinite-atelier/) — infinite / studio / explore / infinite-canvas
- [50 · Light & Shadow](/design-lab/light-shadow/) — light-shadow / architectural / light / branching-story
- [51 · Digital Archive](/design-lab/digital-archive/) — archive / paper / measured / timeline
- [52 · Cartographic](/design-lab/cartographic/) — cartographic / map / explore / exhibition
- [53 · Knowledge Atlas](/design-lab/knowledge-atlas/) — knowledge / technical / focus / knowledge-network
- [54 · Scientific Notebook](/design-lab/scientific-notebook/) — notebook / paper / measured / experiment
- [55 · Data Journalism](/design-lab/data-journalism/) — data-story / paper / evidence / data-story
- [56 · Interactive Comic](/design-lab/interactive-comic/) — comic / halftone / cinematic / comic-panels
- [57 · Field Notes](/design-lab/field-notes/) — field-notes / paper / measured / assembly
- [58 · Midnight Research](/design-lab/midnight-research/) — research-dark / screen / focus / knowledge-network
- [59 · Hypertext Library](/design-lab/hypertext-library/) — hypertext / paper / measured / marginalia
- [60 · Temporal Atlas](/design-lab/temporal-atlas/) — temporal / technical / continuous / orbital

## 配置组合

一个页面可以单独覆写预设、配色与布局：

```yaml
design:
  preset: paper-ink
  palette: cobalt-engineering
  layout: marginalia
  motion: measured
```

## 声明式动态

使用 `experience` fenced block 让滚动进度控制真实标题状态。目标选择器限定在受支持的安全语法中，关键帧按 0 到 1 排列。

```experience
{
  "trigger": "scroll",
  "range": "section",
  "tracks": [{
    "target": "#chapter h2",
    "keyframes": [
      { "at": 0, "opacity": 0.6, "scale": 0.96 },
      { "at": 1, "opacity": 1, "scale": 1 }
    ]
  }]
}
```
