(() => {
  const engine = window.EdgePress;
  const { element: el } = engine;
  const [controls, play, pause, mute, unmute, volume, seek, speed, normalSpeed, loop, captions, off,
    fullscreen, exitFullscreen, pip, exitPip, download, previous, next, chapters, loading, failed, retry,
    blocked, unavailable, cancel, missingCaptions] = engine.messages({
      en: ["Media controls","Play","Pause","Mute","Unmute","Volume","Playback position","Playback speed","Normal","Loop","Captions","Off","Fullscreen","Exit fullscreen","Picture in picture","Exit picture in picture","Download","Previous","Next","Chapters","Loading…","Cannot load media","Retry","Press play to resume","Unavailable","Cancel","Captions unavailable"],
      "zh-CN": ["媒体控制","播放","暂停","静音","取消静音","音量","播放进度","播放倍速","正常","循环","字幕","关闭","全屏","退出全屏","画中画","退出画中画","下载","上一段","下一段","章节","加载中…","媒体加载失败","重试","请按播放继续","暂不可用","取消","字幕加载失败"],
      "zh-TW": ["媒體控制","播放","暫停","靜音","取消靜音","音量","播放進度","播放倍速","正常","循環","字幕","關閉","全螢幕","退出全螢幕","子母畫面","退出子母畫面","下載","上一段","下一段","章節","載入中…","媒體載入失敗","重試","請按播放繼續","暫時無法使用","取消","字幕載入失敗"],
      ja: ["メディア操作","再生","一時停止","消音","消音を解除","音量","再生位置","再生速度","標準","リピート","字幕","オフ","全画面","全画面を終了","ピクチャーインピクチャー","ピクチャーインピクチャーを終了","ダウンロード","前へ","次へ","チャプター","読込中…","読込に失敗しました","再試行","再生してください","使用できません","キャンセル","字幕を取得できません"]
    });
  const bounded = (value, max) => Math.min(max, Math.max(0, Number(value) || 0));
  const percent = (value, max) => (max ? bounded(value, max) / max * 100 : 0) + "%";
  const seconds = value => Number.isFinite(value) && value > 0 ? value : 0;
  const text = (node, label) => { if (node.textContent !== label) node.textContent = label; };
  function format(value) {
    if (!Number.isFinite(value)) return "—";
    const t = Math.max(0, Math.round(value));
    return [...(t >= 3600 ? [Math.floor(t / 3600)] : []), Math.floor(t / 60) % 60, t % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
  }
  function name(node, label) {
    node.title = label;
    node.setAttribute("aria-label", label);
    return node;
  }

  // Crisp vector icon paths (runtime DOM only — zero inline SVG in static HTML, zero plain-text icon buttons)
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICON_PATHS = {
    play: [{ tag: "path", d: "M8 5.5v13l10.5-6.5Z", fill: "currentColor", stroke: "none" }],
    pause: [
      { tag: "rect", x: "6.5", y: "5.5", width: "3.8", height: "13", rx: "1.2", fill: "currentColor", stroke: "none" },
      { tag: "rect", x: "13.7", y: "5.5", width: "3.8", height: "13", rx: "1.2", fill: "currentColor", stroke: "none" }
    ],
    cancel: [{ tag: "rect", x: "7", y: "7", width: "10", height: "10", rx: "1.5", fill: "currentColor", stroke: "none" }],
    retry: [
      { tag: "path", d: "M20 12a8 8 0 1 1-2.35-5.65L20 8.5" },
      { tag: "path", d: "M20 4v4.5h-4.5" }
    ],
    previous: [
      { tag: "rect", x: "5.5", y: "6", width: "2.2", height: "12", rx: "1", fill: "currentColor", stroke: "none" },
      { tag: "path", d: "M18.5 6.2 9.5 12l9 5.8Z", fill: "currentColor", stroke: "none" }
    ],
    next: [
      { tag: "path", d: "M5.5 6.2 14.5 12l-9 5.8Z", fill: "currentColor", stroke: "none" },
      { tag: "rect", x: "16.3", y: "6", width: "2.2", height: "12", rx: "1", fill: "currentColor", stroke: "none" }
    ],
    volume: [
      { tag: "path", d: "M4.5 9.5h3.5l4.5-3.8v12.6L8 14.5H4.5Z" },
      { tag: "path", d: "M15.8 9.2a4 4 0 0 1 0 5.6" },
      { tag: "path", d: "M18.4 6.8a7.4 7.4 0 0 1 0 10.4" }
    ],
    volumeLow: [
      { tag: "path", d: "M4.5 9.5h3.5l4.5-3.8v12.6L8 14.5H4.5Z" },
      { tag: "path", d: "M15.8 9.2a4 4 0 0 1 0 5.6" }
    ],
    muted: [
      { tag: "path", d: "M4.5 9.5h3.5l4.5-3.8v12.6L8 14.5H4.5Z" },
      { tag: "path", d: "m15.5 9.5 5 5" },
      { tag: "path", d: "m20.5 9.5-5 5" }
    ],
    captions: [
      { tag: "rect", x: "3.5", y: "5.5", width: "17", height: "13", rx: "2.5" },
      { tag: "path", d: "M7.5 11h4.5M14 11h2.5M7.5 14.5h2.5M12 14.5h4.5" }
    ],
    loop: [
      { tag: "path", d: "M17 4.5 20 7.5 17 10.5" },
      { tag: "path", d: "M4 11.5v-1a3 3 0 0 1 3-3h13" },
      { tag: "path", d: "M7 19.5 4 16.5 7 13.5" },
      { tag: "path", d: "M20 12.5v1a3 3 0 0 1-3 3H4" }
    ],
    pip: [
      { tag: "rect", x: "3.5", y: "5", width: "17", height: "14", rx: "2.2" },
      { tag: "rect", x: "11.5", y: "11.5", width: "6.5", height: "5", rx: "1", fill: "currentColor", stroke: "none" }
    ],
    fullscreen: [
      { tag: "path", d: "M4.5 9V5.5A1 1 0 0 1 5.5 4.5H9" },
      { tag: "path", d: "M15 4.5h3.5a1 1 0 0 1 1 1V9" },
      { tag: "path", d: "M19.5 15v3.5a1 1 0 0 1-1 1H15" },
      { tag: "path", d: "M9 19.5H5.5a1 1 0 0 1-1-1V15" }
    ],
    exitFullscreen: [
      { tag: "path", d: "M9 4.5V8a1 1 0 0 1-1 1H4.5" },
      { tag: "path", d: "M15 4.5V8a1 1 0 0 0 1 1h3.5" },
      { tag: "path", d: "M15 19.5V16a1 1 0 0 1 1-1h3.5" },
      { tag: "path", d: "M9 19.5V16a1 1 0 0 0-1-1H4.5" }
    ],
    download: [
      { tag: "path", d: "M12 4.5v10" },
      { tag: "path", d: "m8.2 11 3.8 3.8 3.8-3.8" },
      { tag: "path", d: "M5 18.5h14" }
    ],
    queue: [
      { tag: "path", d: "M4 7h11" },
      { tag: "path", d: "M4 12h11" },
      { tag: "path", d: "M4 17h7" },
      { tag: "path", d: "M15 16l4 2.5-4 2.5Z", fill: "currentColor", stroke: "none" }
    ],
    collapse: [
      { tag: "path", d: "m6 9 6 6 6-6" }
    ],
    close: [
      { tag: "path", d: "m6 6 12 12" },
      { tag: "path", d: "m18 6-12 12" }
    ],
    check: [
      { tag: "path", d: "m5.5 12.5 4.2 4.2 8.8-9.2" }
    ]
  };

  function makeIcon(kind, size = 18) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ep-media-svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.85");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const def of ICON_PATHS[kind] || []) {
      const node = document.createElementNS(SVG_NS, def.tag);
      for (const [k, v] of Object.entries(def)) if (k !== "tag") node.setAttribute(k, v);
      svg.append(node);
    }
    return svg;
  }

  function setIcon(node, kind) {
    if (node.dataset.epIconKind === kind) return;
    node.dataset.epIconKind = kind;
    const holder = node.querySelector(".ep-media-symbol") || node;
    holder.replaceChildren(makeIcon(kind));
  }

  function button(part, label, symbol = false) {
    const node = el("button", "ep-media-control ep-media-" + part);
    node.dataset.epPart = part;
    if (symbol) {
      const mark = el("span", "ep-media-symbol");
      mark.setAttribute("aria-hidden", "true");
      if (typeof symbol === "string" && ICON_PATHS[symbol]) {
        mark.append(makeIcon(symbol));
        node.dataset.epIconKind = symbol;
      }
      node.append(mark);
    } else if (label) text(node, label);
    return name(node, label);
  }

  // Preview while dragging across window bounds so losing element pointer capture
  // never cancels scrubbing; commit one seek on release or cancel cleanly on Escape.
  function slider(scope, part, label, step, commit, preview, hoverTip) {
    const node = el("div", "ep-media-slider ep-media-" + part);
    node.dataset.epPart = part;
    name(node, label);
    node.setAttribute("role", "slider");
    node.setAttribute("aria-valuemin", "0");
    const rail = el("span", "ep-media-rail");
    rail.append(el("span","ep-media-buffer"), el("span","ep-media-fill"), el("span","ep-media-thumb"));
    node.append(rail);
    let tip = null;
    if (hoverTip) {
      tip = el("span", "ep-media-seek-tip");
      tip.setAttribute("aria-hidden", "true");
      tip.hidden = true;
      node.append(tip);
    }
    let pointer = null, rtl = false, value = 0, max = 0, previousValue, detachDrag = null;
    function show(n, limit, title) {
      value = bounded(n, limit);
      if (max !== limit || !node.hasAttribute("aria-valuemax")) {
        max = limit;
        node.setAttribute("aria-valuemax", String(max));
        node.setAttribute("aria-disabled", String(!max));
        node.tabIndex = max ? 0 : -1;
      }
      node.setAttribute("aria-valuenow", String(+value.toFixed(3)));
      node.setAttribute("aria-valuetext", title);
      node.style.setProperty("--ep-media-progress", percent(value, limit));
    }
    function fractionOf(e) {
      const box = node.getBoundingClientRect();
      const raw = box.width ? bounded((e.clientX - box.left) / box.width, 1) : 0;
      return rtl ? 1 - raw : raw;
    }
    function position(e) { return max * fractionOf(e); }
    function updateTip(e) {
      if (!tip || !max) return;
      rtl = getComputedStyle(node).direction === "rtl";
      const f = fractionOf(e);
      const t = max * f;
      const tipText = hoverTip(t);
      if (!tipText) { tip.hidden = true; return; }
      text(tip, tipText);
      tip.hidden = false;
      tip.style.setProperty("--ep-tip-pos", (Math.min(96, Math.max(4, (rtl ? 1 - f : f) * 100))) + "%");
    }
    function hideTip() { if (tip) tip.hidden = true; }
    function stopDrag(releaseId) {
      if (detachDrag) { detachDrag(); detachDrag = null; }
      pointer = null;
      node.classList.remove("is-dragging");
      if (releaseId != null) {
        try { if (node.hasPointerCapture?.(releaseId)) node.releasePointerCapture(releaseId); } catch {}
      }
    }
    function abort() {
      if (pointer === null) return;
      stopDrag(pointer);
      if (preview) preview(null);
      else commit(previousValue);
      hideTip();
    }
    scope.cleanup(() => { if (pointer !== null) stopDrag(pointer); });
    scope.listen(node, "pointerdown", e => {
      if (!max || (e.button != null && e.button !== 0) || pointer !== null) return;
      e.preventDefault();
      node.focus?.({ preventScroll:true });
      try { node.setPointerCapture?.(e.pointerId); } catch {}
      node.classList.add("is-dragging");
      pointer = e.pointerId ?? 0;
      previousValue = value;
      rtl = getComputedStyle(node).direction === "rtl";
      const dragTarget = typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : node;
      const onMove = ev => {
        if (pointer !== (ev.pointerId ?? 0)) return;
        if (ev.cancelable) ev.preventDefault();
        (preview || commit)(position(ev));
        updateTip(ev);
      };
      const onUp = ev => {
        if (pointer !== (ev.pointerId ?? 0)) return;
        const finalPos = position(ev);
        stopDrag(pointer);
        commit(finalPos);
        hideTip();
      };
      const onCancel = ev => {
        if (pointer === (ev.pointerId ?? 0)) abort();
      };
      const offMove = scope.listen(dragTarget, "pointermove", onMove);
      const offUp = scope.listen(dragTarget, "pointerup", onUp);
      const offCancel = scope.listen(dragTarget, "pointercancel", onCancel);
      detachDrag = () => { offMove(); offUp(); offCancel(); };
      (preview || commit)(position(e));
      updateTip(e);
    });
    scope.listen(node, "pointermove", e => {
      if (pointer === null && e.pointerType !== "touch") updateTip(e);
    });
    scope.listen(node, "pointerleave", () => { if (pointer === null) hideTip(); });
    scope.listen(node, "keydown", e => {
      if (!max || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Escape") return abort();
      const unit = Math.min(step, max / 5) * (e.shiftKey ? .1 : 1);
      const dx = getComputedStyle(node).direction === "rtl" ? -unit : unit;
      const to = { ArrowLeft:value - dx, ArrowRight:value + dx, ArrowDown:value - unit, ArrowUp:value + unit,
        PageUp:value + max / 10, PageDown:value - max / 10, Home:0, End:max };
      if (!Object.hasOwn(to, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      abort();
      commit(bounded(to[e.key], max));
    });
    return { node, show, abort };
  }

  function waveform(scope, seekBar, media, live) {
    const canvas = el("canvas", "ep-media-waveform");
    const context = canvas.getContext("2d");
    canvas.setAttribute("aria-hidden", "true");
    let audio, analyser, stream, bins, values, source, playing = false, visible = true, progress = 0;
    let cachedFillColor = "";
    function draw() {
      if (!context || !visible || !values?.length) return;
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      if (!cachedFillColor) cachedFillColor = getComputedStyle(seekBar).color;
      context.fillStyle = cachedFillColor;
      const count = Math.min(values.length, Math.floor(width / 4));
      for (let i = 0; i < count; i++) {
        const h = bounded(values[Math.floor(i * values.length / count)], 1) * height;
        context.globalAlpha = (i + .5) / count <= progress ? 1 : .36;
        context.fillRect(i * width / count, (height - h) / 2, width / count * .64, Math.max(2, h));
      }
    }
    scope.on("state:theme", () => { cachedFillColor = ""; scope.frame(draw); });
    function update(data) {
      values = data;
      if (!data?.length) { canvas.remove(); return; }
      if (!canvas.isConnected) seekBar.append(canvas);
      scope.frame(draw);
    }
    scope.resize(seekBar, (entry) => {
      const boxW = entry?.contentRect?.width ?? seekBar.clientWidth;
      const boxH = entry?.contentRect?.height ?? seekBar.clientHeight;
      canvas.width = Math.round(boxW * Math.min(2, devicePixelRatio));
      canvas.height = Math.round(boxH * 1.5);
      cachedFillColor = "";
      scope.frame(draw);
    });
    function sample() {
      if (!playing || !analyser || !visible || document.hidden || engine.reducedMotion()) return;
      analyser.getByteFrequencyData(bins);
      update(Array.from(bins, v => v / 255));
      scope.frame(sample);
    }
    scope.visibility(seekBar, on => { visible = on; if (on) { scope.frame(draw); scope.frame(sample); } });
    scope.listen(document, "visibilitychange", () => { if (!document.hidden) scope.frame(sample); });
    function stop() {
      playing = false;
      source?.disconnect();
      analyser?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      audio?.close().catch(() => {});
      source = analyser = stream = audio = null;
    }
    if (live && media.captureStream && window.AudioContext) {
      scope.listen(media, "playing", () => {
        stop();
        if (engine.reducedMotion() || document.documentElement.dataset.epDataSaver === "low") return;
        try {
          if (new URL(media.currentSrc).origin !== location.origin) return;
          stream = media.captureStream();
          if (!stream.getAudioTracks().length) return stop();
          audio = new AudioContext();
          source = audio.createMediaStreamSource(stream);
          analyser = audio.createAnalyser();
          analyser.fftSize = 256;
          bins = new Uint8Array(analyser.frequencyBinCount);
          source.connect(analyser);
          playing = true;
          scope.frame(sample);
        } catch { stop(); }
      });
      for (const event of ["pause","ended","emptied","waiting"]) scope.listen(media, event, stop);
      scope.cleanup(stop);
    }
    return { update, progress(value) { progress = value; if (values?.length) scope.frame(draw); } };
  }

  function arrange(parent, rows, items) {
    rows.forEach((row, index) => {
      const line = el("div", "ep-media-row");
      line.dataset.epRow = String(index);
      for (const key of row.trim().split(/\s+/)) {
        if (!Object.hasOwn(items, key) || !items[key]) continue;
        const part = items[key];
        part.dataset.epPart = key;
        line.append(part);
      }
      if (line.children.length) parent.append(line);
    });
  }

  const players = new WeakMap();
  function mount(media, scope, wrapper, options = {}) {
    const { listen, emit } = scope;
    const video = media.tagName === "VIDEO";
    const mode = media.dataset.epPlayerMode || "custom";
    const title = media.getAttribute("aria-label");
    const previousControls = media.controls;
    const sources = [media, ...media.querySelectorAll("source")];
    const address = node => node.getAttribute("src") || node.dataset.epMediaSrc;
    const original = sources.map(address);
    const group = media.closest("[data-ep-playlist]");
    const list = () => [...group.querySelectorAll("[data-ep-player]")].filter(n => n.closest("[data-ep-playlist]") === group && n.dataset.epPlayerMode !== "native");
    const panel = el("div", "ep-media-controls ep-media-controls--" + mode + (video ? " ep-media-controls--cinema" : ""));
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", title || controls);
    const state = el("span", "ep-media-status");
    state.setAttribute("role", "status");

    // Vector icon controls — zero plain-text icon buttons, zero native selects/inputs
    const action = button("play", play, "play");
    const clock = el("span", "ep-media-clock");
    const current = el("span", "ep-media-time", "00:00");
    const total = el("span", "ep-media-time", "—");
    clock.dir = "ltr";
    clock.append(current, el("span", "ep-media-sep", "/"), total);
    const sound = button("mute", mute, "volume");
    const tempo = button("speed", speed);
    tempo.setAttribute("aria-haspopup", "menu");
    tempo.setAttribute("aria-expanded", "false");
    const repeat = button("loop", loop, "loop");
    const back = button("previous", previous, "previous");
    const skip = button("next", next, "next");
    const save = el("a", "ep-media-control ep-media-download");
    save.setAttribute("download", "");
    save.href = original.find(Boolean) || "";
    const saveMark = el("span", "ep-media-symbol");
    saveMark.setAttribute("aria-hidden", "true");
    saveMark.append(makeIcon("download"));
    save.append(saveMark);
    name(save, download);

    const cc = button("captions", captions, "captions");
    const captionsList = [...media.querySelectorAll("track")].filter(t => t.kind === "captions" || t.kind === "subtitles");
    let captionIndex = captionsList.findIndex(t => t.default || t.hasAttribute("data-ep-default"));
    if (captionsList.length) {
      cc.setAttribute("aria-haspopup", "menu");
      cc.setAttribute("aria-expanded", "false");
    }
    const pop = button("pip", pip, "pip");
    const full = button("fullscreen", fullscreen, "fullscreen");
    const ssrChapterHost = video && wrapper.querySelector?.(":scope > [data-ep-ssr-chapters]");
    const chapterList = ssrChapterHost || el("div", "ep-media-chapters");
    chapterList.setAttribute("role", "group");
    chapterList.setAttribute("aria-label", chapters);
    const sections = options.chapters || [];
    const channel = wrapper.dataset.epLink || wrapper.id || media.id;
    const channelKey = channel && "media:chapter:" + channel;
    if (channelKey) scope.cleanup(() => {
      if (scope.getState(channelKey)?.media === media) scope.setState(channelKey, undefined);
    });
    const existingChapterBtns = ssrChapterHost ? [...ssrChapterHost.querySelectorAll("button")] : [];
    const chapterButtons = sections.map((section, idx) => {
      const node = existingChapterBtns[idx] || button("chapter", format(section.time) + " " + section.title);
      if (!existingChapterBtns[idx]) chapterList.append(node);
      listen(node, "click", () => {
        seekTo(section.time);
        if (media.paused) start();
      });
      return node;
    });

    // Native-style video stage: focusable, clickable video surface + compact bottom bar + floating menus
    let stageWrap = null;
    let cancelIdle = null;
    if (video && media.parentElement === wrapper && typeof media.before === "function") {
      stageWrap = el("div", "ep-video-stage");
      stageWrap.tabIndex = 0;
      stageWrap.setAttribute("aria-label", title || controls);
      media.before(stageWrap);
      stageWrap.append(media, panel);
    }

    // Popover menus for multi-subtitle selection & multi-speed selection (zero native <select>)
    const rates = options.rates || [.5, .75, 1, 1.25, 1.5, 1.75, 2];
    let openMenu = null;
    let openTrigger = null;
    const usePortal = !stageWrap && Boolean(document.body);
    const menuHost = stageWrap || (usePortal ? document.body : panel);

    function closeMenu(restoreFocus = false) {
      if (!openMenu) return;
      const trigger = openTrigger;
      openMenu.hidden = true;
      trigger?.setAttribute("aria-expanded", "false");
      openMenu = null;
      openTrigger = null;
      if (restoreFocus) trigger?.focus({ preventScroll: true });
      wakeChrome();
    }

    function createPopover(kind, heading) {
      const menu = el("div", "ep-media-menu ep-media-menu--" + kind + (usePortal ? " ep-media-menu--portal" : ""));
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-label", heading);
      menu.hidden = true;
      const head = el("div", "ep-media-menu-title", heading);
      const listNode = el("div", "ep-media-menu-list");
      menu.append(head, listNode);
      listen(menu, "keydown", e => {
        const opts = [...listNode.querySelectorAll('[role="menuitemradio"]')];
        const i = opts.indexOf(document.activeElement);
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
        else if (e.key === "ArrowDown" && opts.length) { e.preventDefault(); opts[(i + 1 + opts.length) % opts.length].focus(); }
        else if (e.key === "ArrowUp" && opts.length) { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
        else if (e.key === "Home" && opts.length) { e.preventDefault(); opts[0].focus(); }
        else if (e.key === "End" && opts.length) { e.preventDefault(); opts[opts.length - 1].focus(); }
      });
      menuHost.append(menu);
      if (usePortal) scope.cleanup(() => menu.remove());
      return { menu, listNode };
    }

    const captionsPopover = captionsList.length ? createPopover("captions", captions) : null;
    const speedPopover = createPopover("speed", speed);

    function menuOption(label, selected, onSelect) {
      const item = el("button", "ep-media-menu-item");
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(Boolean(selected)));
      const tick = el("span", "ep-media-menu-check");
      tick.setAttribute("aria-hidden", "true");
      if (selected) tick.append(makeIcon("check", 14));
      const textSpan = el("span", "ep-media-menu-label", label);
      item.append(tick, textSpan);
      listen(item, "click", e => {
        e.stopPropagation();
        onSelect();
        closeMenu(true);
      });
      return item;
    }

    function syncCaptionsMenu() {
      if (!captionsPopover) return;
      const itemsList = [
        menuOption(off, captionIndex === -1, () => {
          captionIndex = -1;
          captionDisplay(true);
          scope.announce(cc.title);
        }),
        ...captionsList.map((track, idx) =>
          menuOption(track.label || track.srclang || ("Track " + (idx + 1)), captionIndex === idx, () => {
            captionIndex = idx;
            captionDisplay(true);
            scope.announce(cc.title);
          })
        )
      ];
      captionsPopover.listNode.replaceChildren(...itemsList);
    }

    function syncSpeedMenu() {
      const currentRate = media.playbackRate || 1;
      const itemsList = rates.map(rate => {
        const label = rate === 1 ? `${rate}× ${normalSpeed}` : `${rate}×`;
        return menuOption(label, Math.abs(currentRate - rate) < 0.01, () => {
          media.defaultPlaybackRate = rate;
          media.playbackRate = rate;
          tools();
          scope.announce(speed + " " + rate + "×");
        });
      });
      speedPopover.listNode.replaceChildren(...itemsList);
    }

    function toggleMenu(popover, trigger, sync) {
      if (!popover) return;
      if (openMenu === popover.menu) {
        closeMenu(false);
        return;
      }
      // Read layout geometry BEFORE mutating popover DOM to avoid forced reflow
      const btnBox = trigger.getBoundingClientRect ? trigger.getBoundingClientRect() : null;
      const hostBox = !usePortal && menuHost.getBoundingClientRect ? menuHost.getBoundingClientRect() : null;
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      closeMenu(false);
      sync();
      popover.menu.hidden = false;
      if (usePortal && btnBox) {
        const menuW = Math.max(150, popover.menu.offsetWidth || 156);
        const menuH = Math.min(280, popover.menu.offsetHeight || 220);
        const left = Math.max(8, Math.min(vw - menuW - 8, btnBox.right - menuW));
        const spaceAbove = btnBox.top - 10;
        const openUp = spaceAbove >= Math.min(menuH, 160) || spaceAbove > vh - btnBox.bottom;
        popover.menu.style.left = Math.round(left) + "px";
        popover.menu.style.right = "auto";
        if (openUp) {
          popover.menu.style.bottom = Math.max(8, Math.round(vh - btnBox.top + 8)) + "px";
          popover.menu.style.top = "auto";
        } else {
          popover.menu.style.top = Math.max(8, Math.round(btnBox.bottom + 8)) + "px";
          popover.menu.style.bottom = "auto";
        }
      } else if (hostBox && btnBox && hostBox.width > 0) {
        popover.menu.style.insetInlineEnd = Math.max(8, Math.round(hostBox.right - btnBox.right)) + "px";
      }
      trigger.setAttribute("aria-expanded", "true");
      openMenu = popover.menu;
      openTrigger = trigger;
      wakeChrome();
      const checked = popover.listNode.querySelector('[aria-checked="true"]') || popover.listNode.firstElementChild;
      checked?.focus({ preventScroll: true });
    }
    if (usePortal) listen(window, "resize", () => closeMenu(false), { passive: true });

    const step = options.step || 5;
    const hoverSeekLabel = (t) => {
      const stamp = format(t);
      if (!sections.length) return stamp;
      const sec = sections.findLast(s => t >= s.time);
      return sec ? `${stamp} ${sec.title}` : stamp;
    };
    const position = slider(scope, "seek", seek, step, seekTo, n => { preview = n; progress(); }, hoverSeekLabel);
    const level = slider(scope, "volume", volume, 5, changeVolume);
    const wave = options.waveform || options.peaks ? waveform(scope, position.node, media, options.waveform && !options.peaks) : null;
    wave?.update(options.peaks);
    let preview = null, pending = null, generation = 0, requested = false, error = false, chapter = -1;
    let lastVolume = media.volume || 1;
    let recording = null;
    let segLoader = null, activeSegIndex = -1, activeSegOffset = 0, segSwitching = false, segLoadGen = 0;
    const segBlobUrls = new Map();
    const segPrefetched = new Set();
    const revokeSegBlobs = () => {
      for (const u of segBlobUrls.values()) URL.revokeObjectURL(u);
      segBlobUrls.clear();
      segPrefetched.clear();
    };
    const isSegmented = () => Boolean(segLoader?.manifest?.strategy === "time-segments" && segLoader.manifest.segments?.length);
    const globalTime = () => isSegmented() ? activeSegOffset + (media.currentTime || 0) : (media.currentTime || 0);
    const duration = () =>
      (isSegmented() ? seconds(segLoader.manifest.totalDuration) : 0) ||
      seconds(Number(recording ? recording.durationSeconds : media.dataset.epDuration)) ||
      seconds(media.duration);
    const active = () => requested || !media.paused && !media.ended;
    const report = message => text(state, message);

    const pipSupported = Boolean(
      video && !media.disablePictureInPicture && (
        (document.pictureInPictureEnabled && typeof media.requestPictureInPicture === "function") ||
        (typeof media.webkitSupportsPresentationMode === "function" && media.webkitSupportsPresentationMode("picture-in-picture"))
      )
    );
    const fullscreenTarget = () => stageWrap || wrapper;
    const fullscreenSupported = Boolean(
      video && (
        typeof fullscreenTarget().requestFullscreen === "function" ||
        typeof fullscreenTarget().webkitRequestFullscreen === "function" ||
        typeof media.webkitEnterFullscreen === "function"
      )
    );

    const items = {
      play:action, seek:position.node, clock, volume:level.node, mute:sound, speed:tempo, loop:repeat,
      previous: group || options.previous ? back : null, next: group || options.next ? skip : null,
      download:save.href ? save : null, chapters:sections.length ? chapterList : null, captions:captionsList.length ? cc : null,
      pip: pipSupported ? pop : null,
      fullscreen: fullscreenSupported ? full : null, ...options.parts
    };

    function shouldStayVisible() {
      return Boolean(
        openMenu ||
        panel.matches?.(":hover") ||
        panel.matches?.(":focus-within") ||
        position.node.classList.contains("is-dragging") ||
        level.node.classList.contains("is-dragging")
      );
    }

    function wakeChrome() {
      if (!stageWrap) return;
      stageWrap.removeAttribute("data-ep-idle");
      cancelIdle?.();
      cancelIdle = null;
      if (active() && !media.paused && !shouldStayVisible()) {
        cancelIdle = scope.timeout(() => {
          cancelIdle = null;
          if (active() && !media.paused && !shouldStayVisible()) stageWrap.dataset.epIdle = "true";
        }, 2600);
      }
    }

    function progress() {
      const max = duration();
      const elapsed = preview ?? pending ?? globalTime();
      text(current, format(elapsed));
      text(total, max ? format(max) : "—");
      position.show(elapsed, max, current.textContent + " / " + total.textContent);
      wave?.progress(max ? elapsed / max : 0);
      if (isSegmented() && activeSegIndex >= 0 && !media.paused && !segSwitching) {
        const seg = segLoader.manifest.segments[activeSegIndex];
        const nextIdx = activeSegIndex + 1;
        if (seg && nextIdx < segLoader.manifest.segments.length && !segPrefetched.has(nextIdx)) {
          const remaining = (seg.duration || 30) - (media.currentTime || 0);
          if (remaining < 10) {
            segPrefetched.add(nextIdx);
            void segLoader.fetchChunk(nextIdx, scope.signal).catch(() => segPrefetched.delete(nextIdx));
          }
        }
      }
      if (sections.length && preview == null) {
        const index = sections.findLastIndex(s => elapsed >= s.time);
        if (index !== chapter) {
          chapterButtons[chapter]?.removeAttribute("aria-current");
          chapter = index;
          chapterButtons[chapter]?.setAttribute("aria-current","true");
          const detail = { media, channel, index:chapter, section:sections[chapter] };
          if (channelKey) scope.setState(channelKey, detail);
          emit("media:chapter", detail);
        }
      }
    }
    function buffer() {
      let end = 0;
      if (isSegmented() && activeSegIndex >= 0) {
        const seg = segLoader.manifest.segments[activeSegIndex];
        const ranges = media.buffered;
        for (let i = 0; i < (ranges?.length || 0); i++) {
          if (ranges.start(i) <= media.currentTime && media.currentTime <= ranges.end(i)) end = activeSegOffset + ranges.end(i);
        }
        if (!end && seg) end = activeSegOffset + (media.currentTime || 0);
      } else {
        const ranges = media.buffered;
        for (let i = 0; i < (ranges?.length || 0); i++) {
          if (ranges.start(i) <= media.currentTime && media.currentTime <= ranges.end(i)) end = ranges.end(i);
        }
      }
      position.node.style.setProperty("--ep-media-buffer", percent(end, duration()));
    }
    function findSegmentIndex(targetSec) {
      const segs = segLoader?.manifest?.segments;
      if (!segs?.length) return -1;
      for (let i = 0; i < segs.length; i++) {
        if (targetSec < segs[i].start + segs[i].duration || i === segs.length - 1) return i;
      }
      return segs.length - 1;
    }
    async function loadSegmentAt(targetSec, shouldPlay) {
      if (!isSegmented()) return false;
      const segs = segLoader.manifest.segments;
      const idx = findSegmentIndex(Math.max(0, targetSec));
      const seg = segs[idx];
      if (!seg) return false;
      const localOffset = Math.max(0, Math.min(Math.max(0, seg.duration - 0.15), targetSec - seg.start));
      if (idx === activeSegIndex && media.readyState > 0 && media.getAttribute("src")) {
        pending = null;
        try { media.currentTime = localOffset; } catch {}
        if (shouldPlay && media.paused) await media.play();
        progress();
        buffer();
        return true;
      }
      const gen = ++segLoadGen;
      const desiredRate = media.playbackRate || 1;
      segSwitching = true;
      pending = targetSec;
      progress();
      try {
        let blobUrl = segBlobUrls.get(idx);
        if (!blobUrl) {
          const bytes = await segLoader.fetchChunk(idx, scope.signal);
          if (gen !== segLoadGen || scope.signal.aborted) return false;
          blobUrl = URL.createObjectURL(new Blob([bytes], { type: segLoader.manifest.mediaType || "audio/mp4" }));
          segBlobUrls.set(idx, blobUrl);
          if (segBlobUrls.size > 4) {
            for (const [oldIdx, oldUrl] of segBlobUrls) {
              if (oldIdx !== idx && oldIdx !== idx + 1) {
                URL.revokeObjectURL(oldUrl);
                segBlobUrls.delete(oldIdx);
                break;
              }
            }
          }
        }
        activeSegIndex = idx;
        activeSegOffset = seg.start;
        media.setAttribute("src", blobUrl);
        media.dataset.epMediaLoaded = "";
        delete media.dataset.epMediaDeferred;
        delete media.dataset.epMediaError;
        if (media.nextElementSibling?.matches(".ep-media-placeholder")) media.nextElementSibling.remove();
        media.load();
        await new Promise((resolve, reject) => {
          if (media.readyState >= 1) return resolve();
          const done = () => { clean(); resolve(); };
          const err = () => { clean(); reject(new Error("segment-load")); };
          const timer = scope.timeout(() => { clean(); resolve(); }, 8000);
          const o1 = listen(media, "loadedmetadata", done, { once: true });
          const o2 = listen(media, "canplay", done, { once: true });
          const o3 = listen(media, "error", err, { once: true });
          function clean() { timer?.(); o1?.(); o2?.(); o3?.(); }
        });
        if (gen !== segLoadGen || scope.signal.aborted) return false;
        media.defaultPlaybackRate = desiredRate;
        media.playbackRate = desiredRate;
        if (localOffset > 0.05) {
          try { media.currentTime = localOffset; } catch {}
        }
        pending = null;
        segSwitching = false;
        report("");
        if (shouldPlay) await media.play();
        progress();
        buffer();
        playback();
        return true;
      } catch (e) {
        if (gen === segLoadGen) {
          segSwitching = false;
          if (e?.name !== "AbortError") fail(e);
        }
        return false;
      }
    }
    function seekTo(target) {
      preview = null;
      const limit = duration();
      const clamped = limit ? bounded(target, limit) : Math.max(0, Number(target) || 0);
      pending = clamped;
      if (isSegmented()) {
        const shouldPlay = active();
        progress();
        void loadSegmentAt(clamped, shouldPlay);
        return;
      }
      if (activeManifestUrl() && engine.fetchChunked && !chunkLoadedManifest) {
        const shouldPlay = active();
        progress();
        void activateChunkedIfNeeded(clamped, shouldPlay);
        return;
      }
      if (Number.isFinite(media.duration) && media.duration > 0) {
        const nativeTarget = bounded(clamped, media.duration);
        try {
          media.currentTime = nativeTarget;
          if (Math.abs((media.currentTime || 0) - nativeTarget) <= 2 || !media.seekable?.length) {
            pending = null;
          }
        } catch {}
      }
      progress();
    }
    function changeVolume(value) {
      media.volume = bounded(value, 100) / 100;
      media.muted = !media.volume;
      tools();
    }
    function currentFullscreenEl() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    }
    function isInPip() {
      return document.pictureInPictureElement === media || media.webkitPresentationMode === "picture-in-picture";
    }
    function tools() {
      if (media.volume) lastVolume = media.volume;
      const muted = media.muted || !media.volume;
      const value = muted ? 0 : Math.round(media.volume * 100);
      name(sound, muted ? unmute : mute);
      setIcon(sound, muted ? "muted" : value < 50 ? "volumeLow" : "volume");
      sound.setAttribute("aria-pressed", String(muted));
      level.show(value, 100, value + "%");
      text(tempo, media.playbackRate + "×");
      name(tempo, speed + " " + tempo.textContent);
      repeat.setAttribute("aria-pressed", String(media.loop));
      const fsEl = currentFullscreenEl();
      const isFull = fsEl === stageWrap || fsEl === wrapper || fsEl === media;
      name(full, isFull ? exitFullscreen : fullscreen);
      full.setAttribute("aria-pressed", String(isFull));
      setIcon(full, isFull ? "exitFullscreen" : "fullscreen");
      const inPip = isInPip();
      name(pop, inPip ? exitPip : pip);
      pop.setAttribute("aria-pressed", String(inPip));
      pop.disabled = false;
      if (group) back.hidden = skip.hidden = list().length < 2;
    }
    function captionDisplay(activate) {
      const selected = captionsList[captionIndex];
      const activeLabel = selected?.label || selected?.srclang || off;
      name(cc, captions + " (" + activeLabel + ")");
      cc.setAttribute("aria-pressed", String(Boolean(selected)));
      if (activate) for (const track of captionsList) {
        if (track.track) track.track.mode = track === selected ? "showing" : "disabled";
      }
    }
    function playback() {
      const kind = error ? "retry" : requested ? "cancel" : active() ? "pause" : "play";
      const label = error ? retry : requested ? cancel : active() ? pause : play;
      name(action, label);
      action.dataset.action = kind;
      setIcon(action, kind);
      wrapper.toggleAttribute("data-ep-playing", active());
      wrapper.toggleAttribute("data-ep-loading", requested);
      if (stageWrap) {
        stageWrap.toggleAttribute("data-ep-playing", active());
        stageWrap.toggleAttribute("data-ep-loading", requested);
        wakeChrome();
      }
    }
    let chunkObjectUrl = null;
    let chunkLoadedManifest = null;
    let chunkPromise = null;
    function activeManifestUrl() {
      return recording?.manifest || media.dataset.epManifest || "";
    }
    async function activateChunkedIfNeeded(initialSeek = null, autoPlay = false) {
      const manifestUrl = activeManifestUrl();
      if (!manifestUrl || !engine.fetchChunked) return false;
      if (isSegmented() && chunkLoadedManifest === manifestUrl) {
        const t = initialSeek ?? pending ?? globalTime();
        return loadSegmentAt(t, autoPlay);
      }
      if (chunkLoadedManifest === manifestUrl && chunkObjectUrl) {
        if (media.getAttribute("src") !== chunkObjectUrl) {
          media.setAttribute("src", chunkObjectUrl);
          media.load();
        }
        return true;
      }
      if (!chunkPromise) {
        chunkPromise = engine.fetchChunked(manifestUrl, {
          signal: scope.signal
        }).then(async (result) => {
          chunkLoadedManifest = manifestUrl;
          if (result.manifest?.strategy === "time-segments" && result.manifest.segments?.length) {
            segLoader = result;
            const startAt = initialSeek ?? pending ?? 0;
            await loadSegmentAt(startAt, autoPlay);
            captionDisplay(true);
            return true;
          }
          if (chunkObjectUrl) URL.revokeObjectURL(chunkObjectUrl);
          chunkObjectUrl = result.createObjectUrl();
          media.setAttribute("src", chunkObjectUrl);
          media.dataset.epMediaLoaded = "";
          delete media.dataset.epMediaDeferred;
          delete media.dataset.epMediaError;
          if (media.nextElementSibling?.matches(".ep-media-placeholder")) media.nextElementSibling.remove();
          media.load();
          captionDisplay(true);
          report("");
          return true;
        }).finally(() => { chunkPromise = null; });
      }
      return chunkPromise;
    }
    scope.cleanup(() => {
      if (chunkObjectUrl) {
        URL.revokeObjectURL(chunkObjectUrl);
        chunkObjectUrl = null;
      }
      revokeSegBlobs();
    });
    function activate() {
      if (activeManifestUrl() && engine.fetchChunked) {
        void activateChunkedIfNeeded();
        return;
      }
      let changed = false;
      if (recording && address(media) !== recording.src) {
        media.setAttribute("src", recording.src);
        changed = true;
      }
      for (const node of sources) {
        for (const [attribute, data] of [["src","epMediaSrc"],["poster","epMediaPoster"]]) {
          if (node.dataset[data] && !node.hasAttribute(attribute)) {
            node.setAttribute(attribute, node.dataset[data]);
            changed = true;
          }
        }
      }
      if (changed || error || media.error) {
        media.dataset.epMediaLoaded = "";
        delete media.dataset.epMediaDeferred;
        delete media.dataset.epMediaError;
        if (media.nextElementSibling?.matches(".ep-media-placeholder")) media.nextElementSibling.remove();
        media.load();
      }
      captionDisplay(true);
    }
    async function ensureLoadedMetadata() {
      if (media.readyState > 0) return;
      if (activeManifestUrl() && engine.fetchChunked) await activateChunkedIfNeeded();
      else activate();
      if (media.readyState > 0) return;
      return new Promise((resolve, reject) => {
        const done = () => { cleanup(); resolve(); };
        const err = () => { cleanup(); reject(new Error("load")); };
        const cancelTimer = scope.timeout(() => { cleanup(); reject(new Error("timeout")); }, 12000);
        const off1 = listen(media, "loadedmetadata", done, { once: true });
        const off2 = listen(media, "canplay", done, { once: true });
        const off3 = listen(media, "error", err, { once: true });
        function cleanup() { cancelTimer?.(); off1?.(); off2?.(); off3?.(); }
      });
    }
    function fail(reason) {
      requested = false;
      error = reason?.name !== "NotAllowedError";
      report(error ? failed : blocked);
      playback();
    }
    async function start() {
      const task = ++generation;
      try {
        requested = true;
        error = false;
        report(loading);
        playback();
        if (activeManifestUrl() && engine.fetchChunked) {
          await activateChunkedIfNeeded(pending ?? (isSegmented() ? globalTime() : 0), true);
          if (task !== generation) return;
          if (isSegmented()) {
            requested = false;
            report("");
            playback();
            return;
          }
        } else {
          activate();
        }
        if (media.ended) {
          try { media.currentTime = 0; } catch {}
        }
        await media.play();
        if (task !== generation) return;
        requested = false;
        report("");
        playback();
      } catch (reason) {
        if (task !== generation) return;
        if (reason?.name !== "AbortError") return fail(reason);
        requested = false;
        report("");
        playback();
      }
    }
    function stop() {
      generation++;
      const cancelLoad = requested && !media.readyState;
      requested = false;
      media.pause();
      if (cancelLoad) media.load();
      report("");
      playback();
    }
    const toggle = () => active() && !error ? stop() : start();

    async function toggleFullscreen() {
      try {
        if (currentFullscreenEl()) {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
        } else {
          const target = fullscreenTarget();
          if (target.requestFullscreen) await target.requestFullscreen();
          else if (target.webkitRequestFullscreen) await target.webkitRequestFullscreen();
          else if (media.webkitEnterFullscreen) media.webkitEnterFullscreen();
          else report(unavailable);
        }
      } catch { report(unavailable); }
      tools();
    }

    async function togglePip() {
      try {
        if (document.pictureInPictureElement === media) {
          await document.exitPictureInPicture();
        } else if (media.webkitPresentationMode === "picture-in-picture") {
          media.webkitSetPresentationMode("inline");
        } else {
          await ensureLoadedMetadata();
          if (typeof media.requestPictureInPicture === "function") await media.requestPictureInPicture();
          else if (typeof media.webkitSetPresentationMode === "function") media.webkitSetPresentationMode("picture-in-picture");
          else report(unavailable);
        }
      } catch { report(unavailable); }
      tools();
    }

    function select(track, resume = active()) {
      closeMenu(false);
      position.abort();
      stop();
      pending = preview = null;
      error = false;
      recording = track;
      segLoader = null;
      activeSegIndex = -1;
      activeSegOffset = 0;
      segSwitching = false;
      segLoadGen++;
      chunkLoadedManifest = null;
      revokeSegBlobs();
      if (media.hasAttribute("src")) {
        media.removeAttribute("src");
        media.load();
      }
      wave?.update(track.peaks);
      panel.setAttribute("aria-label", track.title);
      save.href = track.src;
      progress();
      buffer();
      playback();
      if (resume) start();
    }
    function move(delta) {
      if (!group) return delta < 0 ? options.previous?.() : options.next?.();
      const playlist = list();
      const other = playlist[(playlist.indexOf(media) + delta + playlist.length) % playlist.length];
      const target = players.get(other);
      if (!target) return;
      target.items.play.focus();
      target.start();
    }

    listen(action, "click", toggle);
    listen(back, "click", () => move(-1));
    listen(skip, "click", () => move(1));
    listen(repeat, "click", () => { media.loop = !media.loop; tools(); });
    listen(sound, "click", () => {
      if (!media.volume) changeVolume(lastVolume * 100);
      else { media.muted = !media.muted; tools(); }
    });
    listen(tempo, "click", e => {
      e.stopPropagation();
      toggleMenu(speedPopover, tempo, syncSpeedMenu);
    });
    listen(cc, "click", e => {
      e.stopPropagation();
      if (captionsList.length) toggleMenu(captionsPopover, cc, syncCaptionsMenu);
    });
    listen(document, "click", e => {
      if (openMenu && !openMenu.contains(e.target) && e.target !== openTrigger && !openTrigger?.contains?.(e.target)) {
        closeMenu(false);
      }
    });
    for (const track of captionsList) listen(track, "error", () => {
      if (track === captionsList[captionIndex]) {
        captionIndex = -1;
        captionDisplay(true);
        report(missingCaptions);
      }
    });
    if (video) {
      let lastPointerType = "mouse";
      listen(media, "pointerdown", e => { lastPointerType = e.pointerType || "mouse"; });
      listen(media, "click", () => {
        if (openMenu) { closeMenu(false); return; }
        if (lastPointerType === "touch" && stageWrap?.dataset.epIdle === "true") { wakeChrome(); return; }
        toggle();
      });
      listen(media, "dblclick", () => {
        if (openMenu) closeMenu(false);
        toggleFullscreen();
      });
      for (const ev of ["pointermove", "pointerdown", "focusin"]) listen(stageWrap, ev, wakeChrome);
      listen(stageWrap, "pointerleave", () => {
        if (active() && !media.paused && !shouldStayVisible()) stageWrap.dataset.epIdle = "true";
      });
      listen(full, "click", toggleFullscreen);
      listen(pop, "click", togglePip);
      listen(document, "fullscreenchange", tools);
      listen(document, "webkitfullscreenchange", tools);
      listen(media, "enterpictureinpicture", tools);
      listen(media, "leavepictureinpicture", tools);
      listen(media, "webkitpresentationmodechanged", tools);
    }
    const keyTarget = stageWrap || panel;
    listen(keyTarget, "keydown", e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('[role="slider"], [role="menu"]')) return;
      const key = e.key;
      const lower = key.toLowerCase();
      if (key === "Escape" && openMenu) {
        closeMenu(true);
      } else if (key === " " && !e.target.closest?.("button, a")) {
        toggle();
      } else if (key === "ArrowRight" || key === "ArrowLeft") {
        if (duration()) seekTo(bounded((pending ?? globalTime()) + (key === "ArrowRight" ? step : -step), duration()));
      } else if (lower === "j" || lower === "l") {
        if (duration()) seekTo(bounded((pending ?? globalTime()) + (lower === "l" ? 10 : -10), duration()));
      } else if (key === "ArrowUp" || key === "ArrowDown") {
        changeVolume(Math.round((media.muted ? 0 : media.volume * 100) + (key === "ArrowUp" ? 10 : -10)));
      } else if (/^[0-9]$/.test(key) && duration()) {
        seekTo(duration() * Number(key) / 10);
      } else if (lower === "m") {
        sound.click();
      } else if (lower === "k") {
        toggle();
      } else if (lower === "f" && video) {
        toggleFullscreen();
      } else if (lower === "p" && pipSupported) {
        togglePip();
      } else if (lower === "c" && captionsList.length) {
        captionIndex = captionIndex === -1 ? 0 : -1;
        captionDisplay(!!media.readyState || active());
        scope.announce(cc.title);
      } else return;
      e.preventDefault();
      wakeChrome();
    });
    for (const event of ["loadedmetadata","durationchange","canplay"]) listen(media, event, () => {
      if (!isSegmented() && pending != null) seekTo(pending);
      else progress();
      tools();
      buffer();
    });
    listen(media, "timeupdate", progress);
    listen(media, "progress", () => {
      if (!isSegmented() && pending != null && Number.isFinite(media.duration) && media.duration > 0 && media.seekable?.length) {
        const seekEnd = media.seekable.end(media.seekable.length - 1);
        if (seekEnd >= Math.min(pending, media.duration) - 0.5) seekTo(pending);
      }
      buffer();
    });
    listen(media, "seeked", () => {
      if (!isSegmented() && pending != null && Math.abs((media.currentTime || 0) - pending) <= 2) pending = null;
      progress();
      buffer();
    });
    listen(media, "play", playback);
    listen(media, "playing", () => { requested = error = false; report(""); playback(); });
    listen(media, "waiting", () => { if (active() && !segSwitching) report(loading); });
    listen(media, "pause", () => {
      if (!media.paused || segSwitching) return;
      requested = false;
      if (!error) report("");
      playback();
    });
    listen(media, "ended", () => {
      if (isSegmented() && activeSegIndex >= 0) {
        const segs = segLoader.manifest.segments;
        if (activeSegIndex + 1 < segs.length) {
          void loadSegmentAt(segs[activeSegIndex + 1].start, true);
          return;
        }
        if (media.loop) {
          void loadSegmentAt(0, true);
          return;
        }
      }
      requested = false;
      playback();
      if (media.ended && !media.loop) options.ended?.();
    });
    listen(media, "error", () => { if (media.error) fail(); });
    listen(media, "volumechange", tools);
    listen(media, "ratechange", tools);

    const rows = options.controls || (video
      ? (mode === "minimal"
        ? ["previous play next clock mute captions pip fullscreen", "seek"]
        : ["previous play next clock mute volume captions speed pip download fullscreen", "seek"])
      : (mode === "minimal"
        ? ["previous play next seek clock mute captions fullscreen", "chapters"]
        : ["seek", "previous play next clock mute volume speed loop captions pip download fullscreen", "chapters"]));
    const panelRows = video && stageWrap
      ? rows.map(row => row.trim().split(/\s+/).filter(key => key !== "chapters").join(" ")).filter(Boolean)
      : rows;
    arrange(panel, panelRows, items);
    panel.append(state);
    if (video && stageWrap && sections.length && !ssrChapterHost) {
      stageWrap.after(chapterList);
    }
    const controller = { panel, items, start, stop, select, seekTo, active, toggleFullscreen, togglePip, getCurrentTime: () => globalTime() };
    players.set(media, controller);
    scope.cleanup(() => {
      closeMenu(false);
      cancelIdle?.();
      cancelIdle = null;
      generation++;
      players.delete(media);
      emit("media:release", media);
      media.pause();
      if (options.music || !media.isConnected) {
        for (const node of sources) {
          const url = node.getAttribute("src");
          if (url && !options.music) node.dataset.epMediaSrc = url;
          node.removeAttribute("src");
        }
        media.load();
      }
      media.controls = previousControls;
      wrapper.removeAttribute("data-ep-playing");
      wrapper.removeAttribute("data-ep-loading");
      delete media.dataset.epMediaPlayerReady;
      captionsPopover?.menu.remove();
      speedPopover.menu.remove();
      if (stageWrap) {
        if (!ssrChapterHost && chapterList.parentElement === wrapper) chapterList.remove();
        stageWrap.before(media);
        stageWrap.remove();
      } else {
        panel.remove();
      }
    });
    media.controls = false;
    media.dataset.epMediaPlayerReady = "true";
    if (!stageWrap) {
      if (media.parentElement === wrapper && media.after) media.after(panel);
      else wrapper.append(panel);
    }
    captionDisplay(active());
    playback();
    progress();
    tools();
    return controller;
  }

  engine.setState("media", Object.freeze({ mount, arrange, button, format, player: el => players.get(el) }));
  engine.register("media", '[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]', (media, scope) => {
    const opts = {};
    for (const key of ["controls","chapters","peaks","waveform","rates","step"]) {
      const raw = media.getAttribute("data-ep-" + key);
      if (raw) opts[key] = JSON.parse(raw);
    }
    const wrapper = media.closest("figure") || media.parentElement;
    const controller = mount(media, scope, wrapper, opts);
    if (!wrapper.id) return;
    function locate() {
      const anchor = location.hash.slice(1);
      const at = anchor.lastIndexOf("@");
      if (at < 1 || anchor.slice(0, at) !== wrapper.id || !/^\d+(?:\.\d+)?$/.test(anchor.slice(at + 1))) return;
      controller.seekTo(Number(anchor.slice(at + 1)));
      controller.items.play.focus({preventScroll:true});
      wrapper.scrollIntoView({block:"center"});
    }
    scope.listen(window, "hashchange", locate);
    locate();
  });
})();
