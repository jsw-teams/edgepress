---
title: EdgePress
homepage: true
description: 零 WebGL2 依赖、单主色无障碍配色、支持屏幕阅读器与字体缩放，以及 Three.js 风格代码扩展的 3D 空间静态构建器。
---

{% scene class="ep-spatial-hero" layout="split" lighting="studio" depth="deep" %}
{% layer3d z=32 %}
# 打破平面网格的 3D 空间构建器

右侧这只**坐在电脑前敲代码的黑熊**完全由公开的 `EdgePress3D` 代码接口扩展而成——**不依赖 WebGL2**，去掉繁杂参数与按钮堆砌，直接通过鼠标悬停、拖拽旋转、点击与键盘自然互动。

- **丝滑高精度软件 3D**：解析球体高光 + 深度排序多边形 + 浮动 3D 代码火花，彻底告别粗糙锯齿低模。
- **纯粹输入设备交互**：移动鼠标黑熊会注视光标，点击触发加速敲代码，按住拖动 360° 环绕，双击平滑归位。
- **零堆砌无障碍体验**：单主色自动派生 WCAG 明暗配色；字体缩放（`A- / 100% / A+`）收纳入顶部“外观”浮层，所有 3D 交互实时播报给屏幕阅读器。
{% /layer3d %}

{% layer3d z=48 %}
{% object3d shape="custom:office-bear" material="metallic" lighting="studio" height=430 caption="鼠标悬停注视 · 点击加速敲代码 · 拖动 360° 旋转 · 双击归位" /%}
{% /layer3d %}
{% /scene %}

{% collection class="ep-architectural-rail" title="打破常规卡片的空间架构" description="开放景深轨道 · 悬浮编号景深层 · 无 2D 边框裁切" layout="stack" scroll3d=true %}
{% entry title="高精度零 WebGL2 混合渲染" eyebrow="PRECISION 3D" tilt="subtle" depth="medium" motion="rise" %}
融合解析球体光滑高光、菲涅尔边缘光、多边形画家排序与 3D 粒子火花，不依赖 WebGL2 也能呈现圆润细腻的立体质感与 60fps 流畅交互。
{% /entry %}

{% entry title="像 Three.js 一样用代码自由扩展" eyebrow="EXTENSIBILITY" tilt="subtle" depth="medium" motion="rise" motionDelay=80 %}
提供 `Scene`、`PerspectiveCamera`、`Primitives`、`Geometry`、`Material`、`Mesh` 与 `OrbitControls`。无论“办公黑熊”还是下方“磁力星环时空门”，均通过 `EdgePress3D.registerScene()` 零侵入注册。
{% /entry %}

{% entry title="克制的一级界面与全链路无障碍" eyebrow="ACCESSIBILITY" tilt="subtle" depth="medium" motion="rise" motionDelay=140 %}
移除 3D 视口上冗杂的参数读数与按钮堆砌，将字体放大缩小收纳入顶部外观浮层；所有交互均支持键盘方向键与全局 `aria-live` 屏幕阅读器实时播报。
{% /entry %}
{% /collection %}

{% scene layout="split" lighting="neon" scroll3d=true %}
{% layer3d z=28 %}
{% object3d shape="custom:kinetic-portal" lighting="neon" height=390 caption="交互式 3D 磁力星环时空门：移动鼠标触发磁力偏转 · 点击释放能量脉冲" /%}
{% /layer3d %}

{% layer3d z=36 %}
## 超越静态模型：动态 3D 磁力时空门

通过同一套 `EdgePress3D.registerScene()` 扩展接口，不仅可以构建角色场景，还能打造随鼠标磁场偏转、点击触发能量脉冲的多层陀螺星环与环绕卫星：

```js
window.EdgePress3DQueue = window.EdgePress3DQueue || [];
window.EdgePress3DQueue.push((EP3D) => {
  const { Primitives, Mesh, Material } = EP3D;
  EP3D.registerScene("my-sculpture", () => {
    const core = new Mesh(Primitives.smoothSphere(0.32), new Material({ type: "metallic", roughness: 0.12 }));
    const spark = new Mesh(Primitives.spark("✦", 14), new Material({ color: [56, 189, 248] }));
    return {
      meshes: [core, spark],
      onFrame(t, _dt, _ctrl, ptr) {
        core.scale = [1 + ptr.pulse * 0.3, 1 + ptr.pulse * 0.3, 1 + ptr.pulse * 0.3];
        spark.position = [Math.cos(t * 2) * 0.8, Math.sin(t * 3) * 0.3, Math.sin(t * 2) * 0.8];
      }
    };
  });
});
```
{% /layer3d %}
{% /scene %}

{% section title="自由 360° 拖拽六面体" eyebrow="直接按住立方体任意拖动旋转（带物理惯性），或聚焦后使用方向键" %}
{% cube3d size=230 %}
{% entry title="办公黑熊" %}
解析光滑球体 + 实时打字与 3D 代码火花，鼠标悬停会跟随注视。
{% /entry %}
{% entry title="磁力星环" %}
三层同心陀螺光环与 6 颗轨道卫星，点击触发能量脉冲扩散。
{% /entry %}
{% entry title="无按钮堆砌" %}
默认 3D 视口零参数面板、零按钮遮挡，回归直觉式输入设备操控。
{% /entry %}
{% entry title="字体与读屏" %}
顶部外观浮层内置 85%–150% 字体缩放，全站操作实时向屏幕阅读器播报。
{% /entry %}
{% entry title="单主色配色" %}
仅设定一个主色种子，自动派生明暗两套满足 WCAG 对比度的无障碍配色。
{% /entry %}
{% entry title="代码可扩展" %}
开放 `EdgePress3D` 场景图与原语库，Markdown 一行即可复用自定义 3D。
{% /entry %}
{% /cube3d %}
{% /section %}

{% section title="开放式 3D 环形轮播" eyebrow="支持左右拖拽或直接点击两侧空间面板切换" scroll3d=true %}
{% carousel3d radius=310 %}
{% entry title="通用 Canvas 主题" eyebrow="01 · 架构" %}
不锁定刚性预设，既能服务博客与文档，也能承接大胆的空间展示页。
{% /entry %}

{% entry title="无边框 3D 舞台" eyebrow="02 · 自由" %}
彻底移除外层 `overflow: hidden` 与刚性 2D 边框，让所有三维运动舒展自然。
{% /entry %}

{% entry title="高精度软件光栅" eyebrow="03 · 品质" %}
零 WebGL2 依赖却拥有圆润高光与动态光影，跨平台零上下文丢失。
{% /entry %}

{% entry title="包容性无障碍" eyebrow="04 · 体验" %}
完整键盘导航、字体缩放、语义描述与省流/减弱动态自动降级。
{% /entry %}
{% /carousel3d %}
{% /section %}
