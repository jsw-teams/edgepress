(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  let config;
  try {
    const bytes = Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0));
    config = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return; }
  const labels = config;
  const key = `edgepress-data-saver:${String(config.siteId || location.hostname)}`;
  const deferred = [...document.querySelectorAll("[data-ep-media-src], [data-ep-media-srcset], [data-ep-media-poster]")];
  const control = document.createElement("button");
  control.type = "button";
  control.className = "ep-btn ep-btn--ghost ep-data-saver-control";
  control.setAttribute("aria-keyshortcuts", "Alt+Shift+D");
  document.querySelector(".ep-header-actions")?.append(control);
  if (!control.isConnected) { control.classList.add("ep-data-saver-control-floating"); document.body.append(control); }

  let preference = ["auto", "low", "normal"].includes(config.mode) ? config.mode : "auto";
  try {
    const saved = localStorage.getItem(key);
    if (saved === "low" || saved === "normal") preference = saved;
  } catch {}
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  function shouldSave() {
    return preference === "low" || (preference === "auto" && (connection?.saveData === true || /^(?:slow-2g|2g)$/i.test(connection?.effectiveType || "")));
  }
  function restoreMedia() {
    const refresh = new Set();
    for (const element of deferred) {
      for (const [attribute, keyName] of [["src", "epMediaSrc"], ["srcset", "epMediaSrcset"], ["poster", "epMediaPoster"]]) {
        const value = element.dataset[keyName];
        if (value && !element.hasAttribute(attribute)) element.setAttribute(attribute, value);
      }
      if (element.matches("video, audio")) {
        if (!element.hasAttribute("preload")) element.setAttribute("preload", "none");
        refresh.add(element);
      } else if (element.matches("source")) {
        const parent = element.closest("video, audio");
        if (parent) refresh.add(parent);
      }
      element.dataset.epMediaLoaded = "true";
    }
    for (const media of refresh) media.load();
  }
  function setMode(low, persist = false) {
    document.documentElement.dataset.epDataSaver = low ? "low" : "normal";
    control.textContent = low ? labels.dataSaverOn : labels.dataSaverOff;
    control.setAttribute("aria-pressed", String(low));
    if (!low) restoreMedia();
    if (persist) {
      preference = low ? "low" : "normal";
      try { localStorage.setItem(key, preference); } catch {}
    }
  }
  control.hidden = false;
  setMode(shouldSave());
  control.addEventListener("click", () => setMode(!shouldSave(), true));
  document.addEventListener("keydown", (event) => {
    if (event.altKey && event.shiftKey && event.key.toLowerCase() === "d") {
      event.preventDefault();
      setMode(!shouldSave(), true);
    }
  });
  connection?.addEventListener?.("change", () => {
    if (preference === "auto") setMode(shouldSave());
  });
})();
