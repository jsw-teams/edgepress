for (const figure of document.querySelectorAll('[data-ep-component="scene-3d"]:not([data-scene-world])')) {
  const load = figure.querySelector("[data-scene-load]");
  const status = figure.querySelector("[role=status]");
  const settings = JSON.parse(figure.dataset.scene);
  load.hidden = false;
  load.addEventListener("click", async () => {
    load.disabled = true;
    status.textContent = settings.loading;
    try {
      const { mountScene } = await import("./viewer.js");
      await mountScene(figure, settings);
      load.hidden = true;
      status.textContent = "";
      figure.querySelector("[data-scene-action]").focus();
    } catch {
      status.textContent = settings.unavailable;
      load.disabled = false;
    }
  });
}


for (const figure of document.querySelectorAll("[data-scene-world]")) {
  const load = figure.querySelector("[data-world-load]");
  const status = figure.querySelector("[role=status]");
  const labels = JSON.parse(figure.dataset.worldStatus);
  let loading = false;
  async function start(manual = false) {
    if (loading || figure.hasAttribute("data-world-ready")) return;
    loading = true;
    load.disabled = true;
    status.textContent = labels.loading;
    try {
      const { mountWorld } = await import("./world.js");
      mountWorld(figure);
      figure.setAttribute("data-world-ready", "");
      load.hidden = true;
      status.textContent = "";
      if (manual) figure.querySelector("[data-world-reset]").focus();
    } catch {
      status.textContent = labels.unavailable;
      load.disabled = false;
    } finally {
      loading = false;
    }
  }
  load.hidden = false;
  load.addEventListener("click", () => start(true));
  if (navigator.connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches) continue;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    start();
  });
  observer.observe(figure);
}
