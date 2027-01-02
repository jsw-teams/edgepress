(()=>{
  const engine = window.EdgePress;
  const root = document.documentElement;
  engine.register("header", ".ep-header", (header, scope) => {
    const menu = header.querySelector(".ep-header-menu");
    const button = header.querySelector("[data-nav-toggle]");
    const pickers = [...header.querySelectorAll('details[name="ep-header-settings"]')];
    function closeTools(except) {
      for (const picker of pickers) if (picker !== except) picker.open = false;
    }
    function menuOpen(open, restore = false) {
      if (!button || !menu) return;
      if (open) closeTools();
      header.dataset.menuOpen = String(open);
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-label", open ? button.dataset.labelClose : button.dataset.labelOpen);
      if (restore) button.focus();
    }
    function dismiss() {
      closeTools();
      menuOpen(false);
    }
    if (menu && button) {
      header.dataset.navigation = "";
      button.hidden = false;
      scope.listen(button, "click", () => menuOpen(header.dataset.menuOpen !== "true"));
      scope.listen(menu, "click", e => {
        if (e.target.closest("a")) menuOpen(false);
      });
    }
    for (const picker of pickers) {
      scope.listen(picker, "toggle", () => {
        if (picker.open) { closeTools(picker); menuOpen(false); }
      });
    }
    function outside(e) {
      if (!header.contains(e.target)) {
        if (!e.target.closest("dialog")) dismiss();
        return;
      }
      closeTools(pickers.find(picker => picker.contains(e.target)));
      if (!menu?.contains(e.target) && !button?.contains(e.target)) menuOpen(false);
    }
    scope.listen(document, "ep:search-open", dismiss);
    scope.listen(document, "pointerdown", outside);
    scope.listen(document, "focusin", outside);
    scope.listen(document, "keydown", e => {
      if (e.defaultPrevented || e.key !== "Escape") return;
      const active = pickers.find(picker => picker.open);
      if (active) {
        active.open = false;
        active.querySelector("summary").focus();
      } else if (header.dataset.menuOpen === "true") menuOpen(false, true);
      else return;
      e.preventDefault();
    });
    let cachedSticky;
    function measure(entry) {
      if (cachedSticky === undefined || !(entry && entry.borderBoxSize)) {
        cachedSticky = ["sticky", "fixed"].includes(getComputedStyle(header).position);
      }
      const boxHeight = entry?.borderBoxSize?.[0]?.blockSize ?? entry?.contentRect?.height;
      const size = cachedSticky ? Math.round(boxHeight != null ? boxHeight : header.offsetHeight) : 0;
      const shouldClose = Boolean(button && header.dataset.menuOpen === "true" && !button.getClientRects().length);
      if (scope.getState("headerHeight") !== size) {
        root.style.setProperty("--ep-header-height", size + "px");
        scope.setState("headerHeight", size);
      }
      if (shouldClose) menuOpen(false);
    }
    const scheduleMeasure = () => { cachedSticky = undefined; scope.frame(() => measure()); };
    scope.resize(header, entry => measure(entry));
    scope.listen(window, "resize", scheduleMeasure, { passive: true });
    scope.frame(() => measure());
    return () => {
      delete header.dataset.navigation;
      if (button) button.hidden = true;
      root.style.removeProperty("--ep-header-height");
      scope.setState("headerHeight", 0);
    };
  });

  const labels = engine.messages({
    en: ["Font size", "Decrease font size", "Restore default size", "Increase font size"],
    "zh-CN": ["字号", "缩小字号", "恢复默认字号", "放大字号"],
    "zh-TW": ["字級", "縮小字級", "還原預設字級", "放大字級"],
    ja: ["文字サイズ", "文字を小さくする", "文字サイズを戻す", "文字を大きくする"]
  });
  engine.register("appearance", "[data-ep-theme-picker]", (picker, scope) => {
    const trigger = picker.querySelector("summary");
    const choices = [...picker.querySelectorAll("[data-ep-appearance]")];
    const group = picker.querySelector("[data-ep-font-controls]");
    const dec = picker.querySelector("[data-ep-font-dec]");
    const reset = picker.querySelector("[data-ep-font-reset]");
    const inc = picker.querySelector("[data-ep-font-inc]");
    const policy = engine.config("consent");
    const allowed = () => !policy || window.EdgePressConsent?.canRememberAppearance();
    function remember(key, value) {
      try {
        const store = allowed() ? localStorage : sessionStorage;
        if (value == null) {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        } else {
          store.setItem(key, String(value));
        }
      } catch {}
    }
    const query = matchMedia("(prefers-color-scheme: dark)");
    let fallbackTimer;
    function applyMode(value, persist = true) {
      if (value === "light" || value === "dark") root.dataset.themeMode = value;
      else delete root.dataset.themeMode;
      const current = root.dataset.themeMode || "system";
      for (const option of choices) {
        const active = option.dataset.epAppearance === current;
        option.setAttribute("aria-checked", String(active));
        option.tabIndex = active ? 0 : -1;
        if (active) trigger.setAttribute("aria-label", [trigger.dataset.label, option.textContent].join(" "));
      }
      if (persist) remember("ep-theme-mode", root.dataset.themeMode);
      scope.setState("theme", root.dataset.themeMode || (query.matches ? "dark" : "light"));
    }
    function mode(value, persist = true, animate = false, origin = null) {
      const nextMode = value === "light" || value === "dark" ? value : "";
      const prevMode = root.dataset.themeMode || "";
      if (!animate || nextMode === prevMode || scope.reducedMotion() || document.visibilityState !== "visible") {
        applyMode(value, persist);
        return;
      }
      const rect = (origin || trigger)?.getBoundingClientRect?.();
      const x = rect ? Math.round(rect.left + rect.width / 2) : Math.round(innerWidth * 0.85);
      const y = rect ? Math.round(rect.top + rect.height / 2) : 32;
      const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
      root.style.setProperty("--ep-vt-x", x + "px");
      root.style.setProperty("--ep-vt-y", y + "px");
      root.style.setProperty("--ep-vt-r", radius + "px");
      if (typeof document.startViewTransition === "function") {
        root.dataset.themeTransition = "true";
        try {
          const vt = document.startViewTransition(() => applyMode(value, persist));
          vt.finished.catch(() => {}).finally(() => { delete root.dataset.themeTransition; });
          vt.ready.catch(() => {});
          return;
        } catch {
          delete root.dataset.themeTransition;
        }
      }
      clearTimeout(fallbackTimer);
      root.classList.add("ep-theme-transitioning");
      applyMode(value, persist);
      fallbackTimer = setTimeout(() => root.classList.remove("ep-theme-transitioning"), 360);
    }
    function scale(input, persist = true) {
      const value = Math.max(85, Math.min(150, Math.round(Number(input) || 100)));
      const nextFontSize = value === 100 ? "" : value + "%";
      if (root.style.fontSize !== nextFontSize) root.style.fontSize = nextFontSize;
      if (root.dataset.fontScale !== String(value)) root.dataset.fontScale = String(value);
      if (reset) {
        reset.textContent = value + "%";
        reset.setAttribute("aria-label", value + "% " + labels[2]);
      }
      if (dec) dec.disabled = value <= 85;
      if (inc) inc.disabled = value >= 150;
      if (persist) {
        remember("ep-font-scale", value === 100 ? null : value);
        scope.announce(labels[0] + " " + value + "%");
      }
      scope.setState("fontScale", value);
    }
    group?.setAttribute("aria-label", labels[0]);
    dec?.setAttribute("aria-label", "A- " + labels[1]);
    inc?.setAttribute("aria-label", "A+ " + labels[3]);
    scope.listen(dec, "click", () => scale(Number(root.dataset.fontScale) - 10));
    scope.listen(reset, "click", () => scale(100));
    scope.listen(inc, "click", () => scale(Number(root.dataset.fontScale) + 10));
    scope.listen(picker, "click", e => {
      const option = e.target.closest("[data-ep-appearance]");
      if (option) mode(option.dataset.epAppearance, true, true, option);
    });
    scope.listen(picker, "keydown", e => {
      const index = choices.indexOf(e.target);
      if (index < 0) return;
      const end = choices.length;
      const forward = getComputedStyle(picker).direction === "rtl" ? -1 : 1;
      const delta = { ArrowRight: forward, ArrowDown: 1, ArrowLeft: -forward, ArrowUp: -1, End: end - 1 - index, Home: -index };
      if (!Object.hasOwn(delta, e.key)) return;
      e.preventDefault();
      const next = choices[(index + delta[e.key] + end) % end];
      mode(next.dataset.epAppearance, true, true, next);
      next.focus();
    });
    scope.listen(query, "change", () => mode(root.dataset.themeMode, false));
    scope.listen(window, "storage", e => {
      if (!allowed()) return;
      if (e.key === "ep-theme-mode" || e.key == null) mode(e.newValue, false);
      if (e.key === "ep-font-scale" || e.key == null) scale(e.newValue, false);
    });
    scope.on("settings:reset", () => { mode(null, false); scale(100, false); });
    scope.on("settings:remember", () => {
      if (!allowed()) return;
      remember("ep-theme-mode", root.dataset.themeMode);
      remember("ep-font-scale", root.dataset.fontScale === "100" ? null : root.dataset.fontScale);
    });
    mode(root.dataset.themeMode, false);
    scale(root.dataset.fontScale, false);
    if (picker.hidden) picker.hidden = false;
    return () => { picker.hidden = true; };
  });
})();
