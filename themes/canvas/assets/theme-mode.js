(() => {
  const __epBoot = () => {
    const root = document.documentElement;
    const key = "ep-theme-mode";
    const system = window.matchMedia?.("(prefers-color-scheme: dark)");
    const picker = document.querySelector("[data-ep-theme-picker]");
    const legacy = picker ? null : document.querySelector("button[data-theme-toggle]");
    if (!picker && !legacy) return;
    const trigger = picker?.querySelector("summary");
    const choices = [...(picker?.querySelectorAll("[data-ep-appearance], input[name='ep-appearance']") || [])];
    const options = new Set(["light", "dark"]);
    const valueOf = (el) => el.dataset?.epAppearance || el.value || "system";
    const resolvedMode = () => root.dataset.themeMode || (system?.matches ? "dark" : "light");
    const reflect = () => {
      const choice = root.dataset.themeMode || "system";
      if (trigger) {
        const selected = choices.find((item) => valueOf(item) === choice) || choices[0];
        choices.forEach((item) => {
          const isCurrent = item === selected;
          if ("checked" in item && item.tagName === "INPUT") item.checked = isCurrent;
          else {
            item.setAttribute("aria-checked", String(isCurrent));
            item.tabIndex = isCurrent ? 0 : -1;
          }
        });
        const label = selected?.textContent?.trim() || selected?.labels?.[0]?.textContent?.trim();
        trigger.setAttribute("aria-label", label ? `${trigger.dataset.label}: ${label}` : trigger.dataset.label);
      }
      if (legacy) {
        const dark = resolvedMode() === "dark";
        legacy.dataset.currentMode = dark ? "dark" : "light";
        legacy.setAttribute("aria-pressed", String(dark));
        legacy.setAttribute("aria-label", dark
          ? (legacy.dataset.labelLight || "Switch to light theme")
          : (legacy.dataset.labelDark || "Switch to dark theme"));
      }
    };
    const setMode = (mode, persist = true) => {
      if (options.has(mode)) root.dataset.themeMode = mode;
      else delete root.dataset.themeMode;
      if (persist && (!document.querySelector('meta[name="ep-consent-config"]') ||
          window.EdgePressConsent?.canRememberAppearance())) {
        try {
          if (options.has(mode)) localStorage.setItem(key, mode);
          else localStorage.removeItem(key);
        } catch {}
      }
      reflect();
    };
    if (picker) {
      picker.hidden = false;
      picker.addEventListener("change", (event) => {
        if (choices.includes(event.target)) setMode(valueOf(event.target));
      });
      picker.addEventListener("click", (event) => {
        const option = event.target.closest?.("[data-ep-appearance]");
        if (option && choices.includes(option)) setMode(valueOf(option));
      });
      picker.addEventListener("keydown", (event) => {
        if (!picker.open) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          picker.open = false;
          trigger?.focus();
          return;
        }
        const currentIdx = choices.indexOf(document.activeElement);
        if (currentIdx >= 0 && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
          const next = choices[(currentIdx + delta + choices.length) % choices.length];
          setMode(valueOf(next));
          next.focus();
        }
      });
      document.addEventListener("pointerdown", (event) => {
        if (picker.open && !picker.contains(event.target)) picker.open = false;
      });
    }
    legacy?.addEventListener("click", () => setMode(resolvedMode() === "dark" ? "light" : "dark"));
    if (system?.addEventListener) system.addEventListener("change", reflect);
    else system?.addListener(reflect);
    window.addEventListener("storage", (event) => {
      if (event.key === key || event.key === null) setMode(event.newValue, false);
    });
    reflect();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", __epBoot, { once: true });
  else __epBoot();
})();
