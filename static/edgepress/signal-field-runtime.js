const roots = new Set();

function mount(root) {
  if (roots.has(root)) return;
  const input = root.querySelector("[data-signal-level]");
  const status = root.querySelector(".ep-signal-field__status");
  const stageNodes = [...root.querySelectorAll("[data-signal-node]")];
  const indexNodes = [...root.querySelectorAll("[data-signal-index]")];
  const links = [...root.querySelectorAll("[data-signal-from][data-signal-to]")];
  if (!input || !status || !stageNodes.length || !indexNodes.length) return;
  roots.add(root);
  const update = () => {
    const level = Number(input.value);
    let visible = 0;
    for (const node of stageNodes) {
      const rank = node.dataset.signalNode === "markdown" || node.dataset.signalNode === "parser" ? 1 : node.dataset.signalNode === "static" ? 3 : 2;
      node.hidden = rank > level;
      if (!node.hidden) visible++;
    }
    for (const node of indexNodes) {
      const rank = node.dataset.signalIndex === "markdown" || node.dataset.signalIndex === "parser" ? 1 : node.dataset.signalIndex === "static" ? 3 : 2;
      node.hidden = rank > level;
    }
    const visibleIds = new Set(stageNodes.filter((node) => !node.hidden).map((node) => node.dataset.signalNode));
    let visibleLinks = 0;
    for (const link of links) {
      link.hidden = !visibleIds.has(link.dataset.signalFrom) || !visibleIds.has(link.dataset.signalTo);
      if (!link.hidden) visibleLinks++;
    }
    status.textContent = `显示 ${visible} 个关系节点及 ${visibleLinks} 条关系，层级 ${level}。`;
  };
  input.addEventListener("input", update);
  root._signalFieldCleanup = () => {
    input.removeEventListener("input", update);
    roots.delete(root);
  };
  update();
}

function scan() {
  document.querySelectorAll('[data-ep-component="signal-field"]').forEach(mount);
  for (const root of roots) if (!root.isConnected) root._signalFieldCleanup?.();
}

scan();
const observer = new MutationObserver(scan);
observer.observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener("pagehide", () => {
  observer.disconnect();
  for (const root of roots) root._signalFieldCleanup?.();
}, { once: true });
