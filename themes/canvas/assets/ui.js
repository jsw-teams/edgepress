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

  const language = document.documentElement.lang.toLowerCase();
  const feedback = {
    en: ["Copied", "Copy failed"],
    cn: ["已复制", "复制失败"],
    tw: ["已複製", "複製失敗"],
    ja: ["コピーしました", "コピーできませんでした"]
  };
  const [copied, failed] = feedback[language.startsWith("zh") ?
    (/(?:^|-)(?:tw|hk|mo|hant)(?:-|$)/.test(language) ? "tw" : "cn") :
    (language.startsWith("ja") ? "ja" : "en")];
  document.querySelectorAll("[data-copy-code]").forEach((button) => {
    const label = button.querySelector(".ep-code-copy-label");
    const icon = button.querySelector(".ep-icon");
    const block = button.closest(".ep-code-block");
    const code = block?.querySelector("pre code");
    if (!label || !icon || !code) return;
    button.hidden = false;
    const initial = label.textContent;
    const announcement = document.createElement("span");
    announcement.setAttribute("role", "status");
    announcement.className = "ep-copy-announcement";
    block.append(announcement);
    let timer;
    let pending = false;
    const setFeedback = (state, message, symbol) => {
      button.dataset.copyState = state;
      icon.className = `ep-icon ti ti-${symbol}`;
      label.textContent = message;
    };
    button.addEventListener("click", async () => {
      if (pending) return;
      pending = true;
      clearTimeout(timer);
      announcement.textContent = "";
      try {
        await navigator.clipboard.writeText(code.textContent);
        setFeedback("copied", copied, "check");
        announcement.textContent = copied;
      } catch {
        setFeedback("failed", failed, "alert-circle");
        announcement.textContent = failed;
      } finally {
        pending = false;
        timer = setTimeout(() => setFeedback("", initial, "copy"), 2400);
      }
    });
  });
})();
