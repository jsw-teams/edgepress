(() => {
  const toc = document.querySelector("[data-ep-toc]");
  const content = document.querySelector("main");
  if (!toc || !content) return;
  const links = [...toc.querySelectorAll('a[href^="#"]')].map((link) => {
    let id = "";
    try { id = decodeURIComponent(link.hash.slice(1)); } catch {}
    const heading = id && document.getElementById(id);
    return heading && content.contains(heading) ? { heading, link } : null;
  }).filter(Boolean);
  if (!links.length) return;

  document.body.append(toc);
  const summary = toc.querySelector("summary");
  const nav = toc.querySelector("nav");
  const header = document.querySelector(".ep-header");
  const position = () => {
    const top = (header?.offsetHeight || 0) + 20;
    toc.style.setProperty("--toc-top", top + "px");
  };
  position();
  if (header) new ResizeObserver(position).observe(header);
  document.addEventListener("pointerdown", event => {
    if (toc.open && !toc.contains(event.target)) toc.open = false;
  }, { passive: true });
  document.addEventListener("focusin", event => {
    if (toc.open && !toc.contains(event.target)) toc.open = false;
  });
  let active = null;
  function select(item) {
    if (item === active) return;
    active?.link.removeAttribute("aria-current");
    active?.link.classList.remove("is-active");
    item?.link.setAttribute("aria-current", "location");
    item?.link.classList.add("is-active");
    active = item;
    if (toc.open) reveal();
  }
  function reveal() {
    if (!active) return;
    const rect = active.link.getBoundingClientRect();
    const panel = nav.getBoundingClientRect();
    if (rect.top < panel.top || rect.bottom > panel.bottom)
      nav.scrollTop += rect.top - panel.top - (panel.height - rect.height) / 2;
  }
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
    if (requested || !toc.open) return;
    requested = true;
    requestAnimationFrame(update);
  }

  for (const entry of links) {
    if (!entry.heading.hasAttribute("tabindex")) entry.heading.tabIndex = -1;
    entry.link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      select(entry);
      toc.open = false;
      entry.heading.focus({ preventScroll: true });
    });
  }
  toc.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !toc.open) return;
    event.preventDefault();
    toc.open = false;
    summary.focus();
  });

  toc.addEventListener("toggle", () => {
    if (toc.open) {
      update();
      reveal();
      window.addEventListener("scroll", schedule, { passive: true });
    } else window.removeEventListener("scroll", schedule);
  });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("hashchange", schedule);
  window.addEventListener("load", schedule, { once: true });
  update();
})();
