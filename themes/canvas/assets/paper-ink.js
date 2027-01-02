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
    const headerTools = header?.querySelector("[data-ep-header-tools]");
    let dial, returnStrip, returnPct;
    if (!hasToc) {
      // 1. Header-integrated kinetic scroll-horizon dial (0px content obstruction on mobile & desktop!)
      if (headerTools) {
        dial = scope.element("button", "ep-scroll-dial");
        dial.type = "button";
        dial.dataset.epBackToTop = "";
        dial.dataset.ready = "false";
        dial.setAttribute("aria-label", topLabel);
        dial.title = topLabel;
        const ring = scope.element("span", "ep-scroll-dial-ring");
        ring.setAttribute("aria-hidden", "true");
        const arrow = scope.element("span", "ep-scroll-dial-arrow", "↑");
        arrow.setAttribute("aria-hidden", "true");
        ring.append(arrow);
        dial.append(ring);
        scope.listen(dial, "click", () => {
          if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
          main.focus({ preventScroll: true });
          window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
        });
        headerTools.append(dial);
      }
      // 2. In-flow architectural return-to-top strip right above footer (never covers text or footer!)
      returnStrip = scope.element("div", "ep-return-strip");
      const inner = scope.element("div", "ep-container ep-return-strip-inner");
      returnPct = scope.element("span", "ep-return-strip-meter", "0%");
      returnPct.setAttribute("aria-hidden", "true");
      const stripBtn = scope.element("button", "ep-toc-top ep-return-strip-btn");
      stripBtn.type = "button";
      stripBtn.dataset.ready = "true";
      stripBtn.setAttribute("aria-label", topLabel);
      const compass = scope.element("span", "ep-toc-top-arrow", "↑");
      compass.setAttribute("aria-hidden", "true");
      const lbl = scope.element("span", "ep-toc-top-label", topLabel);
      stripBtn.append(compass, lbl);
      scope.listen(stripBtn, "click", () => {
        if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
        main.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: scope.reducedMotion() ? "instant" : "smooth" });
      });
      inner.append(returnPct, stripBtn);
      returnStrip.append(inner);
      returnStrip.hidden = true;
      main.append(returnStrip);
    }
    const sync = () => {
      // Read all layout geometry BEFORE mutating DOM/styles to avoid forced reflow
      const y = scrollY;
      const vh = innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      const maxScroll = Math.max(1, docHeight - vh);
      const scrollable = docHeight > vh + 260;
      const pct = Math.max(0, Math.min(100, Math.round((y / maxScroll) * 100)));
      let progressValue = null;
      if (progress) {
        const box = article.getBoundingClientRect();
        const start = scope.getState("headerHeight", 0);
        const viewport = vh - start - scope.getState("dockHeight", 0);
        progressValue = 100 * Math.max(0, Math.min(1, (start - box.top) / Math.max(1, box.height - viewport)));
      }
      if (header) header.style.setProperty("--ep-scroll-pct", scrollable && y > 24 ? pct + "%" : "0%");
      if (dial) {
        const ready = y > 280;
        if (dial.dataset.ready !== String(ready)) dial.dataset.ready = String(ready);
        dial.style.setProperty("--ep-scroll-pct", pct + "%");
      }
      if (returnStrip) {
        const hideStrip = !scrollable;
        if (returnStrip.hidden !== hideStrip) returnStrip.hidden = hideStrip;
        if (returnPct) returnPct.textContent = pct + "%";
        returnStrip.style.setProperty("--ep-scroll-pct", pct + "%");
      }
      if (progress && progressValue != null) progress.value = progressValue;
    };
    const request = () => scope.frame(sync);
    scope.listen(window, "scroll", request, { passive: true });
    scope.listen(window, "resize", request, { passive: true });
    if (progress) scope.resize(article, request);
    request();
    return () => {
      dial?.remove();
      returnStrip?.remove();
      header?.style.removeProperty("--ep-scroll-pct");
      progress?.remove();
      if (activeLink) activeLink.style.viewTransitionName = "";
    };
  });
})();
