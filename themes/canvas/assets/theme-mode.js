(() => {
  const __epBoot = () => {
(() => {
  const root = document.documentElement;
  const key = "ep-theme-mode";
  const system = window.matchMedia?.("(prefers-color-scheme: dark)");
  const picker = document.querySelector("[data-ep-theme-picker]");
  const legacy = picker ? null : document.querySelector("button[data-theme-toggle]");
  if (!picker && !legacy) return;
  const trigger = picker?.querySelector("summary");
  const choices = [...(picker?.querySelectorAll("input[name='ep-appearance']") || [])];
  const options = new Set(["light", "dark"]);
  const resolvedMode = () => root.dataset.themeMode || (system?.matches ? "dark" : "light");
  const reflect = () => {
    const choice = root.dataset.themeMode || "system";
    if (trigger) {
      const selected = choices.find((input) => input.value === choice);
      choices.forEach((input) => { input.checked = input === selected; });
      const label = selected?.labels?.[0]?.textContent.trim();
      trigger.setAttribute("aria-label", label
        ? `${trigger.dataset.label}: ${label}`
        : trigger.dataset.label);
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
    // Keep the open chooser and native radio focus during arrow-key changes.
    picker.addEventListener("change", (event) => {
      if (choices.includes(event.target)) setMode(event.target.value);
    });
    picker.addEventListener("keydown", (event) => {
      if (!picker.open || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      picker.open = false;
      trigger?.focus();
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
})();

  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', __epBoot, { once: true });
  else __epBoot();
})();
