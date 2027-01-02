(()=>{
  window.EdgePress.register("toc", "[data-ep-toc]", (toc, scope) => {
    const area = toc.closest(".ep-article-layout, main");
    const article = area?.querySelector("article") || area;
    const title = toc.querySelector("summary");
    const nav = toc.querySelector("nav");
    const topBtn = toc.querySelector("[data-toc-top]");
    if (!article || !title || !nav) return;
    const entries = [...nav.querySelectorAll("[data-toc-target], a[href^='#']")].map(link => {
      const targetId = link.dataset.tocTarget || (link.hash ? decodeURIComponent(link.hash.slice(1)) : "");
      const heading = targetId ? document.getElementById(targetId) : null;
      if (heading && article.contains(heading)) return { link, heading };
    }).filter(Boolean);
    if (!entries.length) return;
    const current = scope.element("span", "ep-toc-section");
    const progress = scope.element("span", "ep-toc-progress");
    current.setAttribute("aria-hidden", "true");
    progress.setAttribute("aria-hidden", "true");
    let inlineTopBtn = null;
    if (topBtn) {
      inlineTopBtn = scope.element("button", "ep-toc-inline-top");
      inlineTopBtn.type = "button";
      inlineTopBtn.dataset.ready = "false";
      inlineTopBtn.disabled = true;
      inlineTopBtn.setAttribute("aria-label", topBtn.getAttribute("aria-label") || "Back to top");
      inlineTopBtn.title = topBtn.getAttribute("aria-label") || "Back to top";
      const arrow = scope.element("span", "ep-toc-top-arrow", "↑");
      arrow.setAttribute("aria-hidden", "true");
      inlineTopBtn.append(arrow);
      scope.listen(inlineTopBtn, "click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!rail) toc.open = false;
        const main = toc.closest("main");
        if (main) {
          if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
          main.focus({ preventScroll: true });
        }
        window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      });
      title.append(current, progress, inlineTopBtn);
    } else {
      title.append(current, progress);
    }
    let rail, selected, previous, visible = entries, inset = 0, articleFontSize = 16;
    const offset = (entry) => {
      const header = scope.getState("headerHeight", 0);
      const titleH = rail && toc.open
        ? 0
        : Math.round(entry?.borderBoxSize?.[0]?.blockSize ?? entry?.contentRect?.height ?? title.offsetHeight);
      inset = header + titleH;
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
      if (rail) scope.frame(reveal);
    }
    function update() {
      // Read ALL layout geometry FIRST before writing DOM/styles (zero forced reflow)
      const box = article.getBoundingClientRect();
      const y = scrollY;
      const bottom = innerHeight - scope.getState("dockHeight", 0);
      const range = box.height - bottom + inset;
      const pct = Math.round(Math.max(0, Math.min(1, range > 0 ? (inset - box.top) / range : Number(box.bottom <= bottom))) * 100);
      const line = inset + articleFontSize * 1.5;
      let i = 0, end = visible.length;
      while (i < end) {
        const pivot = (i + end) >>> 1;
        if (visible[pivot].heading.getBoundingClientRect().top <= line) i = pivot + 1;
        else end = pivot;
      }
      const nextEntry = box.bottom <= bottom + 1 && range > 0 ? visible.at(-1) : visible[Math.max(0, i - 1)];
      if (pct !== previous) {
        previous = pct;
        progress.textContent = pct + "%";
        toc.style.setProperty("--toc-progress", pct + "%");
      }
      if (topBtn) {
        const showTop = y > 180;
        const readyStr = String(showTop);
        if (topBtn.dataset.ready !== readyStr) topBtn.dataset.ready = readyStr;
        if (topBtn.disabled !== !showTop) topBtn.disabled = !showTop;
        if (inlineTopBtn) {
          if (inlineTopBtn.dataset.ready !== readyStr) inlineTopBtn.dataset.ready = readyStr;
          if (inlineTopBtn.disabled !== !showTop) inlineTopBtn.disabled = !showTop;
        }
      }
      select(nextEntry);
    }
    const schedule = () => scope.frame(update);
    function layout() {
      // Batch ALL geometric/style reads BEFORE DOM writes (zero forced reflow)
      const next = getComputedStyle(toc).getPropertyValue("--ep-rail").trim() === "1";
      const fs = parseFloat(getComputedStyle(article).fontSize);
      if (Number.isFinite(fs) && fs > 0) articleFontSize = fs;
      const nextVisible = entries.filter(entry => entry.heading.offsetParent !== null || entry.heading.getClientRects().length > 0);
      const header = scope.getState("headerHeight", 0);
      const titleH = next ? 0 : title.offsetHeight;
      if (next !== rail) {
        rail = next;
        toc.open = rail;
        toc.dataset.epTocMode = rail ? "rail" : "inline";
      }
      visible = nextVisible;
      inset = header + (rail && toc.open ? 0 : titleH);
      document.documentElement.style.setProperty("--ep-reading-inset", inset + "px");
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
      const trigger = e.target.closest("[data-toc-target], a");
      const entry = entries.find(item => item.link === trigger);
      if (!entry) return;
      e.preventDefault();
      if (!rail) toc.open = false;
      const { heading } = entry;
      scope.emit("reveal", heading);
      for (let node = heading.parentElement; node && node !== article; node = node.parentElement) {
        if (node.localName === "details") node.open = true;
      }
      select(entry);
      const targetTop = Math.max(0, heading.getBoundingClientRect().top + scrollY - inset - 12);
      window.scrollTo({ top: targetTop, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    });
    if (topBtn) {
      scope.listen(topBtn, "click", () => {
        if (!rail) toc.open = false;
        const main = toc.closest("main");
        if (main) {
          if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
          main.focus({ preventScroll: true });
        }
        window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      });
    }
    const scheduleLayout = () => scope.frame(layout);
    scope.listen(window, "scroll", schedule, { passive: true });
    scope.listen(window, "resize", scheduleLayout, { passive: true });
    scope.listen(window, "hashchange", schedule);
    scope.listen(article, "toggle", scheduleLayout, true);
    scope.resize(article, scheduleLayout);
    scope.resize(title, entry => offset(entry));
    scope.on("state:headerHeight", scheduleLayout);
    scope.on("state:dockHeight", schedule);
    scope.on("tabs:select", scheduleLayout);
    scheduleLayout();
    return () => {
      current.remove();
      progress.remove();
      inlineTopBtn?.remove();
      document.documentElement.style.removeProperty("--ep-reading-inset");
    };
  });
})();
