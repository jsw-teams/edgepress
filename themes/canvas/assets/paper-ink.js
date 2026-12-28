const root = document.documentElement;
const lang = root.lang.toLowerCase();
const strings = /^zh-(tw|hk|mo|hant)/.test(lang)
  ? ["回到頂部", "閱讀進度", "列印簡歷"]
  : lang.startsWith("zh")
    ? ["回到顶部", "阅读进度", "打印简历"]
    : ["Back to top", "Reading progress", "Print résumé"];

const main = document.querySelector("main");

const action = (label, className) => Object.assign(document.createElement("button"), {
  type: "button", textContent: label, className
});

if (main) {
  for (const index of main.querySelectorAll("#topics, #project-directory, #reading-paths")) {
    [...index.querySelectorAll(".ep-block--entry")].forEach((entry, i) => {
      const label = entry.querySelector(".ep-block__slot--eyebrow, .ep-entry-eyebrow") || entry.querySelector("h3");
      if (label) {
        const number = document.createElement("span");
        number.className = "paper-number";
        number.setAttribute("aria-hidden", "true");
        number.textContent = String(i + 1).padStart(2, "0");
        label.prepend(number);
      }
      const link = entry.querySelector("h3 a, .ep-block__slot--actions a");
      if (!link) return;
      const arrow = document.createElement("span");
      arrow.className = "paper-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";
      link.append(arrow);
    });
  }

  const intro = main.querySelector("#resume-intro");
  if (intro) {
    const print = action(strings[2], "ep-print-button");
    print.addEventListener("click", () => window.print());
    intro.append(print);
  }

  let progress;
  const article = main.querySelector(".ep-reading-column:has(.ep-post-meta), article:has(time[datetime])");
  if (article) {
    progress = document.createElement("progress");
    Object.assign(progress, { max: 100, value: 0, className: "paper-reading-progress" });
    progress.setAttribute("aria-label", strings[1]);
    main.prepend(progress);
  }

  const toc = [...main.querySelectorAll(':is(.ep-toc, .portal-toc) a[href^="#"]')].flatMap((link) => {
    try {
      const section = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      return section ? [[link, section]] : [];
    } catch { return []; }
  });

  const top = action("↑", "paper-action paper-top");
  top.hidden = true;
  top.setAttribute("aria-label", strings[0]);
  top.addEventListener("click", () => {
    if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  main.append(top);

  function sync() {
    top.hidden = scrollY < 620;
    if (article) {
      const box = article.getBoundingClientRect();
      progress.value = 100 * Math.max(0, Math.min(1, -box.top / Math.max(1, box.height - innerHeight)));
    }
    let active;
    for (const [link, section] of toc) if (section.getBoundingClientRect().top <= 130) active = link;
    for (const [link] of toc) {
      if (link === active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  let frame = 0;
  const requestSync = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
  };
  addEventListener("scroll", requestSync, { passive: true });
  addEventListener("resize", requestSync, { passive: true });
  if (article && "ResizeObserver" in window) new ResizeObserver(requestSync).observe(article);
  sync();

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("paper-reveal");
        observer.unobserve(entry.target);
      }
    });
    for (const section of main.querySelectorAll(".ep-home-content .ep-block--section, .ep-home-content .ep-block--collection")) {
      if (section.getBoundingClientRect().top >= innerHeight) observer.observe(section);
    }
  }
}
