(() => {
  // Activate preloaded non-render-blocking overlay stylesheets without inline script handlers (CSP-safe)
  for (const link of document.querySelectorAll("link[data-ep-deferred-style]")) {
    link.rel = "stylesheet";
    link.removeAttribute("as");
    link.removeAttribute("data-ep-deferred-style");
  }
  if (window.EdgePress) return;
  const events = new Map();
  const state = new Map();
  const registry = new Map();
  const mounted = new WeakMap();
  const pending = new Set();
  const sizes = new Map();
  const visible = new Map();
  const lastVisibility = new WeakMap();
  let sizeObserver, viewObserver, tick, announcer, serial = 0, ready = false;
  const report = (error) => window.reportError ? window.reportError(error) : console.error(error);
  function call(fn, ...args) {
    try { fn(...args); } catch (error) { report(error); }
  }
  function subscribe(map, key, fn, observer) {
    let group = map.get(key);
    if (!group) {
      map.set(key, group = new Set());
      observer?.observe(key);
    }
    group.add(fn);
    return () => {
      if (!group.delete(fn) || group.size) return;
      map.delete(key);
      observer?.unobserve(key);
    };
  }
  const on = (event, fn) => subscribe(events, event, fn);
  function emit(event, value) {
    for (const fn of [...events.get(event) || []]) call(fn, value);
  }
  function setState(key, value) {
    const prev = state.get(key);
    if (Object.is(value, prev)) return;
    if (value === undefined) state.delete(key);
    else state.set(key, value);
    const change = { key, value, prev };
    emit("state:" + key, change);
    emit("state", change);
  }
  const getState = (key, fallback) => state.has(key) ? state.get(key) : fallback;
  const reducedMotion = () => document.documentElement?.dataset?.epReducedMotion === "true" || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  function locale(tag = document.documentElement.lang) {
    const lang = String(tag).toLowerCase();
    if (lang.startsWith("hak") || /^zh-(?:hant|(?:tw|mo|hk)\b)/.test(lang)) return "zh-TW";
    if (lang.startsWith("zh")) return "zh-CN";
    if (lang.startsWith("ja")) return "ja";
    return "en";
  }
  function messages(table, lang = document.documentElement.lang) {
    return table[lang] ?? table[locale(lang)] ?? table.en;
  }
  function config(name) {
    const data = document.querySelector('meta[name="ep-' + name + '-config"]')?.content;
    if (!data) return;
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0))));
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    if (tag === "button") node.type = "button";
    return node;
  }
  function identify(node, prefix = "ep") {
    if (node.id) return node.id;
    let id;
    do { id = prefix + "-" + ++serial; } while (document.getElementById(id));
    return node.id = id;
  }
  function announce(message) {
    if (!message || !document.body) return;
    const host = document.querySelector("dialog:modal") || document.body;
    let region = host.querySelector(":scope > .ep-sr-only[data-ep-live]") || (host === document.body && document.getElementById("ep-sr-announcer"));
    if (!region) {
      region = element("div", "ep-sr-only");
      region.dataset.epLive = "";
      region.setAttribute("role", "status");
      region.setAttribute("aria-atomic", "true");
      host.append(region);
    }
    region.textContent = "";
    cancelAnimationFrame(announcer);
    announcer = requestAnimationFrame(() => { region.textContent = String(message); });
  }

  // Coalesce repeated invalidations. Work queued by a frame runs in the next one.
  function frame(fn) {
    pending.add(fn);
    if (tick != null) return;
    tick = requestAnimationFrame(time => {
      tick = null;
      const batch = [...pending];
      pending.clear();
      for (const work of batch) call(work, time);
    });
  }
  const distribute = map => entries => {
    for (const entry of entries) {
      if (map === visible) lastVisibility.set(entry.target,entry);
      for (const fn of [...map.get(entry.target) || []]) call(fn, entry);
    }
  };

  function createScope(root) {
    const controller = new AbortController();
    const { signal } = controller;
    const tasks = new Set();
    const frames = new Map();
    function cleanup(fn) {
      if (typeof fn !== "function") return;
      if (signal.aborted) call(fn);
      else tasks.add(fn);
      return fn;
    }
    function listen(target, event, fn, options) {
      if (signal.aborted || !target) return;
      const opts = typeof options === "boolean" ? { capture: options } : options;
      target.addEventListener(event, fn, { ...opts, signal });
      return () => target.removeEventListener(event, fn, opts);
    }
    function enqueue(fn) {
      if (signal.aborted || frames.has(fn)) return;
      const work = time => {
        frames.delete(fn);
        if (!signal.aborted) fn(time);
      };
      frames.set(fn, work);
      frame(work);
    }
    function timeout(fn, delay) {
      const cancel = () => { clearTimeout(timer); tasks.delete(cancel); };
      const timer = setTimeout(() => { tasks.delete(cancel); fn(); }, delay);
      return cleanup(cancel);
    }
    function resize(target, fn) {
      if (!window.ResizeObserver) return listen(window, "resize", fn);
      sizeObserver ||= new ResizeObserver(distribute(sizes));
      return cleanup(subscribe(sizes, target, fn, sizeObserver));
    }
    function visibility(target, fn) {
      if (!window.IntersectionObserver) return fn(true);
      viewObserver ||= new IntersectionObserver(distribute(visible));
      const entry = visible.has(target) && lastVisibility.get(target);
      const remove = cleanup(subscribe(visible, target, next => fn(next.isIntersecting, next), viewObserver));
      if(entry) fn(entry.isIntersecting,entry);
      return remove;
    }
    // Return a delay in milliseconds to request another frame. Remaining
    // stationary costs no timer or RAF and the first frame after a gap has dt=0.
    function animation(target, paint) {
      let active = false, previous = null, delayed;
      const pause = () => { delayed?.(); delayed=null; previous=null; };
      const update = time => {
        if(!active || document.hidden || !target.isConnected || signal.aborted) return;
        const step = previous==null ? 0 : Math.min(.1,(time-previous)*.001);
        previous = time;
        const next = paint(time,step);
        if(!Number.isFinite(next) || next<0) previous=null;
        else if(next>0) delayed=timeout(request,next);
        else enqueue(update);
      };
      function request() {
        delayed?.(); delayed=null;
        if(active && !document.hidden) enqueue(update);
      }
      visibility(target, next=>{ active=next; if(next) request(); else pause(); });
      listen(document,"visibilitychange",()=>document.hidden?pause():request());
      resize(target,request);
      cleanup(pause);
      return request;
    }
    function dispose() {
      if (signal.aborted) return;
      controller.abort();
      for (const job of frames.values()) pending.delete(job);
      frames.clear();
      for (const task of [...tasks].reverse()) call(task);
      tasks.clear();
    }
    function child(target = root) {
      const local = createScope(target);
      cleanup(local.dispose);
      local.cleanup(() => tasks.delete(local.dispose));
      return local;
    }
    function dialog(panel, { opener = document.activeElement, focus, close, remove = true } = {}) {
      const local = child(panel);
      if (!panel.isConnected) document.body.append(panel);
      const finish = () => local.dispose();
      local.listen(panel, "close", finish);
      local.listen(panel, "click", e => {
        if (e.target !== panel) return;
        const box = panel.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) finish();
      });
      local.cleanup(() => {
        if (panel.open) panel.close();
        if (remove) panel.remove();
        if (opener?.isConnected && !document.querySelector("dialog:modal")) opener.focus({ preventScroll: true });
        close?.();
      });
      panel.showModal();
      focus?.focus({ preventScroll: true });
      return local;
    }
    return Object.freeze({
      ...api, root, signal, listen, cleanup, frame: enqueue, resize, visibility, animation, child, dialog, timeout, dispose,
      on: (event, fn) => cleanup(on(event, fn)),
      part: name => root.querySelector('[data-ep-part="' + name + '"]'),
      parts: name => [...root.querySelectorAll('[data-ep-part="' + name + '"]')]
    });
  }

  function mountNode(node, entry) {
    let components = mounted.get(node);
    if (!components) mounted.set(node, components = new Map());
    if (components.has(entry.name)) return components.get(entry.name);
    const scope = createScope(node);
    components.set(entry.name, scope);
    scope.cleanup(() => components.delete(entry.name));
    const fail = error => {
      if (scope.signal.aborted) return;
      scope.dispose();
      report(error);
    };
    try {
      const result = entry.mount(node, scope);
      if (result?.then) Promise.resolve(result).then(scope.cleanup, fail);
      else scope.cleanup(result);
    } catch (error) { fail(error); }
    return scope;
  }
  function mount(node,name,initialize) {
    mounted.get(node)?.get(name)?.dispose();
    return mountNode(node,{name,mount:initialize});
  }
  function traverse(root, entry, run) {
    if (root.matches?.(entry.selector)) run(root, entry);
    for (const node of root.querySelectorAll(entry.selector)) run(node, entry);
  }
  function scan(root = document) {
    for (const entry of registry.values()) traverse(root, entry, mountNode);
  }
  function dispose(root, name) {
    function release(node) {
      const current = mounted.get(node);
      if (!current) return;
      if (name) current.get(name)?.dispose();
      else for (const scope of [...current.values()]) scope.dispose();
      if (!current.size) mounted.delete(node);
    }
    for (const node of [...root.querySelectorAll("*")].reverse()) release(node);
    release(root);
  }
  function register(name, selector, mount) {
    if (typeof selector === "function") {
      mount = selector;
      selector = '[data-ep-component="' + name + '"]';
    }
    if (!/^[a-z][\w-]*$/i.test(name) || !selector || typeof mount !== "function") throw new TypeError("Invalid component " + name);
    if (registry.has(name)) throw new Error("Duplicate component " + name);
    document.documentElement.matches(selector);
    const entry = { name, selector, mount };
    registry.set(name, entry);
    if (ready) traverse(document, entry, mountNode);
    return () => {
      if (registry.get(name) !== entry) return;
      registry.delete(name);
      dispose(document, name);
    };
  }
  function boot() {
    ready = true;
    if (window.MutationObserver && document.body) {
      const observer = new MutationObserver(records => {
        const added = new Set(), removed = new Set();
        for (const record of records) {
          for (const node of record.removedNodes) if (node.nodeType === 1 && !node.isConnected) removed.add(node);
          for (const node of record.addedNodes) if (node.nodeType === 1 && node.isConnected) added.add(node);
        }
        for (const node of removed) dispose(node);
        for (const node of added) {
          let ancestor = node.parentElement;
          while (ancestor && !added.has(ancestor)) ancestor = ancestor.parentElement;
          if (!ancestor) scan(node);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    scan();
  }
  let playing;
  on("media:play", source => {
    const previous = playing;
    playing = source;
    if (previous && previous !== source && !previous.paused) previous.pause();
  });
  document.addEventListener("play", event => {
    if (event.target instanceof HTMLMediaElement) emit("media:play", event.target);
  }, true);
  on("media:release", source => { if (playing === source) playing = null; });

  // Static CDN Chunked Asset Loader (Cloudflare 128 MiB cache / 25 MiB Pages safe, zero dynamic Worker invocations)
  const chunkMemCache = new Map();
  async function readChunkRecord(url, signal, cache) {
    const resolved = new URL(url, location.href);
    if (resolved.origin !== location.origin) throw new Error("Chunk URL must stay same-origin");
    const key = resolved.href;
    const t0 = performance.now();
    if (cache) {
      try {
        const hit = await cache.match(key);
        if (hit && hit.ok) {
          const bytes = new Uint8Array(await hit.arrayBuffer());
          return { bytes, url: resolved.pathname, status: hit.status || 200, cacheHit: true, ms: Math.max(1, Math.round(performance.now() - t0)) };
        }
      } catch {}
    }
    const res = await fetch(key, { signal, credentials: "same-origin", cache: "force-cache" });
    if (!res.ok) throw new Error("Chunk fetch failed: " + res.status);
    if (cache) {
      try { await cache.put(key, res.clone()); } catch {}
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, url: resolved.pathname, status: res.status || 200, cacheHit: false, ms: Math.max(1, Math.round(performance.now() - t0)) };
  }
  async function fetchChunked(manifestUrl, options = {}) {
    const { signal, onProgress, concurrency = 3, assemble = true } = options;
    const resolvedManifest = new URL(manifestUrl, location.href);
    if (resolvedManifest.origin !== location.origin) throw new Error("Manifest URL must stay same-origin");
    const started = performance.now();
    const res = await fetch(resolvedManifest.href, { signal, credentials: "same-origin" });
    if (!res.ok) throw new Error("Manifest fetch failed: " + res.status);
    const manifest = await res.json();
    if (!manifest || !Array.isArray(manifest.chunks) || !manifest.chunks.length) throw new Error("Invalid chunk manifest");
    const cache = typeof caches !== "undefined" ? await caches.open("ep-cdn-chunks-v1").catch(() => null) : null;
    if (manifest.strategy === "pages" || manifest.strategy === "time-segments" || !assemble) {
      const list = Array.isArray(manifest.segments) && manifest.segments.length ? manifest.segments : manifest.chunks;
      return {
        manifest,
        async fetchChunk(index, chunkSignal = signal) {
          const item = list[index];
          if (!item) throw new Error("Chunk index out of range");
          return (await readChunkRecord(item.url, chunkSignal, cache)).bytes;
        },
        async fetchChunkMeta(index, chunkSignal = signal) {
          const item = list[index];
          if (!item) throw new Error("Chunk index out of range");
          return readChunkRecord(item.url, chunkSignal, cache);
        }
      };
    }
    const memKey = resolvedManifest.href + "#" + (manifest.sha256 || manifest.totalBytes);
    if (chunkMemCache.has(memKey)) {
      const cached = chunkMemCache.get(memKey);
      onProgress?.({ loadedChunks: manifest.chunks.length, totalChunks: manifest.chunks.length, loadedBytes: manifest.totalBytes, totalBytes: manifest.totalBytes, percent: 100 });
      return {
        ...cached,
        stats: { ...cached.stats, cacheHits: manifest.chunks.length, networkFetches: 0, elapsedMs: 1, source: "memory" }
      };
    }
    const totalChunks = manifest.chunks.length;
    const totalBytes = Number(manifest.totalBytes) || manifest.chunks.reduce((sum, c) => sum + (Number(c.bytes) || 0), 0);
    const buffers = new Array(totalChunks);
    const records = new Array(totalChunks);
    let loadedChunks = 0, loadedBytes = 0, cursor = 0, cacheHits = 0, networkFetches = 0;
    const workers = Array.from({ length: Math.min(concurrency, totalChunks) }, async () => {
      while (cursor < totalChunks) {
        const i = cursor++;
        signal?.throwIfAborted?.();
        const rec = await readChunkRecord(manifest.chunks[i].url, signal, cache);
        buffers[i] = rec.bytes;
        records[i] = { url: rec.url, bytes: rec.bytes.byteLength, status: rec.status, cacheHit: rec.cacheHit, ms: rec.ms };
        if (rec.cacheHit) cacheHits++;
        else networkFetches++;
        loadedChunks++;
        loadedBytes += rec.bytes.byteLength;
        onProgress?.({
          loadedChunks, totalChunks, loadedBytes, totalBytes,
          percent: Math.min(100, Math.round((loadedBytes / Math.max(1, totalBytes)) * 100))
        });
      }
    });
    await Promise.all(workers);
    const blob = new Blob(buffers, { type: manifest.mediaType || "application/octet-stream" });
    const stats = {
      manifestUrl: resolvedManifest.pathname,
      totalChunks,
      totalBytes: loadedBytes,
      cacheHits,
      networkFetches,
      elapsedMs: Math.max(1, Math.round(performance.now() - started)),
      chunks: records
    };
    const entry = {
      manifest,
      blob,
      stats,
      async arrayBuffer() { return blob.arrayBuffer(); },
      createObjectUrl() { return URL.createObjectURL(blob); }
    };
    chunkMemCache.set(memKey, entry);
    return entry;
  }

  const api = Object.freeze({
    __version: 3, register, mount, scan, dispose, createScope, on, emit, getState, setState, frame, config,
    locale, messages, element, identify, announce, reducedMotion, fetchChunked
  });
  Object.defineProperty(window, "EdgePress", { value: api });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
