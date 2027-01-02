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
    const header = document.querySelector(".ep-header");
    let rail, railSection, railPct, railBtn, headings = [];
    if (!hasToc) {
      // Unified moving TOC-style reading rail docked flush beneath the sticky header (0 CLS, 0 content obstruction, moves with page)
      headings = [...main.querySelectorAll("h1, h2, .xs-case h2, .ep-exhibit h2")]
        .filter(h => (h.textContent || "").trim().length > 0);
      rail = scope.element("div", "ep-toc ep-scroll-rail");
      rail.dataset.epScrollRail = "";
      rail.dataset.ready = "false";
      rail.setAttribute("role", "region");
      rail.setAttribute("aria-label", progressLabel);
      const inner = scope.element("div", "ep-container ep-scroll-rail-inner");
      railSection = scope.element("span", "ep-toc-section ep-scroll-rail-section", document.title);
      railSection.setAttribute("aria-hidden", "true");
      railPct = scope.element("span", "ep-toc-progress ep-scroll-rail-pct", "0%");
      railPct.setAttribute("aria-hidden", "true");
      railBtn = scope.element("button", "ep-toc-top ep-scroll-rail-top");
      railBtn.type = "button";
      railBtn.dataset.epBackToTop = "";
      railBtn.dataset.ready = "true";
      railBtn.setAttribute("aria-label", topLabel);
      railBtn.title = topLabel;
      const compass = scope.element("span", "ep-toc-top-arrow", "↑");
      compass.setAttribute("aria-hidden", "true");
      const lbl = scope.element("span", "ep-toc-top-label", topLabel);
      railBtn.append(compass, lbl);
      scope.listen(railBtn, "click", () => {
        if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
        main.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      });
      inner.append(railSection, railPct, railBtn);
      rail.append(inner);
      document.body.append(rail);
    }
    const sync = () => {
      // Read ALL layout geometry BEFORE mutating DOM/styles to avoid forced reflow
      const y = scrollY;
      const vh = innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      const maxScroll = Math.max(1, docHeight - vh);
      const scrollable = docHeight > vh + 220;
      const pct = Math.max(0, Math.min(100, Math.round((y / maxScroll) * 100)));
      const headerH = scope.getState("headerHeight", 0) || (header ? Math.round(header.getBoundingClientRect().height) : 0);
      let activeTitle = "";
      if (rail && headings.length) {
        const line = headerH + 64;
        for (let i = 0; i < headings.length; i++) {
          if (headings[i].getBoundingClientRect().top <= line) activeTitle = (headings[i].textContent || "").trim();
          else break;
        }
        if (!activeTitle) activeTitle = (headings[0].textContent || "").trim();
      }
      let progressValue = null;
      if (progress) {
        const box = article.getBoundingClientRect();
        const viewport = vh - headerH - scope.getState("dockHeight", 0);
        progressValue = 100 * Math.max(0, Math.min(1, (headerH - box.top) / Math.max(1, box.height - viewport)));
      }
      if (header) header.style.setProperty("--ep-scroll-pct", scrollable && y > 24 ? pct + "%" : "0%");
      if (rail) {
        const ready = scrollable && y > 160;
        if (rail.dataset.ready !== String(ready)) rail.dataset.ready = String(ready);
        rail.style.setProperty("--toc-top", headerH + "px");
        rail.style.setProperty("--toc-progress", pct + "%");
        if (railPct && railPct.textContent !== pct + "%") railPct.textContent = pct + "%";
        if (railSection && activeTitle && railSection.textContent !== activeTitle) railSection.textContent = activeTitle;
      }
      if (progress && progressValue != null) progress.value = progressValue;
    };
    const request = () => scope.frame(sync);
    scope.listen(window, "scroll", request, { passive: true });
    scope.listen(window, "resize", request, { passive: true });
    scope.on("state:headerHeight", request);
    if (progress) scope.resize(article, request);
    request();
    return () => {
      rail?.remove();
      header?.style.removeProperty("--ep-scroll-pct");
      progress?.remove();
      if (activeLink) activeLink.style.viewTransitionName = "";
    };
  });
})();
