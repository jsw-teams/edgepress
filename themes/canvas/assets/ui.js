(() => {
  const __epBoot = () => {
(() => {
  const header = document.querySelector(".ep-header");
  const menu = document.getElementById("ep-header-menu");
  const menuButton = document.querySelector("[data-nav-toggle]");
  const compact = window.matchMedia?.("(max-width: 900px)");
  const toolbar = header?.querySelector("[data-ep-header-tools]");
  const locales = toolbar?.querySelector("[data-ep-language-picker]");
  const appearance = toolbar?.querySelector("[data-ep-theme-picker]");

  // Global Screen-Reader ARIA Live Region Announcer
  const announce = (message) => {
    if (!message) return;
    let live = document.getElementById("ep-sr-announcer");
    if (!live) {
      live = document.createElement("div");
      live.id = "ep-sr-announcer";
      live.className = "ep-sr-only";
      live.setAttribute("role", "status");
      live.setAttribute("aria-live", "polite");
      live.setAttribute("aria-atomic", "true");
      document.body.appendChild(live);
    }
    live.textContent = "";
    requestAnimationFrame(() => { live.textContent = String(message); });
  };
  window.EdgePressAnnounce = announce;

  // Accessible Font Size Zoom Controls (85% - 150%, persisted + screen-reader announced)
  const language = (document.documentElement.lang || "en").toLowerCase();
  const localeKey = language.startsWith("zh")
    ? (/(?:^|-)(?:tw|hk|mo|hant)(?:-|$)/.test(language) ? "tw" : "cn")
    : (language.startsWith("ja") ? "ja" : "en");

  const fontI18n = {
    en: { group: "Font size", dec: "Decrease font size", reset: "Reset font size to 100%", inc: "Increase font size", announced: (v) => `Font size set to ${v}%` },
    cn: { group: "字体大小调整", dec: "缩小字体", reset: "重置字体大小为 100%", inc: "放大字体", announced: (v) => `字体大小已调整为 ${v}%` },
    tw: { group: "字體大小調整", dec: "縮小字體", reset: "重設字體大小為 100%", inc: "放大字體", announced: (v) => `字體大小已調整為 ${v}%` },
    ja: { group: "文字サイズ", dec: "文字を小さくする", reset: "文字サイズを100%に戻す", inc: "文字を大きくする", announced: (v) => `文字サイズを ${v}% に変更しました` }
  }[localeKey];

  const fontGroup = document.querySelector("[data-ep-font-controls]");
  if (fontGroup) {
    const decBtn = fontGroup.querySelector("[data-ep-font-dec]");
    const resetBtn = fontGroup.querySelector("[data-ep-font-reset]");
    const incBtn = fontGroup.querySelector("[data-ep-font-inc]");
    fontGroup.setAttribute("aria-label", fontI18n.group);
    decBtn?.setAttribute("aria-label", fontI18n.dec);
    resetBtn?.setAttribute("aria-label", fontI18n.reset);
    incBtn?.setAttribute("aria-label", fontI18n.inc);

    const MIN = 85, MAX = 150, STEP = 10;
    const readScale = () => {
      const saved = Number(document.documentElement.dataset.fontScale || localStorage.getItem("ep-font-scale") || 100);
      return Number.isFinite(saved) && saved >= MIN && saved <= MAX ? saved : 100;
    };
    const applyScale = (next, shouldAnnounce = true) => {
      const clamped = Math.max(MIN, Math.min(MAX, Math.round(next)));
      document.documentElement.style.fontSize = `${clamped}%`;
      document.documentElement.dataset.fontScale = String(clamped);
      try { localStorage.setItem("ep-font-scale", String(clamped)); } catch {}
      if (resetBtn) resetBtn.textContent = `${clamped}%`;
      if (decBtn) decBtn.disabled = clamped <= MIN;
      if (incBtn) incBtn.disabled = clamped >= MAX;
      if (shouldAnnounce) announce(fontI18n.announced(clamped));
    };

    applyScale(readScale(), false);
    decBtn?.addEventListener("click", () => applyScale(readScale() - STEP));
    incBtn?.addEventListener("click", () => applyScale(readScale() + STEP));
    resetBtn?.addEventListener("click", () => applyScale(100));
  }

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

  const feedback = {
    en: ["Copied", "Copy failed"],
    cn: ["已复制", "复制失败"],
    tw: ["已複製", "複製失敗"],
    ja: ["コピーしました", "コピーできませんでした"]
  };
  const [copied, failed] = feedback[localeKey];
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
        announce(copied);
      } catch {
        setFeedback("failed", failed, "alert-circle");
        announcement.textContent = failed;
        announce(failed);
      } finally {
        pending = false;
        timer = setTimeout(() => setFeedback("", initial, "copy"), 2400);
      }
    });
  });
})();

  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', __epBoot, { once: true });
  else __epBoot();
})();
