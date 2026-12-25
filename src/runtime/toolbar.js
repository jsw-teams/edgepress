const brand = document.querySelector(".ep-brand");
const name = brand?.querySelector(".ep-brand-name");
if (name) {
  if (name.textContent.includes("——")) {
    const [title, subtitle] = name.textContent.split("——");
    name.textContent = title;
    const description = document.createElement("small");
    description.className = "ep-brand-description";
    description.textContent = "——" + subtitle;
    name.append(description);
  }
  brand.setAttribute("aria-label", name.textContent.trim());
  const fit = () => {
    const compact = innerWidth <= settings.compactWidth;
    brand.classList.toggle("ep-icon-only", compact);
    if (!compact && name.scrollWidth > name.clientWidth + 1) brand.classList.add("ep-icon-only");
  };
  document.fonts.ready.then(fit);
  window.addEventListener("resize", fit);
  fit();
}
for (const list of document.querySelectorAll(".ep-header .ep-language-switch")) {
  const menu = document.createElement("details");
  menu.className = "ep-languages";
  const trigger = document.createElement("summary");
  trigger.setAttribute("aria-label",list.getAttribute("aria-label") || "Language");
  trigger.textContent = list.querySelector("[aria-current]")?.textContent || document.documentElement.lang;
  list.before(menu);
  menu.append(trigger,list);
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape") { menu.open = false; trigger.focus(); }
  });
  document.addEventListener("pointerdown", event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("focusout", event => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
  });
}
