(()=>{
  window.EdgePress.register("toc", "[data-ep-toc]", (toc, scope) => {
    const area = toc.closest(".ep-article-layout, main");
    const article = area?.querySelector("article") || area;
    const title = toc.querySelector("summary");
    const nav = toc.querySelector("nav");
    if (!article || !title || !nav) return;
    const entries = [...nav.querySelectorAll("a")].map(link => {
      const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      if (heading && article.contains(heading)) return { link, heading };
    }).filter(Boolean);
    if (!entries.length) return;
    const current = scope.element("span", "ep-toc-section");
    const progress = scope.element("span", "ep-toc-progress");
    current.setAttribute("aria-hidden", "true");
    progress.setAttribute("aria-hidden", "true");
    title.append(current, progress);
    let rail, selected, previous, visible = entries, inset = 0;
    const offset = () => {
      const header = scope.getState("headerHeight", 0);
      inset = header + (rail && toc.open ? 0 : title.offsetHeight);
      document.documentElement.style.setProperty("--ep-reading-inset", inset + "px");
    };
    const reveal = () => {
      if (!toc.open || !selected || nav.contains(document.activeElement)) return;
      const bounds = nav.getBoundingClientRect();
      const item = selected.link.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) nav.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2;
    };
    function select(entry) {
      if (entry === selected) return;
      selected?.link.removeAttribute("aria-current");
      selected = entry;
      current.textContent = selected?.link.textContent || "";
      selected?.link.setAttribute("aria-current", "location");
      if (rail) reveal();
    }
    function update() {
      const box = article.getBoundingClientRect();
      const bottom = innerHeight - scope.getState("dockHeight", 0);
      const range = box.height - bottom + inset;
      const pct = Math.round(Math.max(0, Math.min(1, range > 0 ? (inset - box.top) / range : Number(box.bottom <= bottom))) * 100);
      if (pct !== previous) {
        previous = pct;
        progress.textContent = pct + "%";
        toc.style.setProperty("--toc-progress", pct + "%");
      }
      const line = inset + parseFloat(getComputedStyle(article).fontSize) * 1.5;
      let i = 0, end = visible.length;
      while (i < end) {
        const pivot = (i + end) >>> 1;
        if (visible[pivot].heading.getBoundingClientRect().top <= line) i = pivot + 1;
        else end = pivot;
      }
      select(box.bottom <= bottom + 1 && range > 0 ? visible.at(-1) : visible[Math.max(0, i - 1)]);
    }
    const schedule = () => scope.frame(update);
    function layout() {
      const next = getComputedStyle(toc).getPropertyValue("--ep-rail").trim() === "1";
      if (next !== rail) {
        rail = next;
        toc.open = rail;
        toc.dataset.epTocMode = rail ? "rail" : "inline";
      }
      visible = entries.filter(entry => entry.heading.getClientRects().length);
      offset();
      schedule();
    }
    function outside(e) {
      if (!rail && toc.open && !toc.contains(e.target)) toc.open = false;
    }
    scope.listen(document, "pointerdown", outside);
    scope.listen(document, "focusin", outside);
    scope.listen(toc, "toggle", () => {
      if (rail && !toc.open && toc.dataset.epTocCollapsible === "false") {
        toc.open = true;
        return;
      }
      offset();
      schedule();
      if (toc.open) scope.frame(reveal);
    });
    scope.listen(toc, "keydown", e => {
      if (e.key === "Escape" && toc.open) {
        e.preventDefault();
        toc.open = false;
        title.focus();
        return;
      }
      if (!toc.open || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey) return;
      const i = entries.findIndex(entry => entry.link === e.target);
      const last = entries.length - 1;
      const next = { ArrowDown: Math.min(last, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: last }[e.key];
      if (typeof next === "number") {
        e.preventDefault();
        entries[next].link.focus();
      }
    });
    scope.listen(nav, "click", e => {
      if (e.defaultPrevented || e.button || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const entry = entries.find(item => item.link === e.target.closest("a"));
      if (!entry) return;
      if (!rail) toc.open = false;
      const { heading } = entry;
      scope.emit("reveal", heading);
      for (let node = heading.parentElement; node && node !== article; node = node.parentElement) {
        if (node.localName === "details") node.open = true;
      }
      select(entry);
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    });
    scope.listen(window, "scroll", schedule, { passive: true });
    scope.listen(window, "resize", layout);
    scope.listen(window, "hashchange", schedule);
    scope.listen(article, "toggle", layout, true);
    scope.resize(article, layout);
    scope.resize(title, offset);
    scope.on("state:headerHeight", layout);
    scope.on("state:dockHeight", schedule);
    scope.on("tabs:select", layout);
    layout();
    return () => {
      current.remove();
      progress.remove();
      document.documentElement.style.removeProperty("--ep-reading-inset");
    };
  });
})();
