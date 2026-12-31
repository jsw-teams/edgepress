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
    reducedMotion
  });

  Object.defineProperty(window, "EdgePress", { configurable: true, value: api });
})();
