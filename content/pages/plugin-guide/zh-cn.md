---
title: "插件与站点扩展"
lang: zh-CN
url: "/pages/plugin-guide/"
summary: "从真实的 Canvas 关系场组件查看站点扩展如何注册内容、资源与生命周期。"
design:
  preset: technical-schematic
  layout: knowledge-network
---

# 让扩展加入页面关系

EdgePress 站点扩展是构建期 JavaScript 模块。模块通过 `register(api, options)` 注册 Markdown 组件、过滤器、生成器、模板 helper、注入点或按路由加载的资源。页面内容仍由 Markdown 和声明式组件组成；Canvas 提供当前站点的色彩、字体与布局语法。

下面的关系场是真实注册的 `signal-field` 组件。节点和连线在静态 HTML 中生成；滑杆按关系层级筛选节点，旁边的有序索引为读屏、键盘与无 JavaScript 场景提供相同内容。

{% signal-field title="出版构建中的关系" note="操作层级控制，观察内容来源、解析和呈现之间的关系。" /%}

## 注册协议

```js
export function register(api) {
  api.addComponent("signal-field", {
    selfClosing: true,
    attributes: {
      title: { type: "string", required: true },
      note: { type: "string", required: true }
    },
    render({ attrs, escapeHtml }) {
      return `<section><h2>${escapeHtml(attrs.title)}</h2><p>${escapeHtml(attrs.note)}</p></section>`;
    }
  });

  api.addAsset({
    path: "components/signal-field.css",
    type: "css",
    component: "signal-field",
    routes: ["/pages/plugin-guide/"]
  });
}
```

在 `components/` 下的模块会自动发现，也可用 `components.load` 指定包或模块。组件负责语义、初始内容与自己的交互状态；CSS 使用 Canvas 设计令牌。`routes` 限定资源输出页面，`component` 记录资源归属。资源以内容哈希命名并去重。

## 构建与运行边界

组件渲染发生在构建阶段，必须同步返回 HTML。使用 `escapeHtml` 处理属性和作者输入。`api.addFilter` 可处理构建钩子，`api.addGenerator` 可从站点数据生成静态页面，`api.inject` 可在受限页面注入可信标记。浏览器脚本只在声明的页面加载，并应支持重复扫描、节点移除及 `pagehide` 清理。

重复注册名称会以构建错误报告；扩展资源必须位于站点目录，不能请求远程运行时代码。查看 [组件指南](/pages/component-guide/)、[Canvas 设计语法](/design-lab/)和[主题配置说明](/pages/theme-guide/)。
