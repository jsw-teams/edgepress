(() => {
  const header = document.querySelector(".ep-header");
  const menu = document.getElementById("ep-header-menu");
  const menuButton = document.querySelector("[data-nav-toggle]");
  const compact = window.matchMedia?.("(max-width: 900px)");
  const toolbar = header?.querySelector("[data-ep-header-tools]");
  const locales = toolbar?.querySelector("[data-ep-language-picker]");
  const appearance = toolbar?.querySelector("[data-ep-theme-picker]");
  const closeTools = () => {
    if (locales) locales.open = false;
    if (appearance) appearance.open = false;
  };
  document.addEventListener("ep:search-open", closeTools);
  if (locales) {
    locales.addEventListener("keydown", (event) => {
      if (!locales.open || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      locales.open = false;
      locales.querySelector("summary")?.focus();
    });
    document.addEventListener("pointerdown", (event) => {
      if (locales.open && !locales.contains(event.target)) locales.open = false;
    });
  }

  if (header && menu && menuButton && compact) {
    const setMenuOpen = (open, returnFocus = false) => {
      const expanded = compact.matches && open;
      if (expanded) closeTools();
      header.dataset.menuOpen = String(expanded);
      menuButton.setAttribute("aria-expanded", String(expanded));
      menuButton.setAttribute("aria-label", expanded
        ? (menuButton.dataset.labelClose || "Close navigation")
        : (menuButton.dataset.labelOpen || "Open navigation"));
      if (!expanded && returnFocus) menuButton.focus();
    };

    document.documentElement.classList.add("ep-has-js");
    menuButton.hidden = false;
    setMenuOpen(false);
    menuButton.addEventListener("click", () => {
      setMenuOpen(menuButton.getAttribute("aria-expanded") !== "true");
    });
    toolbar?.addEventListener("focusin", () => {
      if (header.dataset.menuOpen === "true") setMenuOpen(false);
    });
    document.addEventListener("ep:search-open", () => setMenuOpen(false));
    menu.addEventListener("click", (event) => {
      if (compact.matches && event.target.closest("a")) setMenuOpen(false);
    });
    document.addEventListener("pointerdown", (event) => {
      if (compact.matches && header.dataset.menuOpen === "true" && !header.contains(event.target)) setMenuOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (!event.defaultPrevented && event.key === "Escape" && compact.matches && header.dataset.menuOpen === "true") setMenuOpen(false, true);
    });
    const syncBreakpoint = () => setMenuOpen(false);
    if (compact.addEventListener) compact.addEventListener("change", syncBreakpoint);
    else compact.addListener(syncBreakpoint);
  }

  const language = (document.documentElement.lang || "en").toLowerCase().split("-")[0];
  const strings = language === "zh"
    ? { copy: "复制代码", copied: "代码已复制", copyFailed: "复制失败" }
    : language === "ja"
      ? { copy: "コードをコピー", copied: "コードをコピーしました", copyFailed: "コピーできませんでした" }
      : { copy: "Copy code", copied: "Code copied", copyFailed: "Copy failed" };

  document.querySelectorAll("[data-copy-code]").forEach((button) => {
    button.setAttribute("aria-label", strings.copy);
    button.addEventListener("click", async () => {
      const code = button.closest(".ep-code-block")?.querySelector("pre code")?.textContent || "";
      try {
        await navigator.clipboard.writeText(code);
        button.setAttribute("aria-label", strings.copied);
        button.dataset.copyState = "copied";
      } catch {
        button.setAttribute("aria-label", strings.copyFailed);
        button.dataset.copyState = "error";
      }
      clearTimeout(button._epCopyTimer);
      button._epCopyTimer = setTimeout(() => {
        button.setAttribute("aria-label", strings.copy);
        button.dataset.copyState = "";
      }, 1800);
    });
  });
})();
