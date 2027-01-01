---
title: 一阵桌上的风
lang: zh-CN
summary: 转动视角，看黄铜网罩后的扇叶和系在网罩上的红飘带。
---

{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=480 explode=true hud=true views=[{"label":"合拢","ry":0.64,"zoom":1.4,"explode":0},{"label":"分离","ry":1.22,"zoom":1.07,"explode":1}] poster="/models/desk-fan.webp" label="薄荷绿台扇缓慢摇头，四片扇叶转动，红飘带随风起伏" /%}

从侧面看，红飘带的一端系在黄铜网罩上，另一端随风摆动。拖动台扇或按方向键改变视角。长按后横移可以拆开网罩，双击恢复初始视角。聚焦后按 E 拆开或合拢，按空格暂停转动。

## 在自己的页面上试一试

[下载台扇模型](/models/desk-fan.glb)，放进站点的 `static/models/` 目录，再把下面这一行复制到 Markdown 页面中。

```md
{% object3d src="/models/desk-fan.glb" clip="Breeze" spin=false height=480 explode=true /%}
```

`spin=false` 固定相机的初始角度。把 `speed` 设为 `40` 可以慢放，改用 `clip="none"` 可以观察静止的扇叶。

机头和扇叶各有一条旋转轨道。两根骨骼控制飘带的弯曲，形态目标给布面叠加细小的波纹。转动视角时，留意黄铜和搪瓷表面不同的反光。
