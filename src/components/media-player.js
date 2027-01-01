(() => {
  const engine = window.EdgePress;
  const { element: el } = engine;
  const [controls, play, pause, mute, unmute, volume, seek, speed, loop, captions, off, fullscreen, pip, download,
    previous, next, chapters, loading, failed, retry, blocked, unavailable, cancel, missingCaptions] = engine.messages({
      en: ["Media controls","Play","Pause","Mute","Unmute","Volume","Playback position","Speed","Loop","Captions","Off","Fullscreen","Picture in picture","Download","Previous","Next","Chapters","Loading…","Cannot load media","Retry","Press play to resume","Unavailable","Cancel","Captions unavailable"],
      "zh-CN": ["媒体控制","播放","暂停","静音","取消静音","音量","播放进度","速度","循环","字幕","关闭","全屏","画中画","下载","上一段","下一段","章节","加载中…","媒体加载失败","重试","请按播放继续","暂不可用","取消","字幕加载失败"],
      "zh-TW": ["媒體控制","播放","暫停","靜音","取消靜音","音量","播放進度","速度","循環","字幕","關閉","全螢幕","子母畫面","下載","上一段","下一段","章節","載入中…","媒體載入失敗","重試","請按播放繼續","暫時無法使用","取消","字幕載入失敗"],
      ja: ["メディア操作","再生","一時停止","消音","消音を解除","音量","再生位置","再生速度","リピート","字幕","オフ","全画面","ピクチャーインピクチャー","ダウンロード","前へ","次へ","チャプター","読込中…","読込に失敗しました","再試行","再生してください","使用できません","キャンセル","字幕を取得できません"]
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
    ]
  };

  function makeIcon(kind) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ep-media-svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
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

  // Preview while dragging. Commit one seek on release, or cancel it entirely
  // when scrolling, losing capture, or switching recordings.
  function slider(scope, part, label, step, commit, preview) {
    const node = el("div", "ep-media-slider ep-media-" + part);
    node.dataset.epPart = part;
    name(node, label);
    node.setAttribute("role", "slider");
    node.setAttribute("aria-valuemin", "0");
    const rail = el("span", "ep-media-rail");
    rail.append(el("span","ep-media-buffer"), el("span","ep-media-fill"), el("span","ep-media-thumb"));
    node.append(rail);
    let pointer = null, rtl = false, value = 0, max = 0, previousValue;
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
    function position(e) {
      const box = node.getBoundingClientRect();
      const fraction = box.width ? bounded((e.clientX - box.left) / box.width, 1) : 0;
      return max * (rtl ? 1 - fraction : fraction);
    }
    function abort() {
      if (pointer === null) return;
      const id = pointer;
      pointer = null;
      node.classList.remove("is-dragging");
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
      if (preview) preview(null);
      else commit(previousValue);
    }
    scope.listen(node, "pointerdown", e => {
      if (!max || e.button !== 0 || pointer !== null) return;
      e.preventDefault();
      node.focus({ preventScroll:true });
      node.setPointerCapture(e.pointerId);
      node.classList.add("is-dragging");
      pointer = e.pointerId;
      previousValue = value;
      rtl = getComputedStyle(node).direction === "rtl";
      (preview || commit)(position(e));
    });
    scope.listen(node, "pointermove", e => {
      if (pointer === e.pointerId) (preview || commit)(position(e));
    });
    for (const event of ["lostpointercapture", "pointercancel"]) {
      scope.listen(node, event, e => { if (pointer === e.pointerId) abort(); });
    }
    scope.listen(node, "pointerup", e => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      node.classList.remove("is-dragging");
      commit(position(e));
    });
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
    function draw() {
      if (!context || !visible || !values?.length) return;
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      const style = getComputedStyle(seekBar);
      context.fillStyle = style.color;
      const count = Math.min(values.length, Math.floor(width / 4));
      for (let i = 0; i < count; i++) {
        const h = bounded(values[Math.floor(i * values.length / count)], 1) * height;
        context.globalAlpha = (i + .5) / count <= progress ? 1 : .36;
        context.fillRect(i * width / count, (height - h) / 2, width / count * .64, Math.max(2, h));
      }
    }
    function update(data) {
      values = data;
      if (!data?.length) { canvas.remove(); return; }
      if (!canvas.isConnected) seekBar.append(canvas);
      scope.frame(draw);
    }
    scope.resize(seekBar, () => {
      canvas.width = Math.round(seekBar.clientWidth * Math.min(2, devicePixelRatio));
      canvas.height = Math.round(seekBar.clientHeight * 1.5);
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

    // Vector icon controls — zero plain-text button clutter
    const action = button("play", play, "play");
    const clock = el("span", "ep-media-clock");
    const current = el("span", "ep-media-time", "00:00");
    const total = el("span", "ep-media-time", "—");
    clock.dir = "ltr";
    clock.append(current, el("span", "ep-media-sep", "/"), total);
    const sound = button("mute", mute, "volume");
    const tempo = button("speed", speed);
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
    const pop = button("pip", pip, "pip");
    const full = button("fullscreen", fullscreen, "fullscreen");
    const chapterList = el("div", "ep-media-chapters");
    chapterList.setAttribute("role", "group");
    chapterList.setAttribute("aria-label", chapters);
    const sections = options.chapters || [];
    const channel = wrapper.dataset.epLink || wrapper.id || media.id;
    const channelKey = channel && "media:chapter:" + channel;
    if (channelKey) scope.cleanup(() => {
      if (scope.getState(channelKey)?.media === media) scope.setState(channelKey, undefined);
    });
    const chapterButtons = sections.map(section => {
      const node = button("chapter", format(section.time) + " " + section.title);
      listen(node, "click", () => {
        seekTo(section.time);
        if (media.paused) start();
      });
      chapterList.append(node);
      return node;
    });

    // Native-style video stage: clickable video surface + compact bottom gradient bar (no center overlay blocker)
    let stageWrap = null;
    let cancelIdle = null;
    if (video && media.parentElement === wrapper && typeof media.before === "function") {
      stageWrap = el("div", "ep-video-stage");
      media.before(stageWrap);
      stageWrap.append(media, panel);
    }

    const rates = options.rates || [.5, .75, 1, 1.25, 1.5, 1.75, 2];
    const step = options.step || 5;
    const position = slider(scope, "seek", seek, step, seekTo, n => { preview = n; progress(); });
    const level = slider(scope, "volume", volume, 5, changeVolume);
    const wave = options.waveform || options.peaks ? waveform(scope, position.node, media, options.waveform && !options.peaks) : null;
    wave?.update(options.peaks);
    let preview = null, pending = null, generation = 0, requested = false, error = false, chapter = -1;
    let lastVolume = media.volume || 1;
    let recording = null;
    const duration = () => seconds(media.duration) || seconds(Number(recording ? recording.durationSeconds : media.dataset.epDuration));
    const active = () => requested || !media.paused && !media.ended;
    const report = message => text(state, message);
    const items = {
      play:action, seek:position.node, clock, volume:level.node, mute:sound, speed:tempo, loop:repeat,
      previous: group || options.previous ? back : null, next: group || options.next ? skip : null,
      download:save.href ? save : null, chapters:sections.length ? chapterList : null, captions:captionsList.length ? cc : null,
      pip:video && document.pictureInPictureEnabled && media.requestPictureInPicture && !media.disablePictureInPicture ? pop : null,
      fullscreen:video && (wrapper.requestFullscreen || media.webkitEnterFullscreen) ? full : null, ...options.parts
    };

    function wakeChrome() {
      if (!stageWrap) return;
      stageWrap.removeAttribute("data-ep-idle");
      cancelIdle?.();
      cancelIdle = null;
      if (active() && !media.paused) {
        cancelIdle = scope.timeout(() => {
          cancelIdle = null;
          if (active() && !media.paused && !panel.matches(":focus-within")) stageWrap.dataset.epIdle = "true";
        }, 2400);
      }
    }

    function progress() {
      const max = duration();
      const elapsed = preview ?? pending ?? media.currentTime ?? 0;
      text(current, format(elapsed));
      text(total, max ? format(max) : "—");
      position.show(elapsed, max, current.textContent + " / " + total.textContent);
      wave?.progress(max ? elapsed / max : 0);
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
      const ranges = media.buffered;
      for (let i = 0; i < (ranges?.length || 0); i++) {
        if (ranges.start(i) <= media.currentTime && media.currentTime <= ranges.end(i)) end = ranges.end(i);
      }
      position.node.style.setProperty("--ep-media-buffer", percent(end, duration()));
    }
    function seekTo(target) {
      preview = null;
      pending = duration() ? bounded(target, duration()) : target;
      if (Number.isFinite(media.duration) && media.duration > 0) {
        try {
          media.currentTime = bounded(target, media.duration);
          pending = null;
        } catch {}
      }
      progress();
    }
    function changeVolume(value) {
      media.volume = bounded(value, 100) / 100;
      media.muted = !media.volume;
      tools();
    }
    function tools() {
      if (media.volume) lastVolume = media.volume;
      const muted = media.muted || !media.volume;
      const value = muted ? 0 : Math.round(media.volume * 100);
      name(sound, muted ? unmute : mute);
      setIcon(sound, muted ? "muted" : "volume");
      sound.setAttribute("aria-pressed", String(muted));
      level.show(value, 100, value + "%");
      text(tempo, media.playbackRate + "×");
      name(tempo, speed + " " + tempo.textContent);
      repeat.setAttribute("aria-pressed", String(media.loop));
      const isFull = document.fullscreenElement === wrapper || document.fullscreenElement === stageWrap;
      full.setAttribute("aria-pressed", String(isFull));
      setIcon(full, isFull ? "exitFullscreen" : "fullscreen");
      pop.setAttribute("aria-pressed", String(document.pictureInPictureElement === media));
      pop.disabled = !(media.readyState > 0);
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
    function activate() {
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
    function fail(reason) {
      requested = false;
      error = reason?.name !== "NotAllowedError";
      report(error ? failed : blocked);
      playback();
    }
    async function start() {
      const task = ++generation;
      try {
        activate();
        requested = true;
        error = false;
        report(loading);
        playback();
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
    function select(track, resume = active()) {
      position.abort();
      stop();
      pending = preview = null;
      error = false;
      recording = track;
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
    listen(tempo, "click", () => {
      const rate = rates[(rates.indexOf(media.playbackRate) + 1) % rates.length];
      media.defaultPlaybackRate = rate;
      media.playbackRate = rate;
      tools();
    });
    listen(cc, "click", () => {
      captionIndex = captionIndex + 1 < captionsList.length ? captionIndex + 1 : -1;
      captionDisplay(!!media.readyState || active());
      scope.announce(cc.title);
    });
    for (const track of captionsList) listen(track, "error", () => {
      if (track === captionsList[captionIndex]) {
        captionIndex = -1;
        captionDisplay(true);
        report(missingCaptions);
      }
    });
    if (video) {
      listen(media, "click", toggle);
      listen(media, "dblclick", async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else if (wrapper.requestFullscreen) await wrapper.requestFullscreen();
          else media.webkitEnterFullscreen?.();
        } catch {}
      });
      for (const ev of ["pointermove", "pointerdown", "focusin"]) listen(stageWrap, ev, wakeChrome);
      listen(stageWrap, "pointerleave", () => {
        if (active() && !media.paused && !panel.matches(":focus-within")) stageWrap.dataset.epIdle = "true";
      });
      listen(full, "click", async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else if (wrapper.requestFullscreen) await wrapper.requestFullscreen();
          else media.webkitEnterFullscreen();
        } catch { report(unavailable); }
      });
      listen(pop, "click", async () => {
        try {
          if (document.pictureInPictureElement === media) await document.exitPictureInPicture();
          else await media.requestPictureInPicture();
        } catch { report(unavailable); }
      });
      listen(document, "fullscreenchange", tools);
      listen(media, "enterpictureinpicture", tools);
      listen(media, "leavepictureinpicture", tools);
    }
    listen(panel, "keydown", e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('[role="slider"]')) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        if (duration()) seekTo(bounded((pending ?? media.currentTime) + (e.key === "ArrowRight" ? step : -step), duration()));
      } else if (e.key.toLowerCase() === "m") sound.click();
      else if (e.key.toLowerCase() === "k") toggle();
      else if (e.key.toLowerCase() === "f" && video) full.click();
      else if (e.key.toLowerCase() === "c" && captionsList.length) cc.click();
      else return;
      e.preventDefault();
    });
    for (const event of ["loadedmetadata","durationchange","canplay"]) listen(media, event, () => {
      if (pending != null) seekTo(pending);
      else progress();
      tools();
      buffer();
    });
    listen(media, "timeupdate", progress);
    listen(media, "progress", buffer);
    listen(media, "seeked", buffer);
    listen(media, "play", playback);
    listen(media, "playing", () => { requested = error = false; report(""); playback(); });
    listen(media, "waiting", () => { if (active()) report(loading); });
    listen(media, "pause", () => {
      if (!media.paused) return;
      requested = false;
      if (!error) report("");
      playback();
    });
    listen(media, "ended", () => { if (media.ended && !media.loop) options.ended?.(); });
    listen(media, "error", () => { if (media.error) fail(); });
    listen(media, "volumechange", tools);
    listen(media, "ratechange", tools);

    const rows = options.controls || (video
      ? (mode === "minimal"
        ? ["previous play next clock mute captions fullscreen", "seek"]
        : ["previous play next clock mute volume speed loop captions pip download fullscreen", "seek"])
      : (mode === "minimal"
        ? ["previous play next seek clock mute captions fullscreen", "chapters"]
        : ["seek", "previous play next clock mute volume speed loop captions pip download fullscreen", "chapters"]));
    const panelRows = video && stageWrap
      ? rows.map(row => row.trim().split(/\s+/).filter(key => key !== "chapters").join(" ")).filter(Boolean)
      : rows;
    arrange(panel, panelRows, items);
    panel.append(state);
    if (video && stageWrap && sections.length) {
      stageWrap.after(chapterList);
    }
    const controller = { panel, items, start, stop, select, seekTo, active };
    players.set(media, controller);
    scope.cleanup(() => {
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
      if (stageWrap) {
        if (chapterList.parentElement === wrapper) chapterList.remove();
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
