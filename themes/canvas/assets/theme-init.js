(() => {
  document.documentElement.classList.add("ep-has-js");
  try {
    const meta = document.querySelector('meta[name="ep-consent-config"]');
    if (meta) {
      const config = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content), c => c.charCodeAt(0))));
      if (!config.rememberAppearance && !config.requiredSettings) return;
      if (config.rememberAppearance) {
        const saved = JSON.parse(localStorage.getItem("edgepress-consent:" + config.siteId));
        if (saved?.schemaVersion !== 1 || saved.decision !== "saved" || !Number.isFinite(saved.expiresAt) || saved.policyHash !== config.policyHash ||
            saved.policyVersion !== config.version || !(saved.expiresAt > Date.now()) || !Number.isFinite(saved.decisionAt) ||
            saved.decisionAt > Date.now() || saved.expiresAt - saved.decisionAt > config.expiryDays * 86400000 ||
            saved.categories?.preferences !== true) return;
      }
    }
    const savedScale = Number(localStorage.getItem("ep-font-scale"));
    if (Number.isFinite(savedScale) && savedScale >= 85 && savedScale <= 150) {
      document.documentElement.style.fontSize = `${savedScale}%`;
      document.documentElement.dataset.fontScale = String(savedScale);
    }
    const mode = localStorage.getItem("ep-theme-mode");
    if (mode === "light" || mode === "dark") document.documentElement.dataset.themeMode = mode;
  } catch {}
})();
