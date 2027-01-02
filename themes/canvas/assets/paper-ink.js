(()=>{
  window.EdgePress.register("reading", "main.ep-main", (main, scope) => {
    const [topLabel, progressLabel] = scope.messages({
      en: ["Back to top", "Reading progress"],
      "zh-CN": ["返回顶部", "阅读进度"],
      "zh-TW": ["返回頂部", "閱讀進度"],
      ja: ["先頭に戻る", "読書の進捗"]
    });
    const article = main.querySelector("article:has(.ep-post-meta)");
    const title = article?.querySelector("h1");
    let activeLink;
    scope.listen(main, "click", event => {
      if (scope.reducedMotion() || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest("a[href]");
      if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin || link.pathname === location.pathname) return;
      if (title) title.style.viewTransitionName = "none";
      if (activeLink) activeLink.style.viewTransitionName = "";
      activeLink = link;
      link.style.viewTransitionName = "ep-page-title";
    });
    scope.listen(window, "pageshow", () => {
      if (title) title.style.viewTransitionName = "";
      if (activeLink) activeLink.style.viewTransitionName = "";
    });
    const hasToc = Boolean(main.querySelector(".ep-toc"));
    let progress;
    if (article && !hasToc) {
      progress = scope.element("progress", "paper-reading-progress");
      progress.max = 100;
      progress.value = 0;
      progress.setAttribute("aria-label", progressLabel);
      main.prepend(progress);
    }
    let top, topDock;
    if (!hasToc) {
      topDock = scope.element("div", "ep-toc-top-dock");
      top = scope.element("button", "ep-toc-top ep-toc-top--floating");
      top.type = "button";
      top.dataset.epBackToTop = "";
      top.dataset.ready = "true";
      top.setAttribute("aria-label", topLabel);
      top.title = topLabel;
      const arrow = scope.element("span", "ep-toc-top-arrow", "↑");
      arrow.setAttribute("aria-hidden", "true");
      const label = scope.element("span", "ep-toc-top-label", topLabel);
      top.append(arrow, label);
      topDock.hidden = true;
      topDock.append(top);
      scope.listen(top, "click", () => {
        if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
        main.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      });
      main.append(topDock);
    }
    const sync = () => {
      // Read all layout geometry BEFORE mutating DOM/styles to avoid forced reflow
      const y = scrollY;
      const vh = innerHeight;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
      const pct = Math.max(0, Math.min(100, Math.round((y / maxScroll) * 100)));
      let progressValue = null;
      if (progress) {
        const box = article.getBoundingClientRect();
        const start = scope.getState("headerHeight", 0);
        const viewport = vh - start - scope.getState("dockHeight", 0);
        progressValue = 100 * Math.max(0, Math.min(1, (start - box.top) / Math.max(1, box.height - viewport)));
      }
      if (top && topDock) {
        const hideTop = y < 320;
        if (topDock.hidden !== hideTop) topDock.hidden = hideTop;
        top.style.setProperty("--ep-scroll-pct", pct + "%");
      }
      if (progress && progressValue != null) progress.value = progressValue;
    };
    const request = () => scope.frame(sync);
    scope.listen(window, "scroll", request, { passive: true });
    scope.listen(window, "resize", request, { passive: true });
    if (progress) scope.resize(article, request);
    request();
    return () => {
      topDock?.remove();
      progress?.remove();
      if (activeLink) activeLink.style.viewTransitionName = "";
    };
  });
})();
