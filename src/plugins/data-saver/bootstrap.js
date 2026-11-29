(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  try {
    const bytes = Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0));
    const config = JSON.parse(new TextDecoder().decode(bytes));
    let preference = config.mode;
    try {
      const saved = localStorage.getItem(`edgepress-data-saver:${String(config.siteId || location.hostname)}`);
      if (saved === "low" || saved === "normal") preference = saved;
    } catch {}
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const low = preference === "low" || (preference === "auto" && (connection?.saveData === true || /^(?:slow-2g|2g)$/i.test(connection?.effectiveType || "")));
    document.documentElement.dataset.epDataSaver = low ? "low" : "normal";
  } catch {}
})();
