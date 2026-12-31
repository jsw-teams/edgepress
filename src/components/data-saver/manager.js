(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  let labels;
  try {
    labels = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0))));
  } catch { return; }

  const groups = new Map();
  const attributes = [["src", "epMediaSrc"], ["srcset", "epMediaSrcset"], ["poster", "epMediaPoster"]];
  for (const element of document.querySelectorAll("[data-ep-media-src], [data-ep-media-srcset], [data-ep-media-poster]")) {
    const root = element.closest("picture, video, audio") || element;
    if (!groups.has(root)) groups.set(root, { root, elements: [] });
    groups.get(root).elements.push(element);
  }

  function restore(group, { deferPlayerMedia = false } = {}) {
    const { root, elements } = group;
    const isManagedPlayer = deferPlayerMedia
      && root.matches("video, audio")
      && root.dataset.epPlayer === "true"
      && !["native", "none"].includes(root.dataset.epPlayerMode);
    if (group.loaded && !isManagedPlayer) return;
    if (!isManagedPlayer) group.loaded = true;
    const image = root.matches("picture") ? root.querySelector("img") : root.matches("img") ? root : null;
    if (image && !group.watching) {
      group.watching = true;
      image.addEventListener("error", () => {
        group.loaded = false;
        root.removeAttribute("data-ep-media-loaded");
        root.dataset.epMediaError = "";
        for (const element of elements) {
          for (const [attribute, name] of attributes) if (element.dataset[name]) element.removeAttribute(attribute);
        }
        offer(group);
        group.placeholder.hidden = false;
        group.placeholder.dataset.epMediaError = "";
        group.label.textContent = labels.mediaFailed;
        group.load.textContent = labels.mediaRetry;
      });
      image.addEventListener("load", () => {
        delete root.dataset.epMediaError;
        if (group.placeholder) group.placeholder.hidden = true;
      });
    }
    const targetAttrs = isManagedPlayer ? [["poster", "epMediaPoster"]] : attributes;
    for (const element of elements) {
      for (const [attribute, name] of targetAttrs) {
        if (element.dataset[name] && !element.hasAttribute(attribute)) element.setAttribute(attribute, element.dataset[name]);
      }
      if (!isManagedPlayer) element.dataset.epMediaLoaded = "";
    }
    if (!isManagedPlayer) root.dataset.epMediaLoaded = "";
    if (group.placeholder) group.placeholder.hidden = true;
  }

  function offer(group) {
    if (group.placeholder || group.loaded) return;
    const { root } = group;
    const picture = root.matches("picture") ? root.querySelector("img") : root;
    const description = picture?.alt || root.title;
    const placeholder = document.createElement("span");
    placeholder.className = "ep-media-placeholder";
    const label = document.createElement("span");
    label.className = "ep-media-placeholder-label";
    label.textContent = description ? `${labels.mediaDeferred}: ${description}` : labels.mediaDeferred;
    const load = document.createElement("button");
    load.type = "button";
    load.className = "ep-media-load";
    load.textContent = labels.dataSaverManualLoad;
    load.addEventListener("click", () => restore(group));
    placeholder.append(label, load);
    const width = Number(picture?.getAttribute("width"));
    const height = Number(picture?.getAttribute("height"));
    if (width > 0 && height > 0) placeholder.style.aspectRatio = `${width} / ${height}`;
    if (width > 0) placeholder.style.setProperty("--ep-media-width", `${width}px`);
    (root.closest("a") || root).insertAdjacentElement("afterend", placeholder);
    group.placeholder = placeholder;
    group.label = label;
    group.load = load;
    root.dataset.epMediaDeferred = "";
  }

  function apply(mode) {
    if (mode === "normal") {
      for (const group of groups.values()) restore(group, { deferPlayerMedia: true });
      document.querySelector("[data-ep-full-version]")?.remove();
      return;
    }
    for (const group of groups.values()) offer(group);
    const footer = document.querySelector(".ep-footer-inner") || document.querySelector(".ep-footer") || document.querySelector("main");
    if (!footer || footer.querySelector("[data-ep-full-version]")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ep-data-saver-full-version";
    button.dataset.epFullVersion = "";
    button.textContent = labels.loadFullVersion;
    button.addEventListener("click", () => window.EdgePressLoading.loadFull());
    footer.append(button);
  }

  function start() {
    const gate = window.EdgePressLoading;
    if (!gate) {
      apply("normal");
      return;
    }
    gate.ready.then(apply);
    window.addEventListener("ep:loading-mode", (event) => {
      if (document.querySelector("[data-ep-full-version]")) apply(event.detail);
    });
  }
  if (window.EdgePressLoading || document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
})();
