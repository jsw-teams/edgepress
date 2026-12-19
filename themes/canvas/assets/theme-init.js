(() => {
  try {
    const mode = localStorage.getItem("ep-theme-mode");
    if (mode === "light" || mode === "dark") document.documentElement.dataset.themeMode = mode;
  } catch {}
})();
