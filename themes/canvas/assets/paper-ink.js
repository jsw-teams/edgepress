(() => {
  const root = document.documentElement;
  const lang = root.lang.toLowerCase();
  const strings = /^zh-(tw|hk|mo|hant)/.test(lang)
    ? ["回到頂部", "閱讀進度"]
    : lang.startsWith("zh")
      ? ["回到顶部", "阅读进度"]
      : ["Back to top", "Reading progress"];

  const main = document.querySelector("main");
  if (!main) return;

  const article = main.querySelector(".ep-reading-column:has(.ep-post-meta), article:has(time[datetime])");
  const articleTitle = article?.querySelector("h1");
  if (articleTitle) articleTitle.style.viewTransitionName = "paper-article-title";

  main.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("a[href]");
    if (!link || !main.contains(link)) return;
    let destination;
    try { destination = new URL(link.href, location.href); } catch { return; }
    if (destination.origin !== location.origin || (destination.pathname === location.pathname && destination.search === location.search)) return;
    if (articleTitle) articleTitle.style.viewTransitionName = "none";
    link.style.viewTransitionName = "paper-article-title";
  });

  let progress = null;
  if (article) {
    progress = document.createElement("progress");
    Object.assign(progress, { max: 100, value: 0, className: "paper-reading-progress" });
    progress.setAttribute("aria-label", strings[1]);
    main.prepend(progress);
  }

  const top = document.createElement("button");
  top.type = "button";
  top.textContent = "↑";
  top.className = "paper-action paper-top";
  top.hidden = true;
  top.setAttribute("aria-label", strings[0]);
  top.addEventListener("click", () => {
    if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  main.append(top);

  const sync = () => {
    top.hidden = scrollY < 620;
    if (article && progress) {
      const box = article.getBoundingClientRect();
      progress.value = 100 * Math.max(0, Math.min(1, -box.top / Math.max(1, box.height - innerHeight)));
    }
  };
  let frame = 0;
  const requestSync = () => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.epDataSaver === "low") {
      sync();
      return;
    }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
  };
  addEventListener("scroll", requestSync, { passive: true });
  addEventListener("resize", requestSync, { passive: true });
  if (article && "ResizeObserver" in window) new ResizeObserver(requestSync).observe(article);
  sync();
})();
