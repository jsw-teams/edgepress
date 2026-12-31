/**
 * EdgePress Unified Client Core (window.EdgePress)
 * Provides component lifecycle (register/mount/dispose), reactive state, EventBus,
 * shared media mutex, and accessibility helpers with zero external dependencies.
 */
(() => {
  if (window.EdgePress && window.EdgePress.__version === 2) return;
  const listeners = new Map();
  const state = Object.create(null);
  const registry = new Map();
  const mounted = new WeakMap(); // Element -> Map<name, disposeFn>

  function on(event, handler) {
    if (typeof handler !== "function") return () => {};
    let set = listeners.get(event);
    if (!set) { set = new Set(); listeners.set(event, set); }
    set.add(handler);
    return () => { set.delete(handler); };
  }

  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set || !set.size) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch {}
    }
  }

  function setState(key, value) {
    const prev = state[key];
    if (Object.is(prev, value)) return;
    state[key] = value;
    emit(`state:${key}`, { key, value, prev });
    emit("state", { key, value, prev });
  }

  function getState(key, fallback) {
    return Object.prototype.hasOwnProperty.call(state, key) ? state[key] : fallback;
  }

  function announce(message) {
    const text = String(message || "").trim();
    if (!text) return;
    let region = document.getElementById("ep-sr-announcer");
    if (!region && document.body) {
      region = document.createElement("div");
      region.id = "ep-sr-announcer";
      region.className = "ep-sr-only";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      region.setAttribute("aria-atomic", "true");
      document.body.append(region);
    }
    if (!region) return;
    region.textContent = "";
    requestAnimationFrame(() => { region.textContent = text; });
  }

  function mountElement(name, el, factory) {
    let map = mounted.get(el);
    if (!map) { map = new Map(); mounted.set(el, map); }
    if (map.has(name)) return;
    let cleanup = null;
    try { cleanup = factory(el, api); } catch {}
    map.set(name, typeof cleanup === "function" ? cleanup : () => {});
  }

  function disposeElement(el) {
    const map = mounted.get(el);
    if (map) {
      for (const cleanup of map.values()) {
        try { cleanup(); } catch {}
      }
      mounted.delete(el);
    }
    if (el && el.querySelectorAll) {
      for (const child of el.querySelectorAll("*")) {
        const childMap = mounted.get(child);
        if (childMap) {
          for (const cleanup of childMap.values()) {
            try { cleanup(); } catch {}
          }
          mounted.delete(child);
        }
      }
    }
  }

  function scan(root = document) {
    if (!root || !root.querySelectorAll) return;
    for (const [name, { selector, factory }] of registry.entries()) {
      if (root !== document && root.matches?.(selector)) mountElement(name, root, factory);
      for (const el of root.querySelectorAll(selector)) mountElement(name, el, factory);
    }
  }

  function register(name, selector, factory) {
    if (!name || !selector || typeof factory !== "function") return;
    registry.set(name, { selector, factory });
    if (document.readyState !== "loading") scan(document);
  }

  function locale() {
    const lang = String(document.documentElement?.lang || "en").toLowerCase();
    if (/zh-(tw|hk|mo|hant)/.test(lang)) return "zh-TW";
    if (lang.startsWith("zh")) return "zh-CN";
    if (lang.startsWith("ja")) return "ja";
    return "en";
  }

  function reducedMotion() {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  }

  /**
   * Direct-manipulation accessible hairline scrubber (`role="slider"`).
   * Zero native `<input type="range">` dependencies.
   */
  function createScrubber(options = {}) {
    let min = Number.isFinite(options.min) ? options.min : 0;
    let max = Number.isFinite(options.max) ? options.max : 100;
    let step = Number.isFinite(options.step) && options.step > 0 ? options.step : 0.1;
    let val = Number.isFinite(options.value) ? options.value : min;
    let disabled = Boolean(options.disabled);
    const el = document.createElement("div");
    el.className = options.className ? `ep-scrubber ${options.className}` : "ep-scrubber";
    el.setAttribute("role", "slider");
    el.setAttribute("tabindex", disabled ? "-1" : "0");
    if (options.label) el.setAttribute("aria-label", options.label);
    const track = document.createElement("span");
    track.className = "ep-scrubber__track";
    const fill = document.createElement("span");
    fill.className = "ep-scrubber__fill";
    const thumb = document.createElement("span");
    thumb.className = "ep-scrubber__thumb";
    track.append(fill, thumb);
    el.append(track);

    const clampValue = (n) => {
      const num = Number(n);
      if (!Number.isFinite(num)) return min;
      const hi = Math.max(min, max);
      return Math.min(hi, Math.max(min, num));
    };
    const sync = () => {
      const span = max - min;
      const ratio = span > 0 ? Math.min(1, Math.max(0, (val - min) / span)) : 0;
      const pct = `${ratio * 100}%`;
      el.style.setProperty("--ep-scrubber-progress", pct);
      el.style.setProperty("--ep-media-progress", pct);
      fill.style.inlineSize = pct;
      thumb.style.insetInlineStart = pct;
      el.setAttribute("aria-valuemin", String(min));
      el.setAttribute("aria-valuemax", String(max));
      el.setAttribute("aria-valuenow", String(val));
      el.setAttribute("aria-disabled", String(disabled));
      el.setAttribute("tabindex", disabled ? "-1" : "0");
      el.dataset.disabled = String(disabled);
    };
    const updateFromClientX = (clientX, commit = false) => {
      if (disabled || max <= min) return;
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const raw = min + ratio * (max - min);
      const next = step > 0 ? clampValue(Math.round((raw - min) / step) * step + min) : clampValue(raw);
      val = next;
      sync();
      options.onInput?.(val);
      el.dispatchEvent?.(new Event("input", { bubbles: true }));
      if (commit) {
        options.onChange?.(val);
        el.dispatchEvent?.(new Event("change", { bubbles: true }));
      }
    };
    let dragging = false;
    el.addEventListener("pointerdown", (event) => {
      if (disabled || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      el.classList.add("is-dragging");
      el.setPointerCapture?.(event.pointerId);
      updateFromClientX(event.clientX, false);
    });
    el.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      event.stopPropagation();
      updateFromClientX(event.clientX, false);
    });
    const finishDrag = (event) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("is-dragging");
      updateFromClientX(event.clientX, true);
    };
    el.addEventListener("pointerup", finishDrag);
    el.addEventListener("pointercancel", () => { dragging = false; el.classList.remove("is-dragging"); });
    el.addEventListener("keydown", (event) => {
      if (disabled || max <= min) return;
      const span = max - min;
      const fine = Math.max(step, span / 40);
      const coarse = Math.max(fine * 2, span / 10);
      let next = null;
      if (event.key === "ArrowRight" || event.key === "ArrowUp") next = clampValue(val + fine);
      else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = clampValue(val - fine);
      else if (event.key === "PageUp") next = clampValue(val + coarse);
      else if (event.key === "PageDown") next = clampValue(val - coarse);
      else if (event.key === "Home") next = min;
      else if (event.key === "End") next = max;
      if (next === null) return;
      event.preventDefault();
      val = next;
      sync();
      options.onInput?.(val);
      options.onChange?.(val);
      el.dispatchEvent?.(new Event("input", { bubbles: true }));
      el.dispatchEvent?.(new Event("change", { bubbles: true }));
    });
    Object.defineProperties(el, {
      min: { get: () => String(min), set: (v) => { min = Number(v) || 0; sync(); } },
      max: { get: () => String(max), set: (v) => { max = Number(v) || 0; sync(); } },
      step: { get: () => String(step), set: (v) => { step = Number(v) || 0.1; } },
      value: { get: () => String(val), set: (v) => { val = clampValue(v); sync(); } },
      disabled: { get: () => disabled, set: (v) => { disabled = Boolean(v); sync(); } }
    });
    sync();
    return el;
  }

  function createSwitch(options = {}) {
    let checked = Boolean(options.checked);
    let disabled = Boolean(options.disabled);
    const el = document.createElement("button");
    el.type = "button";
    el.className = options.className ? `ep-switch ${options.className}` : "ep-switch";
    el.setAttribute("role", "switch");
    if (options.label) el.setAttribute("aria-label", options.label);
    const rail = document.createElement("span");
    rail.className = "ep-switch__rail";
    const knob = document.createElement("span");
    knob.className = "ep-switch__knob";
    rail.append(knob);
    el.append(rail);
    const sync = () => {
      el.setAttribute("aria-checked", String(checked));
      el.disabled = disabled;
    };
    el.addEventListener("click", () => {
      if (disabled) return;
      checked = !checked;
      sync();
      options.onChange?.(checked);
    });
    Object.defineProperties(el, {
      checked: { get: () => checked, set: (v) => { checked = Boolean(v); sync(); } }
    });
    sync();
    return el;
  }

  // Global media mutex so inline media, project films, and site ambient audio never collide
  on("media:play", (source) => {
    for (const el of document.querySelectorAll("audio,video")) {
      if (el !== source && !el.paused) {
        try { el.pause(); } catch {}
      }
    }
  });

  document.addEventListener("play", (event) => {
    const target = event.target;
    if (typeof HTMLMediaElement !== "undefined" && target instanceof HTMLMediaElement) {
      emit("media:play", target);
    }
  }, true);

  function boot() {
    scan(document);
    if (typeof MutationObserver === "function" && document.body) {
      const observer = new MutationObserver((records) => {
        for (const rec of records) {
          for (const node of rec.removedNodes) {
            if (node.nodeType === 1) disposeElement(node);
          }
          for (const node of rec.addedNodes) {
            if (node.nodeType === 1) scan(node);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

  const api = Object.freeze({
    __version: 2,
    on,
    emit,
    getState,
    setState,
    announce,
    register,
    scan,
    dispose: disposeElement,
    locale,
    reducedMotion,
    createScrubber,
    createSwitch
  });

  Object.defineProperty(window, "EdgePress", { configurable: true, value: api });
})();
