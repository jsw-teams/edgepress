(() => {
  const meta = document.querySelector('meta[name="ep-toc-config"]');
  const article = document.querySelector("article.ep-prose");
  if (!meta || !article) return;

  let config;
  try {
    const bytes = Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0));
    config = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return; }

  const headings = [...article.querySelectorAll("h2[id], h3[id]")];
  if (!headings.length) return;

  const toc = document.createElement("details");
  toc.className = "ep-toc";
  const summary = document.createElement("summary");
  summary.className = "ep-toc-title";
  summary.textContent = config.title;
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", config.title);
  const list = document.createElement("ul");
  const mobile = window.matchMedia("(max-width: 780px)");
  toc.open = !mobile.matches;

  const links = headings.map((heading) => {
    const item = document.createElement("li");
    item.className = `level-${heading.tagName.slice(1)}`;
    const link = document.createElement("a");
    link.href = `#${encodeURIComponent(heading.id)}`;
    link.textContent = heading.textContent.trim();
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    link.addEventListener("click", () => {
      heading.focus({ preventScroll: true });
      if (mobile.matches) toc.open = false;
      setActive(heading.id);
    });
    item.append(link);
    list.append(item);
    return { heading, link };
  });

  nav.append(list);
  toc.append(summary, nav);
  const sidebar = document.querySelector(".ep-article-layout > aside");
  if (sidebar) sidebar.append(toc);
  else {
    const layout = article.closest(".ep-article-layout");
    if (layout) {
      const column = document.createElement("aside");
      column.append(toc);
      layout.append(column);
    } else article.parentElement?.insertBefore(toc, article);
  }

  function setActive(id) {
    for (const { heading, link } of links) {
      const active = heading.id === id;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }

  function updateActive() {
    const line = window.innerHeight * .24;
    const passed = headings.filter((heading) => heading.getBoundingClientRect().top <= line);
    if (passed.length) {
      setActive(passed.at(-1).id);
      return;
    }
    const nearest = headings.reduce((best, heading) => Math.abs(heading.getBoundingClientRect().top - line) < Math.abs(best.getBoundingClientRect().top - line) ? heading : best, headings[0]);
    setActive(nearest.id);
  }

  let updateScheduled = false;
  function scheduleActiveUpdate() {
    if (updateScheduled) return;
    updateScheduled = true;
    requestAnimationFrame(() => {
      updateScheduled = false;
      updateActive();
    });
  }

  const syncBreakpoint = () => { toc.open = !mobile.matches; };
  if (mobile.addEventListener) mobile.addEventListener("change", syncBreakpoint);
  else mobile.addListener(syncBreakpoint);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(updateActive, { rootMargin: "-18% 0px -70% 0px", threshold: 0 });
    for (const heading of headings) observer.observe(heading);
  }
  window.addEventListener("scroll", scheduleActiveUpdate, { passive: true });
  window.addEventListener("resize", scheduleActiveUpdate, { passive: true });
  updateActive();
})();
