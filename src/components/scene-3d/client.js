for (const figure of document.querySelectorAll('[data-ep-component="scene-3d"]:not([data-scene-layout])')) {
  const load = figure.querySelector("[data-scene-load]");
  const status = figure.querySelector("[role=status]");
  const settings = JSON.parse(figure.dataset.scene);
  load.hidden = false;
  load.addEventListener("click", async () => {
    load.disabled = true;
    await pageReady();
    status.textContent = settings.loading;
    try {
      const { mountScene } = await import("./viewer.js");
      await mountScene(figure, settings);
      figure.setAttribute("data-scene-rendered", "");
      load.hidden = true;
      status.textContent = "";
      figure.querySelector("[data-scene-action]").focus();
    } catch {
      status.textContent = "";
      load.hidden = true;
      const actions = figure.querySelector(".ep-scene-actions");
      const model = figure.querySelector(".ep-scene-model");
      let angle = 24;
      let zoom = 1;
      actions.hidden = false;
      actions.addEventListener("click", (event) => {
        const action = event.target.closest("[data-scene-action]")?.dataset.sceneAction;
        if (action === "left") angle -= 25;
        if (action === "right") angle += 25;
        if (action === "in") zoom = Math.min(1.4, zoom + .15);
        if (action === "out") zoom = Math.max(.65, zoom - .15);
        if (action === "reset") { angle = 24; zoom = 1; }
        model.style.setProperty("--model-angle", `${angle}deg`);
        model.style.setProperty("--model-scale", zoom);
      });
      actions.querySelector("button").focus();
    }
  });
}


for (const figure of document.querySelectorAll("[data-scene-layout]")) {
  const load = figure.querySelector("[data-layout-load]");
  const status = figure.querySelector("[role=status]");
  const labels = JSON.parse(figure.dataset.layoutLabels);
  const controls = figure.querySelector("[data-layout-controls]");
  const steps = [...controls.querySelectorAll("[data-layout-step]")];
  const notes = [...figure.querySelectorAll("[data-layout-note]")];
  let loading = false;
  let selected = 2;
  let renderStep;

  function select(index, feedback = true) {
    selected = index;
    figure.dataset.layoutActive = String(index);
    steps.forEach((button, i) => { button.setAttribute("aria-pressed", String(index === i)); });
    notes.forEach((note, i) => { note.hidden = index !== i; });
    renderStep?.(index);
    if (feedback) window.EdgePressFeedback?.play("step");
  }
  steps.forEach((button, index) => {
    button.addEventListener("click", () => select(index));
    button.addEventListener("keydown", (event) => {
      const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!delta) return;
      event.preventDefault();
      const next = (index + delta + steps.length) % steps.length;
      steps[next].focus();
      select(next);
    });
  });
  controls.hidden = false;
  select(2, false);
  load.hidden = false;

  async function start(manual = false) {
    if (loading || renderStep) return;
    loading = true;
    const mode = await pageReady();
    if (mode === "low" && !manual) {
      loading = false;
      return;
    }
    load.disabled = true;
    status.textContent = labels.loading;
    try {
      const { mountLayout } = await import("./layout.js");
      renderStep = mountLayout(figure, selected);
      figure.setAttribute("data-layout-ready", "");
      load.hidden = true;
      if (manual) steps[selected].focus();
    } catch {
      figure.querySelector("[data-layout-display] canvas")?.remove();
      load.hidden = true;
      if (manual) steps[selected].focus();
    } finally {
      status.textContent = "";
      load.disabled = false;
      loading = false;
    }
  }
  load.addEventListener("click", () => start(true));
  let observing = false;
  const observe = () => {
    if (observing || renderStep) return;
    observing = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      observing = false;
      if ("requestIdleCallback" in window) requestIdleCallback(() => start(), { timeout: 1200 });
      else setTimeout(() => start(), 0);
    });
    observer.observe(figure);
  };
  pageReady().then((mode) => { if (mode === "normal") observe(); });
  window.addEventListener("ep:loading-mode", ({ detail }) => {
    if (detail === "normal") observe();
  });
}

async function pageReady() {
  if (!document.querySelector('meta[name="ep-data-saver-config"]')) return "normal";
  if (!window.EdgePressLoading && document.readyState !== "complete") {
    await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
  }
  if (window.EdgePressLoading) await window.EdgePressLoading.ready;
  return document.documentElement.dataset.epDataSaver || "normal";
}
