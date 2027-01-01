(() => {
  const meta = document.querySelector('meta[name="ep-data-saver-config"]');
  if (!meta) return;
  let labels;
  try {
    labels = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0))));
  } catch { return; }

  const targets = new Set(Array.isArray(labels.targets) ? labels.targets : ["image", "video", "audio", "music", "spatial", "document", "sponsor"]);
  const groups = new Map();
  const attributes = [["src", "epMediaSrc"], ["srcset", "epMediaSrcset"], ["poster", "epMediaPoster"]];
  const deferredNodes = document.querySelectorAll("[data-ep-media-src], [data-ep-media-srcset], [data-ep-media-poster]") || [];
  for (const element of deferredNodes) {
    const root = element.closest?.("picture, video, audio") || element;
    if (!groups.has(root)) groups.set(root, { root, elements: [], kind: kindFor(root) });
    groups.get(root).elements.push(element);
  }

  const managedFigures = [];
  if ((targets.has("video") || targets.has("audio")) && typeof document.querySelectorAll === "function") {
    for (const figure of document.querySelectorAll("figure.ep-media-figure") || []) {
      const media = figure.querySelector?.("video, audio");
      if (!media) continue;
      const kind = media.tagName === "VIDEO" ? "video" : "audio";
      if (!targets.has(kind)) continue;
      managedFigures.push({ figure, media, kind, loaded: false });
    }
  }

  function kindFor(root) {
    if (root.matches?.("video")) return "video";
    if (root.matches?.("audio")) return "audio";
    if (root.matches?.("iframe")) return "document";
    return "image";
  }

  function kindLabel(kind) {
    if (kind === "video") return labels.loadVideo || labels.dataSaverManualLoad;
    if (kind === "audio") return labels.loadAudio || labels.dataSaverManualLoad;
    if (kind === "document") return labels.loadDocument || labels.dataSaverManualLoad;
    return labels.loadImage || labels.dataSaverManualLoad;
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
    if (image && !group.watching && typeof image.addEventListener === "function") {
      group.watching = true;
      image.addEventListener("error", () => {
        group.loaded = false;
        root.removeAttribute("data-ep-media-loaded");
        root.dataset.epMediaError = "";
        for (const element of elements) {
          for (const [attribute, name] of attributes) if (element.dataset[name]) element.removeAttribute(attribute);
        }
        offer(group);
        if (group.placeholder) {
          group.placeholder.hidden = false;
          group.placeholder.dataset.epMediaError = "";
        }
        if (group.load) {
          group.load.textContent = labels.mediaRetry;
          group.load.setAttribute("aria-label", labels.mediaRetry);
          group.load.title = labels.mediaRetry;
        }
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
    const { root, kind } = group;
    if (!targets.has(kind)) {
      restore(group, { deferPlayerMedia: true });
      return;
    }
    const picture = root.matches?.("picture") ? root.querySelector("img") : root;
    const description = picture?.alt || root.getAttribute?.("aria-label") || root.title || "";
    const duration = root.dataset?.epDurationLabel || "";
    const actionText = kindLabel(kind);
    const placeholder = document.createElement("span");
    placeholder.className = "ep-media-placeholder";
    placeholder.dataset.epMediaKind = kind;
    const load = document.createElement("button");
    load.type = "button";
    load.className = "ep-media-load";
    const metaParts = [actionText, description, duration].filter(Boolean);
    const loadLabel = metaParts.join(" · ");
    load.textContent = duration ? `${actionText} (${duration})` : actionText;
    load.setAttribute("aria-label", loadLabel);
    load.title = loadLabel;
    load.addEventListener("click", () => restore(group));
    placeholder.append(load);
    if (description) {
      const note = document.createElement("span");
      note.className = "ep-media-placeholder-label";
      note.textContent = description;
      placeholder.append(note);
    }
    const width = Number(picture?.getAttribute?.("width"));
    const height = Number(picture?.getAttribute?.("height"));
    if (width > 0 && height > 0) placeholder.style.aspectRatio = `${width} / ${height}`;
    if (width > 0) placeholder.style.setProperty("--ep-media-width", `${width}px`);
    (root.closest?.("a") || root).insertAdjacentElement("afterend", placeholder);
    group.placeholder = placeholder;
    group.load = load;
    root.dataset.epMediaDeferred = "";
  }

  function offerFigure(entry) {
    if (entry.loaded) return;
    const { figure, media, kind } = entry;
    figure.dataset.epMediaDeferred = "";
    if (entry.placeholder) {
      entry.placeholder.hidden = false;
      return;
    }
    const title = media.getAttribute("aria-label") || figure.querySelector("figcaption")?.textContent?.trim() || "";
    const duration = media.dataset.epDurationLabel || "";
    const actionText = kindLabel(kind);
    const placeholder = document.createElement("div");
    placeholder.className = "ep-media-placeholder ep-media-placeholder--figure";
    placeholder.dataset.epMediaKind = kind;
    const load = document.createElement("button");
    load.type = "button";
    load.className = "ep-media-load";
    load.textContent = duration ? `${actionText} (${duration})` : actionText;
    load.setAttribute("aria-label", [actionText, title, duration].filter(Boolean).join(" · "));
    load.addEventListener("click", () => restoreFigure(entry));
    placeholder.append(load);
    if (title) {
      const note = document.createElement("span");
      note.className = "ep-media-placeholder-label";
      note.textContent = title;
      placeholder.append(note);
    }
    figure.insertAdjacentElement("afterend", placeholder);
    entry.placeholder = placeholder;
  }

  function restoreFigure(entry) {
    entry.loaded = true;
    entry.figure.dataset.epMediaLoaded = "";
    delete entry.figure.dataset.epMediaDeferred;
    if (entry.placeholder) entry.placeholder.hidden = true;
  }

  let themeSwitch = null;
  function mountThemeSwitch() {
    if (labels.toggle === false || themeSwitch || typeof document.createElement !== "function") return;
    const panel = document.querySelector(".ep-appearance-panel");
    if (!panel) return;
    const row = document.createElement("div");
    row.className = "ep-a11y-row ep-datasaver-row";
    const label = document.createElement("span");
    label.className = "ep-a11y-label";
    label.textContent = labels.toggleLabel || "Data saver";
    const control = document.createElement("button");
    control.type = "button";
    control.className = "ep-switch";
    control.setAttribute("role", "switch");
    control.setAttribute("aria-label", label.textContent);
    const isLow = () => document.documentElement?.dataset?.epDataSaver === "low";
    control.setAttribute("aria-checked", String(isLow()));
    control.addEventListener("click", () => {
      const next = isLow() ? "normal" : "low";
      window.EdgePressLoading?.setMode?.(next);
    });
    row.append(label, control);
    const privacyBtn = panel.querySelector(".ep-appearance-privacy");
    if (privacyBtn) privacyBtn.before(row);
    else panel.append(row);
    themeSwitch = control;
  }

  function syncThemeSwitch(mode) {
    if (themeSwitch) themeSwitch.setAttribute("aria-checked", String(mode === "low"));
  }

  function apply(mode) {
    syncThemeSwitch(mode);
    if (mode === "normal") {
      for (const group of groups.values()) restore(group, { deferPlayerMedia: true });
      for (const entry of managedFigures) restoreFigure(entry);
      document.querySelector("[data-ep-full-version]")?.remove();
      return;
    }
    for (const group of groups.values()) offer(group);
    for (const entry of managedFigures) {
      if (!entry.loaded) offerFigure(entry);
    }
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

  function loadElement(element) {
    if (!element) return;
    const root = element.closest?.("picture, video, audio") || element;
    const group = groups.get(root);
    if (group) restore(group);
    const fig = element.closest?.("figure.ep-media-figure");
    if (fig) {
      const match = managedFigures.find((item) => item.figure === fig);
      if (match) restoreFigure(match);
    }
  }

  function start() {
    mountThemeSwitch();
    const gate = window.EdgePressLoading;
    if (gate) gate.loadElement = loadElement;
    if (!gate) {
      apply("normal");
      return;
    }
    gate.ready.then(apply);
    window.addEventListener("ep:loading-mode", (event) => apply(event.detail));
  }
  if (window.EdgePressLoading || document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
})();
