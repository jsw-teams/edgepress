(() => {
  const toc = document.querySelector("[data-ep-toc]");
  const article = document.querySelector("article.ep-prose");
  if (!toc || !article) return;
  const links = [...toc.querySelectorAll('a[href^="#"]')].map((link) => {
    let id = "";
    try { id = decodeURIComponent(link.hash.slice(1)); } catch {}
    const heading = id && document.getElementById(id);
    return heading && article.contains(heading) ? { heading, link } : null;
  }).filter(Boolean);
  if (!links.length) return;

  const mobile = window.matchMedia("(max-width: 780px)");
  const syncBreakpoint = () => { toc.open = !mobile.matches; };
  if (mobile.addEventListener) mobile.addEventListener("change", syncBreakpoint);
  else mobile.addListener(syncBreakpoint);
  syncBreakpoint();
  let active = null;
  function select(item) {
    if (item === active) return;
    active?.link.removeAttribute("aria-current");
    active?.link.classList.remove("is-active");
    item?.link.setAttribute("aria-current", "location");
    item?.link.classList.add("is-active");
    active = item;
  }
  const header = document.querySelector(".ep-header");
  let requested = false;
  function update() {
    requested = false;
    const line = Math.max(header?.getBoundingClientRect().bottom || 0, 0) + 40;
    let first = 0, end = links.length;
    while (first < end) {
      const pivot = (first + end) >>> 1;
      if (links[pivot].heading.getBoundingClientRect().top <= line) first = pivot + 1;
      else end = pivot;
    }
    const documentEnd = window.scrollY > 0 && Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
    select(documentEnd ? links.at(-1) : links[Math.max(0, first - 1)]);
  }
  function schedule() {
    if (requested) return;
    requested = true;
    requestAnimationFrame(update);
  }

  for (const entry of links) {
    if (!entry.heading.hasAttribute("tabindex")) entry.heading.tabIndex = -1;
    entry.link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      select(entry);
      if (mobile.matches) toc.open = false;
      entry.heading.focus({ preventScroll: true });
    });
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("hashchange", schedule);
  window.addEventListener("load", schedule, { once: true });
  update();
})();
