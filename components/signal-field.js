export function register(api) {
  let instance = 0;
  api.addComponent("signal-field", {
    selfClosing: true,
    attributes: {
      title: { type: "string", required: true },
      note: { type: "string", required: true }
    },
    render({ attrs, escapeHtml }) {
      const id = `ep-signal-field-${++instance}`;
      const title = escapeHtml(attrs.title);
      const note = escapeHtml(attrs.note);
      const nodes = [
        ["markdown", "Markdown", "内容来源", 1],
        ["parser", "解析器", "结构识别", 1],
        ["blocks", "组件块", "语义组合", 2],
        ["canvas", "Canvas", "空间呈现", 2],
        ["static", "静态输出", "可移植页面", 3]
      ];
      const points = [[48, 78], [152, 32], [254, 78], [114, 160], [218, 160]];
      const graph = nodes.map(([nodeId, label, detail], index) => {
        const [x, y] = points[index];
        return `<a class="ep-signal-field__node" data-signal-node="${nodeId}" href="#${id}-${nodeId}" style="--signal-x:${(x / 302) * 100}%;--signal-y:${(y / 198) * 100}%"><strong>${label}</strong><span>${detail}</span></a>`;
      }).join("");
      const lines = [[0, 1], [1, 2], [0, 3], [3, 4], [4, 2], [2, 3]]
        .map(([a, b]) => {
          const [x1, y1] = points[a];
          const [x2, y2] = points[b];
          const width = Math.hypot(x2 - x1, y2 - y1) / 302 * 100;
          const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
          return `<span data-signal-from="${nodes[a][0]}" data-signal-to="${nodes[b][0]}" style="--line-left:${(x1 / 302) * 100}%;--line-top:${(y1 / 198) * 100}%;--line-width:${width}%;--line-angle:${angle}deg"></span>`;
        }).join("");
      const index = nodes.map(([nodeId, label, detail], i) => `<li data-signal-index="${nodeId}" id="${id}-${nodeId}"><a href="#${id}-${nodeId}"><strong>${label}</strong></a><span>${detail}。关系节点 ${i + 1}。</span></li>`).join("");
      return `<section class="ep-signal-field" data-ep-component="signal-field" aria-labelledby="${id}-title"><header><h3 id="${id}-title">${title}</h3><p>${note}</p></header><div class="ep-signal-field__stage"><div class="ep-signal-field__links" aria-hidden="true">${lines}</div>${graph}</div><label class="ep-signal-field__control">关系层级 <input data-signal-level type="range" min="1" max="3" value="3" step="1" aria-describedby="${id}-status"></label><p class="ep-signal-field__status" id="${id}-status" aria-live="polite">显示全部 5 个关系节点。</p><ol class="ep-signal-field__index">${index}</ol></section>`;
    }
  });
  api.addAsset({ path: "components/signal-field.css", type: "css", component: "signal-field", routes: ["/pages/plugin-guide/"] });
  api.addAsset({ path: "static/edgepress/signal-field-runtime.js", type: "js", component: "signal-field", routes: ["/pages/plugin-guide/"] });
}
