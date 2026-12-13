(() => {
  const control = document.querySelector("[data-theme-toggle]");
  if (!control) return;

  const labels = {
    light: control.dataset.labelLight || "Switch to light theme",
    dark: control.dataset.labelDark || "Switch to dark theme"
  };
  const systemMode = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const currentMode = () => document.documentElement.dataset.themeMode || systemMode();
  const update = () => {
    const next = currentMode() === "dark" ? "light" : "dark";
    control.textContent = labels[next];
    control.setAttribute("aria-label", labels[next]);
    control.setAttribute("aria-pressed", String(currentMode() === "dark"));
  };

  update();
  control.addEventListener("click", () => {
    const next = currentMode() === "dark" ? "light" : "dark";
    document.documentElement.dataset.themeMode = next;
    try { localStorage.setItem("ep-theme-mode", next); } catch {}
    update();
  });
})();
