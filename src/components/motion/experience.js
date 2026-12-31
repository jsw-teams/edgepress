(() => {
  if (typeof window === "undefined") return;
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement?.dataset.epDataSaver === "low";
  let frameId = 0;
  const dirty = new Set();
  const clocks = new Set();
  const schedule = () => { if (!frameId) frameId = requestAnimationFrame(tick); };
  function tick(now) {
    frameId = 0;
    if (document.hidden) { for (const clock of clocks) clock.suspend?.(); return; }
    for (const update of dirty) update(now);
    dirty.clear();
    for (const clock of [...clocks]) if (!clock(now)) clocks.delete(clock);
    if (dirty.size || clocks.size) schedule();
  }
  const visibilityChange = () => {
    if (document.hidden) {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      for (const clock of clocks) clock.suspend?.();
    } else if (dirty.size || clocks.size) schedule();
  };
  document.addEventListener("visibilitychange", visibilityChange);
  const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reducedChange = () => {
    if (!motionPreference?.matches) return;
    for (const clock of [...clocks]) clock.reduce?.();
    if (!clocks.size && frameId) { cancelAnimationFrame(frameId); frameId = 0; }
  };
  motionPreference?.addEventListener?.("change", reducedChange);
  motionPreference?.addListener?.(reducedChange);
  const ease = (name, x) => name === "ease-in" ? x * x : name === "ease-out" ? 1 - (1 - x) ** 2 : name === "ease-in-out" ? x < .5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2 : name === "ease" ? x * x * (3 - 2 * x) : x;
  function sample(track, progress) {
    const p = clamp(progress);
    const properties = new Set(track.keyframes.flatMap((keyframe) => Object.keys(keyframe).filter((key) => key !== "at")));
    const values = {};
    for (const property of properties) {
      const points = track.keyframes.filter((keyframe) => Number.isFinite(keyframe[property]));
      if (p <= points[0].at) { values[property] = points[0][property]; continue; }
      if (p >= points.at(-1).at) { values[property] = points.at(-1)[property]; continue; }
      const index = points.findIndex((point) => point.at >= p);
      const left = points[index - 1], right = points[index];
      const amount = ease(track.easing, (p - left.at) / (right.at - left.at));
      values[property] = left[property] + (right[property] - left[property]) * amount;
    }
    return values;
  }
  const baseFilters = new WeakMap();
  function apply(target, values) {
    if (Number.isFinite(values.opacity)) target.style.opacity = String(values.opacity);
    if ([values.x, values.y, values.z].some(Number.isFinite)) target.style.translate = `${values.x || 0}px ${values.y || 0}px ${values.z || 0}px`;
    if ([values.rotate, values.rotateX, values.rotateY, values.rotateZ].some(Number.isFinite)) {
      const radians = Math.PI / 360;
      const sx = Math.sin(Number(values.rotateX || 0) * radians), cx = Math.cos(Number(values.rotateX || 0) * radians);
      const sy = Math.sin(Number(values.rotateY || 0) * radians), cy = Math.cos(Number(values.rotateY || 0) * radians);
      const sz = Math.sin((Number(values.rotateZ || 0) + Number(values.rotate || 0)) * radians), cz = Math.cos((Number(values.rotateZ || 0) + Number(values.rotate || 0)) * radians);
      // Compose Z·Y·X into the valid axis-angle grammar for CSS's rotate property.
      const qx = cz * cy * sx - sz * sy * cx;
      const qy = cz * sy * cx + sz * cy * sx;
      const qz = sz * cy * cx - cz * sy * sx;
      const qw = cz * cy * cx + sz * sy * sx;
      const angle = 2 * Math.acos(Math.max(-1, Math.min(1, qw)));
      const length = Math.hypot(qx, qy, qz);
      target.style.rotate = length < 1e-7 ? "none" : `${qx / length} ${qy / length} ${qz / length} ${angle}rad`;
    }
    if ([values.scale, values.scaleX, values.scaleY].some(Number.isFinite)) target.style.scale = `${values.scaleX ?? values.scale ?? 1} ${values.scaleY ?? values.scale ?? 1}`;
    if (Number.isFinite(values.blur)) {
      if (!baseFilters.has(target)) baseFilters.set(target, target.style.filter || "");
      const before = baseFilters.get(target);
      target.style.filter = `${before}${before ? " " : ""}blur(${values.blur}px)`;
    }
    if (Number.isFinite(values.clip)) target.style.clipPath = `inset(0 ${(1 - values.clip) * 100}% 0 0)`;
    if (Number.isFinite(values.fontSize)) target.style.fontSize = `${values.fontSize}px`;
    if (Number.isFinite(values.fontWeight)) target.style.fontWeight = String(Math.round(values.fontWeight));
    if (Number.isFinite(values.letterSpacing)) target.style.letterSpacing = `${values.letterSpacing}px`;
  }
  function makeTimeline(tracks, { duration = 1000, loop = false, onFrame = () => {} } = {}) {
    let progress = 0, direction = 1, playing = false, previous = null;
    const clock = (now) => {
      if (!playing) return false;
      if (previous !== null) progress += Math.max(0, now - previous) / Math.max(100, duration) * direction;
      previous = now;
      const reachedEnd = direction > 0 ? progress >= 1 : progress <= 0;
      if (reachedEnd) {
        if (loop) progress = direction > 0 ? 0 : 1;
        else { progress = clamp(progress); playing = false; }
      }
      onFrame(progress, tracks.map((track) => sample(track, progress)));
      return playing;
    };
    clock.suspend = () => { previous = null; };
    clock.reduce = () => { playing = false; progress = 0; previous = null; clocks.delete(clock); onFrame(0, tracks.map((track) => sample(track, 0))); };
    const seek = (value) => { progress = clamp(Number(value) || 0); previous = null; onFrame(progress, tracks.map((track) => sample(track, progress))); return progress; };
    const api = {
      play() {
        if (reduced()) return seek(0);
        if (progress >= 1 && direction > 0) progress = 0;
        else if (progress <= 0 && direction < 0) progress = 1;
        playing = true; previous = null; clocks.add(clock); schedule(); return api;
      },
      pause() { playing = false; clocks.delete(clock); previous = null; return api; },
      reverse() { direction *= -1; return api.play(); },
      seek,
      cancel() { api.pause(); return seek(0); },
      get progress() { return progress; },
      get playing() { return playing; }
    };
    return Object.freeze(api);
  }
  function mount(root = document) {
    const instances = [];
    const scrollUpdates = new Set();
    const onScroll = () => { for (const update of scrollUpdates) dirty.add(update); if (scrollUpdates.size) schedule(); };
    let scrollListening = false;
    for (const host of root.querySelectorAll?.("[data-ep-experience]") || []) {
      let config;
      const diagnose = (message, code) => {
        host.dataset.epExperienceError = code;
        const feedback = document.createElement("span"); feedback.className = "ep-experience-error"; feedback.setAttribute("role", "status"); feedback.textContent = message; host.append(feedback);
      };
      try { config = JSON.parse(host.dataset.epExperience); } catch { diagnose("Motion settings could not be read.", "invalid-config"); continue; }
      if (!Array.isArray(config?.tracks) || !config.tracks.length) { diagnose("Motion settings do not include any tracks.", "missing-tracks"); continue; }
      let targets;
      try { targets = config.tracks.map((track) => [...document.querySelectorAll(track.target)]); } catch { diagnose("A motion target selector is invalid.", "invalid-target"); continue; }
      if (targets.some((group) => !group.length)) { diagnose("A motion target was not found on this page.", "missing-target"); continue; }
      const originalStyles = new Map(targets.flat().map((target) => [target, Object.fromEntries(["opacity", "translate", "rotate", "scale", "filter", "clipPath", "fontSize", "fontWeight", "letterSpacing"].map((property) => [property, target.style[property]]))]));
      const restoreStyles = () => originalStyles.forEach((values, target) => Object.entries(values).forEach(([property, value]) => { target.style[property] = value || ""; }));
      let progress = 0, paused = false, timeElapsed = 0, timePrevious = 0, timeDuration = 1000, media = null;
      const removers = [];
      const draw = (value) => {
        progress = clamp(value);
        config.tracks.forEach((track, index) => {
          const values = sample(track, progress);
          for (const target of targets[index]) apply(target, values);
        });
      };
      if (reduced()) { draw(0); instances.push(restoreStyles); continue; }
      let timeClock = null;
      const updateScroll = () => {
        if (paused || !["scroll", "view"].includes(config.trigger)) return;
        if (config.trigger === "scroll" && config.range === "document") draw(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
        else {
          let anchor = host.previousElementSibling || host.parentElement || host;
          if (config.anchor) { try { anchor = document.querySelector(config.anchor); } catch { anchor = null; } }
          if (!anchor) { diagnose("The motion chapter anchor was not found.", "missing-anchor"); return; }
          const rect = anchor.getBoundingClientRect();
          draw((innerHeight - rect.top) / (innerHeight + Math.max(1, rect.height)));
        }
      };
      if (["scroll", "view"].includes(config.trigger)) {
        scrollUpdates.add(updateScroll);
        if (!scrollListening) { addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); scrollListening = true; }
        updateScroll();
      } else if (config.trigger === "media") {
        try { media = document.querySelector(config.media); } catch { diagnose("The media selector is invalid.", "invalid-media"); continue; }
        if (!(media instanceof HTMLMediaElement)) { diagnose("The declared media element was not found.", "missing-media"); continue; }
        const sync = () => { if (!paused && Number.isFinite(media.duration) && media.duration > 0) draw(media.currentTime / media.duration); };
        for (const type of ["loadedmetadata", "timeupdate", "seeked", "play", "pause", "ended"]) media.addEventListener(type, sync);
        removers.push(() => ["loadedmetadata", "timeupdate", "seeked", "play", "pause", "ended"].forEach((type) => media.removeEventListener(type, sync)));
        sync();
      } else if (config.trigger === "time") {
        timeDuration = Math.max(100, Number(config.duration) || 1000);
        const clock = (now) => {
          if (paused) return false;
          if (timePrevious) timeElapsed += now - timePrevious;
          timePrevious = now;
          const next = clamp(timeElapsed / timeDuration);
          draw(next);
          if (next >= 1 && !config.loop) { timePrevious = 0; return false; }
          if (next >= 1) { timeElapsed = 0; timePrevious = now; }
          return true;
        };
        clock.suspend = () => { timePrevious = 0; };
        clock.reduce = () => { paused = true; timeElapsed = 0; timePrevious = 0; draw(0); clocks.delete(clock); };
        timeClock = clock;
        if (reduced()) { paused = true; draw(0); } else { clocks.add(clock); schedule(); }
        removers.push(() => clocks.delete(clock));
      } else {
        let source;
        try { source = document.querySelector(config.source); } catch { diagnose("The interaction source selector is invalid.", "invalid-source"); continue; }
        if (!source) { diagnose("The interaction source was not found.", "missing-source"); continue; }
        let pointerX = .5, pointerY = .5;
        const pointer = (event) => {
          if (paused) return;
          const rect = source.getBoundingClientRect();
          pointerX = clamp((event.clientX - rect.left) / Math.max(1, rect.width));
          pointerY = clamp((event.clientY - rect.top) / Math.max(1, rect.height));
          progress = pointerX;
          config.tracks.forEach((track, index) => {
            const horizontal = sample(track, pointerX), vertical = sample(track, pointerY);
            if (track.keyframes.some((frame) => Number.isFinite(frame.y))) horizontal.y = vertical.y;
            for (const target of targets[index]) apply(target, horizontal);
          });
        };
        const click = () => { if (!paused) draw(progress < .5 ? 1 : 0); };
        const enter = () => !paused && draw(1), leave = () => !paused && draw(0);
        if (config.trigger === "pointer") {
          source.addEventListener("pointermove", pointer, { passive: true });
          const key = (event) => {
            const amount = event.shiftKey ? .2 : .05;
            if (event.key === "ArrowLeft") pointerX -= amount; else if (event.key === "ArrowRight") pointerX += amount;
            else if (event.key === "ArrowUp") pointerY -= amount; else if (event.key === "ArrowDown") pointerY += amount; else return;
            event.preventDefault(); pointer({ clientX: source.getBoundingClientRect().left + clamp(pointerX) * source.getBoundingClientRect().width, clientY: source.getBoundingClientRect().top + clamp(pointerY) * source.getBoundingClientRect().height });
          };
          const addTabStop = !source.hasAttribute("tabindex") && !/^(?:input|button|select|textarea|a)$/i.test(source.localName);
          if (addTabStop) source.tabIndex = 0;
          source.addEventListener("keydown", key);
          removers.push(() => { source.removeEventListener("pointermove", pointer); source.removeEventListener("keydown", key); if (addTabStop) source.removeAttribute("tabindex"); });
        }
        if (config.trigger === "click") { source.addEventListener("click", click); removers.push(() => source.removeEventListener("click", click)); }
        if (config.trigger === "hover") { source.addEventListener("pointerenter", enter); source.addEventListener("pointerleave", leave); source.addEventListener("focus", enter); source.addEventListener("blur", leave); removers.push(() => { source.removeEventListener("pointerenter", enter); source.removeEventListener("pointerleave", leave); source.removeEventListener("focus", enter); source.removeEventListener("blur", leave); }); }
        draw(0);
      }
      instances.push(() => { scrollUpdates.delete(updateScroll); removers.forEach((remove) => remove()); restoreStyles(); });
    }
    if (scrollListening) instances.push(() => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); scrollUpdates.clear(); });
    return () => instances.forEach((dispose) => dispose());
  }
  async function flip(elements, update, { duration = 360, easing: timing = "ease" } = {}) {
    const targets = [...(elements || [])], boxes = new Map(targets.map((element) => [element, element.getBoundingClientRect()]));
    await update?.();
    if (reduced() || !Element.prototype.animate) return;
    const active = targets.flatMap((element) => {
      const before = boxes.get(element), after = element.getBoundingClientRect();
      if (!before || !after.width || !after.height) return [];
      return [element.animate([
        { transformOrigin: "top left", transform: `translate(${before.left - after.left}px,${before.top - after.top}px) scale(${before.width / after.width},${before.height / after.height})` },
        { transformOrigin: "top left", transform: "none" }
      ], { duration: clamp(Number(duration) || 360, 1, 4000), easing: timing, fill: "both" })];
    });
    await Promise.all(active.map((animation) => animation.finished.catch(() => undefined)));
    active.forEach((animation) => animation.cancel());
  }
  function mountOrbitals(root = document) {
    const mounted = [];
    for (const host of root.querySelectorAll?.(".ep-layout--orbital") || []) {
      const world = host.querySelector(":scope > .ep-block__slot--items, :scope > .ep-block__slot--body");
      if (!world || world.dataset.epOrbitReady) continue;
      const nodes = [...world.children].filter((node) => node.matches?.(".ep-block--entry"));
      if (!nodes.length) continue;
      world.dataset.epOrbitReady = "true";
      world.setAttribute("role", "list");
      const place = () => {
        const bounds = world.getBoundingClientRect();
        const radius = Math.max(0, Math.min(bounds.width, bounds.height) * (nodes.length < 4 ? .24 : .34));
        nodes.forEach((node, index) => {
          node.setAttribute("role", "listitem");
          const orbitalIndex = Math.max(0, index - 1), orbitalCount = Math.max(1, nodes.length - 1);
          node.style.setProperty("--ep-orbit-angle", `${(orbitalIndex / orbitalCount) * 360 - 90}deg`);
          node.style.setProperty("--ep-orbit-radius", `${index === 0 ? 0 : radius}px`);
        });
      };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
      observer?.observe(world); place();
      mounted.push(() => { observer?.disconnect(); delete world.dataset.epOrbitReady; nodes.forEach((node) => { node.removeAttribute("role"); node.style.removeProperty("--ep-orbit-angle"); node.style.removeProperty("--ep-orbit-radius"); }); });
    }
    return () => mounted.forEach((dispose) => dispose());
  }
  function mountKnowledgeNetworks(root = document) {
    const mounted = [];
    const zh = /^zh/i.test(document.documentElement.lang || "");
    for (const host of root.querySelectorAll?.(".ep-layout--knowledge-network") || []) {
      const world = host.querySelector(":scope > .ep-block__slot--items, :scope > .ep-block__slot--body");
      if (!world || world.dataset.epNetworkReady) continue;
      const nodes = [...world.children].filter((node) => node.matches?.(".ep-block--entry"));
      if (nodes.length < 2) continue;
      world.dataset.epNetworkReady = "true";
      const previousNodes = nodes.map((node) => ({ node, hidden: node.hidden, role: node.getAttribute("role"), id: node.getAttribute("data-ep-id") }));
      const controls = document.createElement("div");
      controls.className = "ep-network-filters";
      controls.setAttribute("role", "group");
      controls.setAttribute("aria-label", zh ? "按主题筛选知识节点" : "Filter knowledge nodes by topic");
      const tags = [...new Set(nodes.flatMap((node) => [...node.querySelectorAll(".ep-block__tags .ep-badge")].map((tag) => tag.textContent.trim()).filter(Boolean)))];
      const selected = new Set();
      const filterButtons = tags.length > 1 ? [zh ? "全部" : "All", ...tags].map((tag, index) => {
        const button = document.createElement("button"); button.type = "button"; button.textContent = tag;
        button.setAttribute("aria-pressed", String(index === 0));
        button.addEventListener("click", () => {
          if (index === 0) selected.clear(); else selected.has(tag) ? selected.delete(tag) : selected.add(tag);
          filterButtons.forEach((item, itemIndex) => item.setAttribute("aria-pressed", String(itemIndex === 0 ? selected.size === 0 : selected.has(item.textContent))));
          nodes.forEach((node) => { const own = [...node.querySelectorAll(".ep-block__tags .ep-badge")].map((item) => item.textContent.trim()); node.hidden = selected.size > 0 && !own.some((value) => selected.has(value)); });
          drawEdges();
        });
        controls.append(button); return button;
      }) : [];
      const edges = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      edges.classList.add("ep-network-edges"); edges.setAttribute("aria-hidden", "true");
      world.prepend(edges);
      const ids = new Map(nodes.map((node, index) => [node.dataset.epId || (node.dataset.epId = `ep-network-node-${index + 1}`), node]));
      const drawEdges = () => {
        const bounds = world.getBoundingClientRect();
        edges.setAttribute("viewBox", `0 0 ${Math.max(1, bounds.width)} ${Math.max(1, bounds.height)}`);
        edges.replaceChildren();
        for (const node of nodes) {
          if (node.hidden) continue;
          const sourceId = node.dataset.epId;
          for (const targetId of (node.dataset.epRelated || "").split(/\s+/).filter(Boolean)) {
            const target = ids.get(targetId);
            if (!target || target.hidden || sourceId.localeCompare(targetId) >= 0) continue;
            const a = node.getBoundingClientRect(), b = target.getBoundingClientRect();
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", String(a.left + a.width / 2 - bounds.left)); line.setAttribute("y1", String(a.top + a.height / 2 - bounds.top));
            line.setAttribute("x2", String(b.left + b.width / 2 - bounds.left)); line.setAttribute("y2", String(b.top + b.height / 2 - bounds.top));
            edges.append(line);
          }
        }
      };
      const place = () => {
        const bounds = world.getBoundingClientRect(), radiusX = Math.max(160, bounds.width * .34), radiusY = Math.max(130, Math.min(bounds.height * .36, 260));
        nodes.forEach((node, index) => {
          const angle = -Math.PI / 2 + index * Math.PI * (3 - Math.sqrt(5));
          node.style.setProperty("--ep-network-x", `${50 + Math.cos(angle) * radiusX / Math.max(1, bounds.width) * 100}%`);
          node.style.setProperty("--ep-network-y", `${50 + Math.sin(angle) * radiusY / Math.max(1, bounds.height) * 100}%`);
        });
        drawEdges();
      };
      world.prepend(controls);
      host.classList.add("ep-network-ready");
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
      observer?.observe(world); place();
      mounted.push(() => { observer?.disconnect(); controls.remove(); edges.remove(); host.classList.remove("ep-network-ready"); delete world.dataset.epNetworkReady; previousNodes.forEach(({ node, hidden, role, id }) => { node.hidden = hidden; if (role === null) node.removeAttribute("role"); else node.setAttribute("role", role); if (id === null) node.removeAttribute("data-ep-id"); else node.setAttribute("data-ep-id", id); node.style.removeProperty("--ep-network-x"); node.style.removeProperty("--ep-network-y"); }); });
    }
    return () => mounted.forEach((dispose) => dispose());
  }
  function mountCanvases(root = document) {
    const mounted = [];
    const language = document.documentElement.lang || "en";
    const labels = /^zh/i.test(language)
      ? { zoomOut: "缩小空间", zoomIn: "放大空间", reset: "重置视图", region: "可探索内容画布" }
      : { zoomOut: "Zoom out", zoomIn: "Zoom in", reset: "Reset view", region: "Explorable content canvas" };
    for (const host of root.querySelectorAll?.(".ep-layout--infinite-canvas") || []) {
      // Layouts may be nested (for example, a page section wrapping a collection).
      // Only the innermost layout owns the objects and pan/zoom controls.
      if (host.querySelector(":scope .ep-layout--infinite-canvas")) continue;
      if (host.dataset.epCanvasReady) continue;
      const world = host.querySelector(":scope > .ep-block__slot--items, :scope > .ep-block__slot--body");
      if (!world) continue;
      host.dataset.epCanvasReady = "true";
      const nodes = [...world.children].filter((node) => node.matches?.(".ep-block--entry"));
      const seeded = nodes.map((node, index) => {
        const originalX = node.style.getPropertyValue("--ep-item-x"), originalY = node.style.getPropertyValue("--ep-item-y");
        const angle = index * Math.PI * (3 - Math.sqrt(5));
        const radius = 85 + Math.sqrt(index) * 94;
        if (!node.style.getPropertyValue("--ep-item-x")) node.style.setProperty("--ep-item-x", `${Math.cos(angle) * radius}px`);
        if (!node.style.getPropertyValue("--ep-item-y")) node.style.setProperty("--ep-item-y", `${Math.sin(angle) * radius}px`);
        return { node, originalX, originalY };
      });
      const originalTabIndex = host.getAttribute("tabindex"), originalLabel = host.getAttribute("aria-label"), originalTransform = world.style.transform;
      host.tabIndex = host.tabIndex < 0 ? 0 : host.tabIndex;
      host.setAttribute("aria-label", host.getAttribute("aria-label") || labels.region);
      const controls = document.createElement("div");
      controls.className = "ep-canvas-controls";
      controls.setAttribute("role", "group");
      controls.setAttribute("aria-label", labels.region);
      const makeButton = (label, text) => {
        const item = document.createElement("button"); item.type = "button"; item.className = "ep-canvas-control";
        item.setAttribute("aria-label", label); item.textContent = text; return item;
      };
      const zoomOut = makeButton(labels.zoomOut, "−"), zoomIn = makeButton(labels.zoomIn, "+"), reset = makeButton(labels.reset, /^zh/i.test(language) ? "复位" : "Reset");
      controls.append(zoomOut, zoomIn, reset);
      host.insertBefore(controls, world);
      let x = 0, y = 0, scale = 1, drag = null;
      const removers = [];
      const listen = (target, type, handler, options) => { target.addEventListener(type, handler, options); removers.push(() => target.removeEventListener(type, handler, options)); };
      const key = `ep-canvas:${location.pathname}:${host.id || [...host.parentElement?.children || []].indexOf(host)}`;
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) || "null");
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && Number.isFinite(saved.scale)) {
          x = clamp(saved.x, -4000, 4000); y = clamp(saved.y, -4000, 4000); scale = clamp(saved.scale, .55, 2.4);
        }
      } catch {}
      const draw = () => {
        world.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
        host.dataset.epZoom = scale.toFixed(2);
        try { sessionStorage.setItem(key, JSON.stringify({ x, y, scale })); } catch {}
      };
      const zoom = (factor) => { scale = clamp(scale * factor, .55, 2.4); draw(); };
      listen(zoomOut, "click", () => zoom(.86));
      listen(zoomIn, "click", () => zoom(1.16));
      listen(reset, "click", () => { x = y = 0; scale = 1; draw(); });
      const pointerDown = (event) => {
        if (event.button !== 0 || event.target.closest("a,button,input,select,textarea,summary,[contenteditable=true]")) return;
        drag = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, x, y };
        host.setPointerCapture?.(event.pointerId);
      };
      listen(host, "pointerdown", pointerDown);
      listen(host, "pointermove", (event) => {
        if (!drag || drag.id !== event.pointerId) return;
        x = clamp(drag.x + event.clientX - drag.clientX, -4000, 4000);
        y = clamp(drag.y + event.clientY - drag.clientY, -4000, 4000);
        draw();
      });
      const stop = (event) => { if (!drag || (event && drag.id !== event.pointerId)) return; drag = null; };
      listen(host, "pointerup", stop); listen(host, "pointercancel", stop); listen(host, "lostpointercapture", stop);
      listen(host, "wheel", (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault(); zoom(event.deltaY < 0 ? 1.06 : .94);
      }, { passive: false });
      listen(host, "keydown", (event) => {
        if (event.target !== host) return;
        if (event.key === "Home") { event.preventDefault(); x = y = 0; scale = 1; draw(); }
        else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoom(1.16); }
        else if (event.key === "-") { event.preventDefault(); zoom(.86); }
        else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault(); x += event.key === "ArrowLeft" ? 40 : event.key === "ArrowRight" ? -40 : 0;
          y += event.key === "ArrowUp" ? 40 : event.key === "ArrowDown" ? -40 : 0; draw();
        }
      });
      draw();
      mounted.push(() => {
        removers.forEach((remove) => remove()); delete host.dataset.epCanvasReady; delete host.dataset.epZoom; controls.remove(); world.style.transform = originalTransform;
        if (originalTabIndex === null) host.removeAttribute("tabindex"); else host.setAttribute("tabindex", originalTabIndex);
        if (originalLabel === null) host.removeAttribute("aria-label"); else host.setAttribute("aria-label", originalLabel);
        seeded.forEach(({ node, originalX, originalY }) => { if (originalX) node.style.setProperty("--ep-item-x", originalX); else node.style.removeProperty("--ep-item-x"); if (originalY) node.style.setProperty("--ep-item-y", originalY); else node.style.removeProperty("--ep-item-y"); });
      });
    }
    return () => mounted.forEach((dispose) => dispose());
  }
  function mountGenerativeFields(root = document) {
    const cleanups = [];
    for (const field of root.querySelectorAll?.(".ep-generative-field") || []) {
      if (field.dataset.epGeneratorReady) continue;
      field.dataset.epGeneratorReady = "true";
      const original = [...field.children];
      const canvas = document.createElement("div");
      canvas.className = "ep-generative-field__canvas";
      canvas.setAttribute("role", "img");
      const status = document.createElement("p");
      status.className = "ep-generative-field__status";
      status.setAttribute("aria-live", "polite");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ep-generative-field__regenerate";
      button.textContent = /^zh/i.test(document.documentElement.lang) ? "生成另一构图" : "Generate another composition";
      button.setAttribute("aria-label", button.textContent);
      field.append(canvas, button, status);
      let seed = 7;
      const draw = () => {
        canvas.replaceChildren();
        const count = 22;
        const fragment = document.createDocumentFragment();
        for (let index = 0; index < count; index += 1) {
          const value = (index * 37 + seed * 19 + 11) % 101;
          const node = document.createElement("span");
          node.className = `ep-generative-field__shape ep-generative-field__shape--${index % 3}`;
          node.style.setProperty("--shape-x", `${5 + ((index * 31 + seed * 7) % 90)}%`);
          node.style.setProperty("--shape-y", `${6 + ((index * 47 + seed * 11) % 82)}%`);
          node.style.setProperty("--shape-size", `${24 + value * .82}px`);
          node.style.setProperty("--shape-angle", `${(index * 29 + seed * 13) % 180}deg`);
          node.style.setProperty("--shape-tone", String(index % 3));
          node.setAttribute("aria-hidden", "true");
          fragment.append(node);
        }
        canvas.append(fragment);
        canvas.setAttribute("aria-label", /^zh/i.test(document.documentElement.lang)
          ? `程序生成几何构图，种子 ${seed}，包含 ${count} 个形状。`
          : `Procedural geometric composition, seed ${seed}, ${count} shapes.`);
        status.textContent = /^zh/i.test(document.documentElement.lang) ? `构图种子：${seed}` : `Composition seed: ${seed}`;
        field.dataset.epSeed = String(seed);
      };
      const regenerate = () => { seed = seed >= 19 ? 1 : seed + 1; draw(); };
      button.addEventListener("click", regenerate);
      draw();
      cleanups.push(() => { button.removeEventListener("click", regenerate); canvas.remove(); button.remove(); status.remove(); delete field.dataset.epGeneratorReady; delete field.dataset.epSeed; });
    }
    return () => cleanups.forEach((cleanup) => cleanup());
  }
  let disposePage = () => {};
  const start = () => {
    disposePage();
    const disposers = [mount(document), mountCanvases(document), mountOrbitals(document), mountKnowledgeNetworks(document), mountGenerativeFields(document)];
    disposePage = () => { for (const dispose of disposers.reverse()) dispose?.(); };
  };
  const stop = () => {
    disposePage(); disposePage = () => {};
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0; dirty.clear(); clocks.clear();
  };
  addEventListener("pagehide", stop);
  addEventListener("pageshow", start);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
  Object.defineProperty(window, "EdgePressExperience", { configurable: true, value: Object.freeze({ sample, timeline: makeTimeline, mount, mountCanvases, mountOrbitals, mountKnowledgeNetworks, mountGenerativeFields, flip }) });
})();
