for (const figure of document.querySelectorAll('[data-ep-component="scene-3d"]')) {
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
