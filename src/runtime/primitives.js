(()=>{
  window.EdgePress.register("tabs", "[data-ep-tabs]", (root, scope) => {
    const owned = role => [...root.querySelectorAll('[role="' + role + '"]')].filter(el => el.closest("[data-ep-tabs]") === root);
    const tabs = owned("tab");
    const panels = owned("tabpanel");
    const list = owned("tablist")[0];
    if (!list || !tabs.length || tabs.length !== panels.length) return;
    let current = -1;
    const activate = (index, focus = false) => {
      if (index < 0 || index >= tabs.length) return;
      if (index !== current) {
        current = index;
        tabs.forEach((tab, i) => {
          const selected = i === index;
          tab.setAttribute("aria-selected", String(selected));
          tab.tabIndex = selected ? 0 : -1;
          panels[i].hidden = !selected;
          panels[i].tabIndex = 0;
        });
        scope.emit("tabs:select", { root, index, panel: panels[index] });
      }
      if (focus) tabs[index].focus();
    };
    scope.listen(list, "click", e => activate(tabs.indexOf(e.target.closest('[role="tab"]'))));
    scope.listen(list, "keydown", e => {
      const i = tabs.indexOf(e.target);
      if (i < 0 || e.ctrlKey || e.altKey || e.metaKey) return;
      const vertical = list.getAttribute("aria-orientation") === "vertical";
      const delta = !vertical && getComputedStyle(list).direction === "rtl" ? -1 : 1;
      const actions = {
        [vertical ? "ArrowDown" : "ArrowRight"]: (i + delta + tabs.length) % tabs.length,
        [vertical ? "ArrowUp" : "ArrowLeft"]: (i - delta + tabs.length) % tabs.length,
        Home: 0, End: tabs.length - 1
      };
      if (!Object.hasOwn(actions, e.key)) return;
      e.preventDefault();
      activate(actions[e.key], true);
    });
    const reveal = node => activate(panels.findIndex(panel => panel.contains(node)));
    scope.on("reveal", reveal);
    const hash = () => {
      try { reveal(document.getElementById(decodeURIComponent(location.hash.slice(1)))); } catch {}
    };
    scope.listen(window, "hashchange", hash);
    hash();
    if (current < 0) activate(Math.max(0, tabs.findIndex(tab => tab.getAttribute("aria-selected") === "true")));
    return () => panels.forEach(panel => { panel.hidden = false; });
  });
})();
