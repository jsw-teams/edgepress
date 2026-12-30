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
    for (const update of dirty) update(now);
    dirty.clear();
    for (const clock of [...clocks]) if (!clock(now)) clocks.delete(clock);
    if (dirty.size || clocks.size) schedule();
  }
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
      const x = Number.isFinite(values.rotateX) ? 1 : 0, y = Number.isFinite(values.rotateY) ? 1 : 0;
      const z = Number.isFinite(values.rotateZ) || Number.isFinite(values.rotate) ? 1 : 0;
      const degrees = Number(values.rotate || 0) + Number(values.rotateX || 0) + Number(values.rotateY || 0) + Number(values.rotateZ || 0);
      target.style.rotate = `3 ${x} ${y} ${z} ${degrees}deg`;
    }
    if ([values.scale, values.scaleX, values.scaleY].some(Number.isFinite)) target.style.scale = `${values.scaleX ?? values.scale ?? 1} ${values.scaleY ?? values.scale ?? 1}`;
    if (Number.isFinite(values.blur)) {
      if (!baseFilters.has(target)) baseFilters.set(target, target.style.filter || "");
      const before = baseFilters.get(target);
      target.style.filter = `${before}${before ? " " : ""}blur(${values.blur}px)`;
    }
    if (Number.isFinite(values.clip)) target.style.clipPath = `inset(0 ${(1 - values.clip) * 100}% 0 0)`;
  }
  function makeTimeline(tracks, { duration = 1000, loop = false, onFrame = () => {} } = {}) {
    let progress = 0, direction = 1, playing = false, previous = 0;
    const clock = (now) => {
      if (!playing) return false;
      if (previous) progress += (now - previous) / Math.max(100, duration) * direction;
      previous = now;
      if (progress >= 1 || progress <= 0) {
        if (loop) progress = progress >= 1 ? 0 : 1;
        else { progress = clamp(progress); playing = false; }
      }
      onFrame(progress, tracks.map((track) => sample(track, progress)));
      return playing;
    };
    const seek = (value) => { progress = clamp(Number(value) || 0); previous = 0; onFrame(progress, tracks.map((track) => sample(track, progress))); return progress; };
    const api = {
      play() { if (reduced()) return seek(direction > 0 ? 1 : 0); playing = true; previous = 0; clocks.add(clock); schedule(); return api; },
      pause() { playing = false; clocks.delete(clock); previous = 0; return api; },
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
      try { config = JSON.parse(host.dataset.epExperience); } catch { continue; }
      if (!Array.isArray(config?.tracks) || !config.tracks.length) continue;
      let targets;
      try { targets = config.tracks.map((track) => [...document.querySelectorAll(track.target)]); } catch { continue; }
      if (targets.some((group) => !group.length)) continue;
      let progress = 0, paused = false, timeElapsed = 0, timePrevious = 0, timeDuration = 1000, media = null;
      const removers = [];
      const draw = (value) => {
        progress = clamp(value);
        config.tracks.forEach((track, index) => {
          const values = sample(track, progress);
          for (const target of targets[index]) apply(target, values);
        });
      };
      if (reduced()) { draw(1); continue; }
      let timeClock = null;
      const updateScroll = () => {
        if (paused || config.trigger !== "scroll") return;
        if (config.range === "document") draw(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
        else { const rect = host.getBoundingClientRect(); draw((innerHeight - rect.top) / (innerHeight + Math.max(1, rect.height))); }
      };
      if (config.trigger === "scroll") {
        scrollUpdates.add(updateScroll);
        if (!scrollListening) { addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); scrollListening = true; }
        updateScroll();
      } else if (config.trigger === "view") {
        const observer = new IntersectionObserver((entries) => entries.forEach((entry) => { if (entry.target === host && !paused) draw(entry.isIntersecting ? 1 : 0); }), { threshold: .18 });
        observer.observe(host); removers.push(() => observer.disconnect());
      } else if (config.trigger === "media") {
        try { media = document.querySelector(config.media); } catch { continue; }
        if (!(media instanceof HTMLMediaElement)) continue;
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
        timeClock = clock;
        if (reduced()) draw(1); else { clocks.add(clock); schedule(); }
        removers.push(() => clocks.delete(clock));
      } else {
        let source;
        try { source = document.querySelector(config.source); } catch { continue; }
        if (!source) continue;
        const pointer = (event) => { if (!paused) { const rect = source.getBoundingClientRect(); draw((event.clientX - rect.left) / Math.max(1, rect.width)); } };
        const click = () => { if (!paused) draw(progress < .5 ? 1 : 0); };
        const enter = () => !paused && draw(1), leave = () => !paused && draw(0);
        if (config.trigger === "pointer") { source.addEventListener("pointermove", pointer, { passive: true }); removers.push(() => source.removeEventListener("pointermove", pointer)); }
        if (config.trigger === "click") { source.addEventListener("click", click); removers.push(() => source.removeEventListener("click", click)); }
        if (config.trigger === "hover") { source.addEventListener("pointerenter", enter); source.addEventListener("pointerleave", leave); removers.push(() => { source.removeEventListener("pointerenter", enter); source.removeEventListener("pointerleave", leave); }); }
        draw(0);
      }
      const control = host.querySelector("[data-ep-motion-toggle]");
      if (control) {
        const updateLabel = () => {
          const zh = /^zh/i.test(document.documentElement.lang || "");
          control.textContent = paused ? (zh ? "恢复动态" : "Resume motion") : (zh ? "暂停动态" : "Pause motion");
          control.setAttribute("aria-pressed", String(paused));
        };
        const toggle = () => {
          paused = !paused;
          if (config.trigger === "time" && timeClock) {
            timePrevious = 0;
            if (paused) clocks.delete(timeClock);
            else { clocks.add(timeClock); schedule(); }
          }
          if (!paused && config.trigger === "scroll") { dirty.add(updateScroll); schedule(); }
          updateLabel();
        };
        control.hidden = false; control.addEventListener("click", toggle); removers.push(() => control.removeEventListener("click", toggle)); updateLabel();
      }
      instances.push(() => { scrollUpdates.delete(updateScroll); removers.forEach((remove) => remove()); });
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
  function mountCanvases(root = document) {
    const mounted = [];
    const language = document.documentElement.lang || "en";
    const labels = /^zh/i.test(language)
      ? { zoomOut: "缩小空间", zoomIn: "放大空间", reset: "重置视图", region: "可探索内容画布" }
      : { zoomOut: "Zoom out", zoomIn: "Zoom in", reset: "Reset view", region: "Explorable content canvas" };
    for (const host of root.querySelectorAll?.(".ep-layout--infinite-canvas") || []) {
      if (host.dataset.epCanvasReady) continue;
      const world = host.querySelector(".ep-block__slot--body");
      if (!world) continue;
      host.dataset.epCanvasReady = "true";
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
      zoomOut.addEventListener("click", () => zoom(.86));
      zoomIn.addEventListener("click", () => zoom(1.16));
      reset.addEventListener("click", () => { x = y = 0; scale = 1; draw(); });
      host.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest("a,button,input,select,textarea,summary,[contenteditable=true]")) return;
        drag = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, x, y };
        host.setPointerCapture?.(event.pointerId);
      });
      host.addEventListener("pointermove", (event) => {
        if (!drag || drag.id !== event.pointerId) return;
        x = clamp(drag.x + event.clientX - drag.clientX, -4000, 4000);
        y = clamp(drag.y + event.clientY - drag.clientY, -4000, 4000);
        draw();
      });
      const stop = (event) => { if (!drag || (event && drag.id !== event.pointerId)) return; drag = null; };
      host.addEventListener("pointerup", stop); host.addEventListener("pointercancel", stop); host.addEventListener("lostpointercapture", stop);
      host.addEventListener("wheel", (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault(); zoom(event.deltaY < 0 ? 1.06 : .94);
      }, { passive: false });
      host.addEventListener("keydown", (event) => {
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
      mounted.push(() => { delete host.dataset.epCanvasReady; controls.remove(); });
    }
    return () => mounted.forEach((dispose) => dispose());
  }
  const start = () => { mount(document); mountCanvases(document); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
  Object.defineProperty(window, "EdgePressExperience", { configurable: true, value: Object.freeze({ sample, timeline: makeTimeline, mount, mountCanvases, flip }) });
})();
