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
  let preference = ["auto", "low", "normal"].includes(config.mode) ? config.mode : "auto";
  try {
    const saved = localStorage.getItem(key);
    if (saved === "low" || saved === "normal") preference = saved;
  } catch {}
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const shouldSave = () => preference === "low" || (preference === "auto" && (connection?.saveData === true || /^(?:slow-2g|2g)$/i.test(connection?.effectiveType || "")));

  function mediaGroup(element) {
    if (element.matches("img")) return element.closest("picture") || element;
    return element;
  }

  function addImagePlaceholder(image) {
    if (!image.matches("img") || image.dataset.epMediaPlaceholder) return;
    image.dataset.epMediaPlaceholder = "true";
    image.classList.add("ep-media-deferred");

    const placeholder = document.createElement("span");
    placeholder.className = "ep-media-placeholder";
    placeholder.hidden = true;
    placeholder.setAttribute("role", "group");
    const description = document.createElement("span");
    description.className = "ep-media-placeholder-label";
    description.textContent = image.alt ? `${labels.mediaDeferred}: ${image.alt}` : labels.mediaDeferred;
    const load = document.createElement("button");
    load.type = "button";
    load.className = "ep-media-load";
    load.textContent = labels.dataSaverManualLoad;
    load.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const group = mediaGroup(image);
      if (image.classList.contains("ep-media-failed")) {
        for (const element of deferred) {
          if (element !== image && !group.contains(element)) continue;
          for (const attribute of ["src", "srcset"]) element.removeAttribute(attribute);
        }
        image.classList.remove("ep-media-failed");
        delete image.dataset.epMediaLoaded;
      }
      restoreMedia(image);
    });
    placeholder.append(description, load);

    const width = Number(image.getAttribute("width"));
    const height = Number(image.getAttribute("height"));
    const rect = image.getBoundingClientRect();
    if (width > 0 && height > 0) placeholder.style.aspectRatio = `${width} / ${height}`;
    else if (rect.width > 0 && rect.height > 0) placeholder.style.aspectRatio = `${rect.width} / ${rect.height}`;
    if (width > 0) placeholder.style.setProperty("--ep-media-width", `${width}px`);

    const group = mediaGroup(image);
    const link = group.parentElement?.closest("a");
    (link && link.contains(group) ? link : group).insertAdjacentElement("afterend", placeholder);
    image._epPlaceholder = placeholder;
    image.addEventListener("load", () => {
      image.classList.remove("ep-media-failed");
      placeholder.hidden = true;
      description.textContent = image.alt ? `${labels.mediaDeferred}: ${image.alt}` : labels.mediaDeferred;
    });
    image.addEventListener("error", () => {
      image.classList.add("ep-media-failed");
      placeholder.hidden = false;
      description.textContent = labels.mediaFailed;
      load.textContent = labels.mediaRetry;
    });
  }

  function showDeferredImages() {
    for (const element of deferred) {
      if (!element.matches("img")) continue;
      addImagePlaceholder(element);
      if (!element.dataset.epMediaLoaded) element._epPlaceholder.hidden = false;
    }
  }

  for (const element of deferred) if (element.matches("img")) addImagePlaceholder(element);

  function restoreMedia(target = null) {
    const refresh = new Set();
    const targetGroup = target ? mediaGroup(target) : null;
    for (const element of deferred) {
      if (target && element !== target && (!targetGroup || !targetGroup.contains(element))) continue;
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
      } else if (element.matches("img")) {
        element.dataset.epMediaLoaded = "true";
      }
    }
    for (const media of refresh) media.load();
  }

  function createFullVersionLink() {
    const footer = document.querySelector(".ep-footer-inner") || document.querySelector(".ep-footer");
    const container = footer || document.querySelector(".ep-main") || document.body;
    if (container.querySelector("[data-ep-full-version]")) return;
    const link = document.createElement("a");
    link.className = "ep-data-saver-full-version";
    link.href = location.pathname + location.search + location.hash;
    link.dataset.epFullVersion = "";
    link.textContent = labels.loadFullVersion;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      preference = "normal";
      try { localStorage.setItem(key, preference); } catch {}
      location.reload();
    });
    container.append(link);
  }

  function applyMode(low) {
    document.documentElement.dataset.epDataSaver = low ? "low" : "normal";
    if (low) {
      showDeferredImages();
      createFullVersionLink();
    } else {
      restoreMedia();
      document.querySelector("[data-ep-full-version]")?.remove();
    }
  }

  applyMode(shouldSave());
  connection?.addEventListener?.("change", () => {
    if (preference === "auto") applyMode(shouldSave());
  });
})();
