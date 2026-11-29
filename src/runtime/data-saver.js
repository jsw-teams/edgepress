(() => {
  const control = document.querySelector("[data-ep-data-saver-toggle]");
  if (!control) return;

  function decodeConfig(value) {
    try {
      const bytes = Uint8Array.from(atob(value || ""), (char) => char.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch { return null; }
  }

  const config = decodeConfig(control.dataset.config);
  if (!config) return;
  const deferred = [...document.querySelectorAll("[data-ep-media-src], [data-ep-media-srcset], [data-ep-media-poster]")];
  if (!deferred.length) return;

  const labels = config.labels || {};
  const key = `edgepress-data-saver:${String(config.siteId || location.hostname)}`;
  let preference = ["auto", "low", "normal"].includes(config.mode) ? config.mode : "auto";
  try {
    const saved = localStorage.getItem(key);
    if (["low", "normal"].includes(saved)) preference = saved;
  } catch {}

  function connectionPrefersLowData() {
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return connection?.saveData === true || /^(?:slow-2g|2g)$/i.test(connection?.effectiveType || "");
  }

  function shouldSave() {
    return preference === "low" || (preference === "auto" && connectionPrefersLowData());
  }

  function loadMedia() {
    for (const element of deferred) {
      const pairs = [["src", "epMediaSrc"], ["srcset", "epMediaSrcset"], ["poster", "epMediaPoster"]];
      for (const [attribute, keyName] of pairs) {
        const value = element.dataset[keyName];
        if (value && !element.hasAttribute(attribute)) element.setAttribute(attribute, value);
      }
      if (element.matches("video, audio") && !element.hasAttribute("preload")) element.setAttribute("preload", "none");
      element.dataset.epMediaLoaded = "true";
    }
    control.textContent = labels.dataSaverOff || "Data saver: off";
    control.setAttribute("aria-pressed", "false");
    document.documentElement.dataset.epDataSaver = "normal";
  }

  function setLowData(enabled, persist = false) {
    document.documentElement.dataset.epDataSaver = enabled ? "low" : "normal";
    control.textContent = enabled
      ? (labels.dataSaverOn || "Data saver: on · load media")
      : (labels.dataSaverOff || "Data saver: off");
    control.setAttribute("aria-pressed", String(enabled));
    if (!enabled) loadMedia();
    if (persist) {
      preference = enabled ? "low" : "normal";
      try { localStorage.setItem(key, preference); } catch {}
    }
  }

  control.hidden = false;
  setLowData(shouldSave());
  control.addEventListener("click", () => setLowData(!shouldSave(), true));
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  connection?.addEventListener?.("change", () => {
    if (preference === "auto") setLowData(connectionPrefersLowData());
  });
})();
