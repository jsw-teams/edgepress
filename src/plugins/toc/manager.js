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

  const nav = document.createElement("nav");
  nav.className = "ep-toc";
  nav.setAttribute("aria-label", config.title);
  const title = document.createElement("div");
  title.className = "ep-toc-title";
  title.textContent = config.title;
  const list = document.createElement("ul");
  const links = headings.map((heading) => {
    const item = document.createElement("li");
    item.className = `level-${heading.tagName.slice(1)}`;
    const link = document.createElement("a");
    link.href = `#${encodeURIComponent(heading.id)}`;
    link.textContent = heading.textContent.trim();
    link.addEventListener("click", (event) => {
      event.preventDefault();
      history.replaceState(null, "", `#${encodeURIComponent(heading.id)}`);
      heading.scrollIntoView({ block: "start", behavior: "auto" });
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
      setActive(heading.id);
    });
    item.append(link);
    list.append(item);
    return { heading, link, item };
  });
  nav.append(title, list);
  const sidebar = document.querySelector(".ep-article-layout > aside");
  if (sidebar) sidebar.append(nav);
  else {
    const layout = article.closest(".ep-article-layout");
    if (layout) {
      const column = document.createElement("aside");
      column.append(nav);
      layout.append(column);
    } else article.parentElement?.insertBefore(nav, article);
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
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      updateActive();
    }, { rootMargin: "-18% 0px -70% 0px", threshold: 0 });
    for (const heading of headings) observer.observe(heading);
  }
  window.addEventListener("scroll", scheduleActiveUpdate, { passive: true });
  window.addEventListener("resize", scheduleActiveUpdate, { passive: true });
  updateActive();
})();
