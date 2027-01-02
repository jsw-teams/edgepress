window.EdgePress.register("music", "body", (root, scope) => {
  if (settings.interactive === false) return;
  const transport = scope.getState("media");
  const { element: el, listen } = scope;
  const [station, tracks, more, hide, show, dismiss] = scope.messages({
    en: ["Listening room","Tracks","Queue and playback settings","Minimize player","Open player","Close"],
    "zh-CN": ["音乐台","曲目","曲目与播放设置","收起播放器","展开播放器","关闭"],
    "zh-TW": ["音樂台","曲目","曲目與播放設定","收起播放器","展開播放器","關閉"],
    ja: ["音楽プレーヤー","曲目","曲と再生設定","プレーヤーを縮小","プレーヤーを表示","閉じる"]
  });
  const entries = Object.entries(settings.tracks);
  const hour = new Date().getHours();
  const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const first = [document.documentElement.dataset.seasonalMoment, period].find(key => Object.hasOwn(settings.tracks, key));
  let selected = Math.max(0, entries.findIndex(([key]) => key === first));
  const dock = el("aside","ep-listen");
  const slot = root.querySelector("[data-ep-radio]");
  dock.dataset.epSkin = settings.skin || "radio";
  dock.dataset.epPosition = slot ? "inline" : "dock";
  dock.setAttribute("aria-label", settings.name || station);
  const audio = el("audio");
  audio.preload = "none";
  audio.volume = (settings.volume ?? 28) / 100;
  audio.loop = settings.loop ?? true;
  const bar = el("div","ep-listen-bar");
  const info = el("div","ep-listen-info");
  const line = el("div","ep-listen-title");
  const artist = el("span","ep-listen-artist");
  const song = el("b","ep-listen-now");
  const cover = el("img","ep-listen-cover");
  cover.alt = "";
  cover.decoding = "async";
  cover.fetchPriority = "low";
  line.append(song, artist);
  info.append(cover, line);
  const drawer = el("div","ep-listen-drawer");
  drawer.hidden = true;
  const queue = transport.button("queue", more, "queue");
  queue.setAttribute("aria-controls", scope.identify(drawer,"ep-queue"));
  queue.setAttribute("aria-expanded", "false");
  const heading = el("div","ep-listen-heading");
  const label = el("strong","",settings.name || station);
  const close = transport.button("close", dismiss, "close");
  heading.append(label,close);
  const rail = el("div","ep-listen-tracks");
  rail.setAttribute("role","group");
  rail.setAttribute("aria-label", tracks);
  const buttons = entries.map(([, track], i) => {
    const btn = el("button","ep-listen-track");
    btn.append(el("span","ep-listen-index",String(i + 1).padStart(2, "0")),
      el("span","",track.title), el("span","ep-media-time",track.durationLabel || transport.format(track.durationSeconds)));
    listen(btn, "click", () => {
      if (selected === i) { if (!player.active()) player.start(); }
      else choose(i, true);
    });
    rail.append(btn);
    return btn;
  });
  const collapse = settings.collapsible === false ? null : transport.button("collapse", hide, "collapse");
  const toolsSlot = !slot && settings.launcher === "header" && root.querySelector("[data-ep-header-tools]");
  const existingLauncher = toolsSlot ? toolsSlot.querySelector("[data-ep-music-launcher]") : null;
  let restore, preview, duration, meter;
  if (existingLauncher) {
    restore = existingLauncher;
    preview = restore.querySelector(".ep-radio-track") || el("span", "ep-radio-track");
    duration = restore.querySelector(".ep-radio-duration") || el("span", "ep-radio-duration");
    meter = restore.querySelector(".ep-radio-meter");
    restore.setAttribute("aria-controls", scope.identify(dock, "ep-radio"));
    restore.hidden = false;
  } else {
    restore = el("button", "ep-listen-restore");
    restore.type = "button";
    preview = el("span", "ep-radio-track");
    duration = el("span", "ep-radio-duration");
    meter = el("span", "ep-radio-meter");
    meter.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 5; index++) meter.append(el("i"));
    restore.append(meter, preview, " ", duration);
    restore.setAttribute("aria-controls", scope.identify(dock, "ep-radio"));
    restore.title = show;
    restore.hidden = true;
  }
  const tools = el("div", "ep-listen-tools");
  drawer.append(heading, rail, tools);
  bar.append(audio);
  dock.append(bar, drawer);
  if (toolsSlot) {
    if (!existingLauncher) {
      toolsSlot.prepend(restore);
      restore.dataset.header = "";
      scope.cleanup(() => restore.remove());
    }
  } else dock.append(restore);
  (slot || root).append(dock);
  scope.cleanup(() => dock.remove());
  const player = transport.mount(audio, scope, bar, {
    ...settings, music:true, parts:{title:info, queue, collapse},
    controls:settings.controls || ["title previous play next seek clock mute volume queue collapse"],
    peaks:entries.find(([, t]) => t.peaks)?.[1].peaks,
    previous:() => choose(selected - 1), next:() => choose(selected + 1),
    ended:() => { if (entries.length > 1) choose(selected + 1, true); }
  });
  function labelLauncher() {
    restore.title = song.title + " (" + duration.textContent + ") " + (bar.hidden || !toolsSlot ? show : hide);
    restore.setAttribute("aria-label", restore.title);
  }
  function choose(index, resume) {
    selected = (index + entries.length) % entries.length;
    const track = entries[selected][1];
    song.textContent = track.title;
    song.title = preview.textContent = track.title;
    duration.textContent = track.durationLabel || transport.format(track.durationSeconds);
    labelLauncher();
    artist.textContent = track.artist || settings.name || station;
    const image = track.cover || settings.cover;
    cover.hidden = !image || document.documentElement.dataset.epDataSaver === "low";
    if (image && !cover.hidden) cover.setAttribute("src", image);
    buttons.forEach((btn, n) => {
      if (n === selected) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });
    player.select(track, resume);
    scope.emit("music:select", { id:entries[selected][0], track });
  }
  choose(selected, false);
  const { items } = player;
  const movable = ["previous","next","mute","volume","speed","loop"];
  const anchors = new Map();
  for (const key of movable) {
    const item = items[key];
    if (item.parentNode) {
      const mark = document.createComment(key);
      item.before(mark);
      anchors.set(item, mark);
    }
  }
  if (settings.controls) dock.dataset.custom = "";
  function measure(entry) {
    // Read computed overflow & dock box BEFORE mutating DOM to prevent forced reflow
    const hidden = getComputedStyle(bar).getPropertyValue("--ep-radio-overflow").trim().split(/\s+/);
    let height = 0;
    if (!slot) {
      const boxH = entry?.target === dock ? (entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect?.height) : null;
      height = Math.ceil(boxH != null ? boxH : dock.getBoundingClientRect().height);
    }
    for (const key of movable) {
      const item = items[key];
      const home = anchors.get(item);
      if (!home || hidden.includes(key)) {
        if (item.parentNode !== tools) tools.append(item);
      } else if (item.parentNode !== home.parentNode) home.after(item);
    }
    if (slot) return;
    if (height === scope.getState("dockHeight")) return;
    document.documentElement.style.setProperty("--ep-dock-height", height + "px");
    scope.setState("dockHeight", height);
  }
  scope.resize(dock, entry => measure(entry));
  scope.resize(bar, () => scope.frame(() => measure()));
  scope.cleanup(() => {
    if (slot) return;
    document.documentElement.style.removeProperty("--ep-dock-height");
    scope.setState("dockHeight", 0);
  });
  function expand(open, focus = true) {
    queue.setAttribute("aria-expanded", String(open));
    drawer.hidden = !open;
    if (focus) (open ? buttons[selected] : queue).focus({preventScroll:true});
  }
  listen(queue,"click", () => expand(drawer.hidden));
  listen(close,"click", () => expand(false));
  listen(dock, "keydown", e => {
    if (e.key === "Escape") {
      if (!drawer.hidden) { e.preventDefault(); expand(false); }
      else if (collapse && !bar.hidden && !slot) { e.preventDefault(); minimize(true); }
    }
  });
  function outside(e) { if (!drawer.hidden && !dock.contains(e.target)) expand(false, false); }
  listen(document,"pointerdown",outside);
  listen(document,"focusin",outside);
  function minimize(hidden, focus = true) {
    expand(false, false);
    bar.hidden = hidden;
    restore.hidden = !hidden && !toolsSlot;
    restore.setAttribute("aria-expanded",String(!hidden));
    if (toolsSlot) {
      dock.hidden = hidden;
      labelLauncher();
    }
    dock.toggleAttribute("data-collapsed", hidden);
    if (focus) (hidden ? restore : items.play).focus({preventScroll:true});
    scope.frame(measure);
  }
  if (collapse) listen(collapse,"click", () => minimize(true));
  listen(restore,"click", () => minimize(!bar.hidden));
  listen(window, "ep:loading-mode", () => {
    const track = entries[selected][1];
    const image = track.cover || settings.cover;
    cover.hidden = !image || document.documentElement.dataset.epDataSaver === "low";
    if (image && !cover.hidden) cover.setAttribute("src", image);
  });
  listen(audio, "playing", () => restore.toggleAttribute("data-playing",true));
  for (const name of ["pause","ended","error","emptied"]) listen(audio, name, () => restore.removeAttribute("data-playing"));

  // Layer 2: Persist playback position in sessionStorage for seamless fallback resume
  const stateKey = "ep-music-playback-v1";
  let lastSavedAt = 0;
  function savePlayback(force = false) {
    const now = Date.now();
    if (!force && now - lastSavedAt < 900) return;
    lastSavedAt = now;
    try {
      const track = entries[selected]?.[1];
      if (!track) return;
      sessionStorage.setItem(stateKey, JSON.stringify({
        src: track.src,
        time: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        playing: !audio.paused && !audio.ended,
        volume: audio.volume,
        muted: audio.muted,
        rate: audio.playbackRate || 1,
        at: now
      }));
    } catch {}
  }
  listen(audio, "timeupdate", () => savePlayback(false));
  for (const ev of ["play", "pause", "volumechange", "ratechange", "seeked"]) listen(audio, ev, () => savePlayback(true));
  listen(window, "pagehide", () => savePlayback(true));
  try {
    const saved = JSON.parse(sessionStorage.getItem(stateKey) || "null");
    if (saved && Date.now() - Number(saved.at || 0) < 30 * 60 * 1000) {
      const idx = entries.findIndex(([, t]) => t.src === saved.src);
      if (idx >= 0) {
        if (idx !== selected) choose(idx, false);
        if (Number.isFinite(saved.volume)) audio.volume = Math.max(0, Math.min(1, saved.volume));
        if (typeof saved.muted === "boolean") audio.muted = saved.muted;
        if (Number.isFinite(saved.rate)) audio.playbackRate = saved.rate;
        if (saved.playing && Number.isFinite(saved.time) && saved.time > 0) {
          const seekOnReady = () => {
            try { if (saved.time < (audio.duration || Infinity)) audio.currentTime = saved.time; } catch {}
          };
          audio.addEventListener("loadedmetadata", seekOnReady, { once: true });
          player.start();
          if (audio.readyState >= 1) seekOnReady();
        }
      }
    }
  } catch {}

  // Layer 1: Seamless PJAX soft navigation so live <audio> never stops across pages
  const NON_HTML_EXT = /\.(?:pdf|m4a|mp3|mp4|webm|ogg|wav|flac|zip|tar|gz|png|jpe?g|webp|avif|gif|svg|ico|xml|json|txt|glb|gltf|obj|woff2?)$/i;
  let navigating = null;
  function loadedStyles() {
    return new Set([...document.head.querySelectorAll('link[rel="stylesheet"]')].map(l => new URL(l.href, location.href).href));
  }
  function loadedScripts() {
    return new Set([...document.querySelectorAll("script[src]")].map(s => new URL(s.src, location.href).href));
  }
  async function syncAssets(nextDoc) {
    const nextCritical = nextDoc.head.querySelector("style[data-ep-critical-css]");
    const curCritical = document.head.querySelector("style[data-ep-critical-css]");
    if (nextCritical) {
      const cloned = document.importNode(nextCritical, true);
      if (curCritical) curCritical.replaceWith(cloned);
      else document.head.append(cloned);
    }
    const existingStyles = loadedStyles();
    const waits = [];
    for (const link of nextDoc.head.querySelectorAll('link[rel="stylesheet"], link[data-ep-deferred-style]')) {
      const href = new URL(link.getAttribute("href") || "", location.href).href;
      if (!href || existingStyles.has(href)) continue;
      const clone = document.createElement("link");
      clone.rel = "stylesheet";
      clone.href = href;
      waits.push(new Promise(resolve => {
        clone.addEventListener("load", resolve, { once: true });
        clone.addEventListener("error", resolve, { once: true });
      }));
      document.head.append(clone);
      existingStyles.add(href);
    }
    if (waits.length) await Promise.race([Promise.all(waits), new Promise(r => setTimeout(r, 1800))]);
    for (const meta of [...document.head.querySelectorAll('meta[name^="ep-"]')]) {
      if (meta.name === "ep-music-config" || meta.name === "ep-consent-config") continue;
      meta.remove();
    }
    for (const meta of nextDoc.head.querySelectorAll('meta[name^="ep-"]')) {
      if (meta.name === "ep-music-config" || meta.name === "ep-consent-config") continue;
      document.head.append(document.importNode(meta, true));
    }
  }
  function loadMissingScripts(nextDoc) {
    const existing = loadedScripts();
    for (const s of nextDoc.querySelectorAll("script[src]")) {
      const src = new URL(s.getAttribute("src") || "", location.href).href;
      if (!src || existing.has(src) || /\/(?:ep-music|ep-consent|theme-init)\./i.test(src)) continue;
      const script = document.createElement("script");
      script.src = src;
      script.defer = true;
      document.body.append(script);
      existing.add(src);
    }
  }
  async function softNavigate(url, push = true) {
    if (navigating) navigating.abort();
    const ctrl = new AbortController();
    navigating = ctrl;
    try {
      const res = await fetch(url.href, { credentials: "same-origin", headers: { Accept: "text/html" }, signal: ctrl.signal });
      if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) {
        location.href = url.href;
        return;
      }
      const html = await res.text();
      if (ctrl.signal.aborted) return;
      const nextDoc = new DOMParser().parseFromString(html, "text/html");
      const nextMain = nextDoc.querySelector("main.ep-main");
      const curMain = document.querySelector("main.ep-main");
      if (!nextMain || !curMain) {
        location.href = url.href;
        return;
      }
      await syncAssets(nextDoc);
      if (ctrl.signal.aborted) return;
      document.title = nextDoc.title || document.title;
      const nextHtml = nextDoc.documentElement;
      if (nextHtml.lang) document.documentElement.lang = nextHtml.lang;
      if (nextHtml.dataset.epContext) document.documentElement.dataset.epContext = nextHtml.dataset.epContext;
      else delete document.documentElement.dataset.epContext;
      if (nextHtml.dataset.epDesign) document.documentElement.dataset.epDesign = nextHtml.dataset.epDesign;
      const curNav = document.querySelector(".ep-header .ep-nav");
      const nextNav = nextDoc.querySelector(".ep-header .ep-nav");
      if (curNav && nextNav) curNav.replaceChildren(...[...nextNav.childNodes].map(n => document.importNode(n, true)));
      const curLang = document.querySelector("[data-ep-language-picker]");
      const nextLang = nextDoc.querySelector("[data-ep-language-picker]");
      if (curLang && nextLang) curLang.replaceWith(document.importNode(nextLang, true));
      const curFooterNav = document.querySelector(".ep-footer nav");
      const nextFooterNav = nextDoc.querySelector(".ep-footer nav");
      if (curFooterNav && nextFooterNav) {
        const consentTrigger = curFooterNav.querySelector("[data-consent-open], .ep-consent-manage");
        curFooterNav.replaceChildren(...[...nextFooterNav.childNodes].map(n => document.importNode(n, true)));
        if (consentTrigger) curFooterNav.append(consentTrigger);
      }
      const importedMain = document.importNode(nextMain, true);
      importedMain.classList.add("ep-soft-enter");
      curMain.replaceWith(importedMain);
      setTimeout(() => importedMain.classList.remove("ep-soft-enter"), 380);
      loadMissingScripts(nextDoc);
      if (push) history.pushState({ epSoftNav: true }, "", url.pathname + url.search);
      window.scrollTo({ top: 0, behavior: "instant" });
      scope.emit("page:navigate", { url: url.href });
    } catch (err) {
      if (err?.name !== "AbortError") location.href = url.href;
    } finally {
      if (navigating === ctrl) navigating = null;
    }
  }
  listen(document, "click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (audio.paused && !audio.currentTime) return;
    const link = event.target.closest?.("a[href]");
    if (!link || link.target || link.hasAttribute("download")) return;
    const raw = link.getAttribute("href") || "";
    if (!raw || raw.startsWith("#") || /^(?:mailto:|tel:|javascript:)/i.test(raw)) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin) return;
    if (NON_HTML_EXT.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    event.preventDefault();
    softNavigate(url, true);
  });
  listen(window, "popstate", () => {
    if (!audio.paused || audio.currentTime > 0) softNavigate(new URL(location.href), false);
  });

  minimize(settings.collapsed === true, false);
  scope.frame(() => measure());
});
