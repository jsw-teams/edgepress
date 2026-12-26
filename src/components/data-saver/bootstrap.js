(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  let config;
  try {
    config = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0))));
  } catch { return; }

  const key = `edgepress-data-saver:${config.siteId || location.hostname}`;
  let release;
  const ready = new Promise((resolve) => { release = resolve; });
  const root = document.documentElement;
  let dialog;
  let timer;
  let settled = false;

  function finish(mode) {
    if (!settled) {
      settled = true;
      clearTimeout(timer);
      if (dialog?.open) dialog.close();
      release(mode);
    }
    if (root.dataset.epDataSaver === mode) return;
    root.dataset.epDataSaver = mode;
    try {
      if (mode === "low") sessionStorage.setItem(key, "low");
      else sessionStorage.removeItem(key);
    } catch {}
    window.dispatchEvent(new CustomEvent("ep:loading-mode", { detail: mode }));
  }
  window.EdgePressLoading = { ready, loadFull: () => finish("normal") };
  try {
    if (sessionStorage.getItem(key) === "low") {
      finish("low");
      return;
    }
  } catch {}

  function complete() {
    if (!settled && !dialog?.open) finish("normal");
  }
  if (document.readyState === "complete") {
    complete();
    return;
  }
  root.dataset.epDataSaver = "pending";
  window.addEventListener("load", complete, { once: true });

  function offer() {
    if (settled) return;
    dialog = document.querySelector("[data-ep-loading-choice]");
    if (!dialog || typeof dialog.showModal !== "function") {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", offer, { once: true });
      else finish("normal");
      return;
    }
    dialog.querySelector("[data-ep-load-low]").addEventListener("click", () => finish("low"), { once: true });
    dialog.querySelector("[data-ep-load-full]").addEventListener("click", () => finish("normal"), { once: true });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish("normal");
    }, { once: true });
    dialog.showModal();
  }

  // Include time spent getting the HTML, even if this bootstrap loaded late.
  timer = setTimeout(offer, Math.max(0, config.slowAfterMs - performance.now()));
})();
