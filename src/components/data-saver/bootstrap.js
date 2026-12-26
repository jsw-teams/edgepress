(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  try {
    const bytes = Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0));
    const config = JSON.parse(new TextDecoder().decode(bytes));
    const key = `edgepress-data-saver:${String(config.siteId || location.hostname)}`;
    let preference = config.mode;
    try {
      const saved = localStorage.getItem(key);
      if (saved === "low" || saved === "normal") preference = saved;
    } catch {}
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const low = preference === "low" || (preference === "auto" && (connection?.saveData === true || /^(?:slow-2g|2g)$/i.test(connection?.effectiveType || "")));
    document.documentElement.dataset.epDataSaver = low ? "low" : "normal";

    let settled = document.readyState === "complete";
    let fallback = null;
    const removeFallback = () => { settled = true; fallback?.remove(); fallback = null; };
    window.addEventListener("load", removeFallback, { once: true });
    const delay = Math.max(1500, Math.min(15000, Number(config.fallbackAfterMs) || 4500));
    setTimeout(() => {
      if (settled || !low || document.readyState === "complete" || !document.body || document.querySelector("[data-ep-saving-fallback]")) return;
      fallback = document.createElement("aside");
      fallback.className = "ep-data-saver-fallback";
      fallback.dataset.epSavingFallback = "";
      fallback.setAttribute("role", "status");
      const copy = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = config.loadingFallbackTitle;
      const message = document.createElement("span");
      message.textContent = config.loadingFallbackMessage;
      copy.append(title, message);
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = config.tryDataSaver;
      action.addEventListener("click", () => {
        try { localStorage.setItem(key, "low"); } catch {}
        location.reload();
      });
      fallback.append(copy, action);
      document.body.append(fallback);
    }, delay);
  } catch {}
})();
