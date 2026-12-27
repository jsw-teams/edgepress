---
title: 星环模型查看器
lang: zh-CN
summary: 用 EdgePress3D 的场景接口控制星环和卫星的轨迹。
---

{% scene layout="split" lighting="neon" scroll3d=true %}
{% layer3d z=28 %}
{% object3d shape="custom:kinetic-portal" lighting="neon" height=390 /%}
{% /layer3d %}

{% layer3d z=36 %}
## 用代码编排星环

用 `EdgePress3D.registerScene()` 注册场景，再用每帧经过的时间控制卫星绕行。下面的例子只用一个球体和一颗卫星。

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
