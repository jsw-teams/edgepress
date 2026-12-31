(() => {
  const labels = (() => {
    const language = document.documentElement.lang || "en";
    if (/zh-tw|zh-hant/i.test(language)) return { controls: "媒體控制", play: "播放", pause: "暫停", mute: "靜音", unmute: "取消靜音", volume: "音量", position: "播放進度", speed: "速度", captions: "字幕", captionsOff: "關閉字幕", fullscreen: "全螢幕", pip: "子母畫面", download: "下載", previous: "上一段", next: "下一段", repeat: "循環", retry: "重試", loading: "正在載入媒體", failed: "媒體載入失敗", retrying: "正在重試", chapters: "章節" };
    if (/zh/i.test(language)) return { controls: "媒体控制", play: "播放", pause: "暂停", mute: "静音", unmute: "取消静音", volume: "音量", position: "播放进度", speed: "速度", captions: "字幕", captionsOff: "关闭字幕", fullscreen: "全屏", pip: "画中画", download: "下载", previous: "上一段", next: "下一段", repeat: "循环", retry: "重试", loading: "正在加载媒体", failed: "媒体加载失败", retrying: "正在重试", chapters: "章节" };
    return { controls: "Media controls", play: "Play", pause: "Pause", mute: "Mute", unmute: "Unmute", volume: "Volume", position: "Playback position", speed: "Speed", captions: "CC", captionsOff: "Captions off", fullscreen: "Full", pip: "PiP", download: "Download", previous: "Prev", next: "Next", repeat: "Loop", retry: "Retry", loading: "Loading media", failed: "Media failed to load", retrying: "Retrying media", chapters: "Chapters" };
  })();

  const format = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "—";
    const whole = Math.floor(seconds + .5), hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60), rest = whole % 60;
    return hours ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` : `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  };

  let activeMedia = null;
  const pauseOthers = (current) => {
    for (const candidate of document.querySelectorAll("audio,video")) {
      if (candidate !== current && !candidate.paused) candidate.pause();
    }
    window.EdgePress?.emit?.("media:play", current);
  };
  document.addEventListener("play", (event) => {
    const current = event.target;
    if (typeof HTMLMediaElement !== "undefined" && !(current instanceof HTMLMediaElement)) return;
    pauseOthers(current);
  }, true);

  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const button = (label, text = label) => {
    const control = make("button", "ep-media-control", text);
    control.type = "button";
    control.setAttribute("aria-label", label);
    control.title = label;
    return control;
  };

  function makeScrubber({ className, min = 0, max = 0, step = 0.1, value = 0, disabled = false, label }) {
    if (window.EdgePress?.createScrubber) {
      return window.EdgePress.createScrubber({ className, min, max, step, value, disabled, label });
    }
    let lo = min, hi = max, cur = value, isDisabled = disabled;
    const el = make("div", className);
    el.setAttribute("role", "slider");
    el.setAttribute("tabindex", isDisabled ? "-1" : "0");
    if (label) el.setAttribute("aria-label", label);
    const track = make("span", "ep-media-rail__track");
    const fill = make("span", "ep-media-rail__fill");
    const thumb = make("span", "ep-media-rail__thumb");
    track.append(fill, thumb);
    el.append(track);
    const sync = () => {
      const span = hi - lo;
      const pct = `${span > 0 ? Math.min(100, Math.max(0, ((cur - lo) / span) * 100)) : 0}%`;
      el.style.setProperty("--ep-media-progress", pct);
      fill.style.inlineSize = pct;
      thumb.style.insetInlineStart = pct;
      el.setAttribute("aria-valuemin", String(lo));
      el.setAttribute("aria-valuemax", String(hi));
      el.setAttribute("aria-valuenow", String(cur));
      el.setAttribute("aria-disabled", String(isDisabled));
      el.setAttribute("tabindex", isDisabled ? "-1" : "0");
    };
    const updateAt = (clientX, commit) => {
      if (isDisabled || hi <= lo) return;
      const rect = el.getBoundingClientRect?.();
      if (!rect || !rect.width) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      cur = lo + ratio * (hi - lo);
      sync();
      if (typeof Event === "function" && typeof el.dispatchEvent === "function") {
        el.dispatchEvent(new Event("input", { bubbles: true }));
        if (commit) el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };
    let dragging = false;
    el.addEventListener("pointerdown", (event) => {
      if (isDisabled || event.button !== 0) return;
      event.preventDefault?.();
      dragging = true;
      el.classList.add?.("is-dragging");
      el.setPointerCapture?.(event.pointerId);
      updateAt(event.clientX, false);
    });
    el.addEventListener("pointermove", (event) => { if (dragging) updateAt(event.clientX, false); });
    const stop = (event) => { if (!dragging) return; dragging = false; el.classList.remove?.("is-dragging"); updateAt(event.clientX, true); };
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", () => { dragging = false; el.classList.remove?.("is-dragging"); });
    el.addEventListener("keydown", (event) => {
      if (isDisabled || hi <= lo) return;
      const delta = Math.max(step, (hi - lo) / 30);
      let next = null;
      if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(hi, cur + delta);
      else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(lo, cur - delta);
      else if (event.key === "Home") next = lo;
      else if (event.key === "End") next = hi;
      if (next === null) return;
      event.preventDefault?.();
      cur = next;
      sync();
      if (typeof Event === "function" && typeof el.dispatchEvent === "function") {
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    Object.defineProperties(el, {
      min: { get: () => String(lo), set: (v) => { lo = Number(v) || 0; sync(); } },
      max: { get: () => String(hi), set: (v) => { hi = Number(v) || 0; sync(); } },
      step: { get: () => String(step), set: (v) => { step = Number(v) || 0.1; } },
      value: { get: () => String(cur), set: (v) => { cur = Math.min(Math.max(lo, hi), Math.max(lo, Number(v) || 0)); sync(); } },
      disabled: { get: () => isDisabled, set: (v) => { isDisabled = Boolean(v); sync(); } }
    });
    sync();
    return el;
  }

  function parseChapters(media) {
    if (!media.dataset.epChapters) return [];
    try {
      const list = JSON.parse(media.dataset.epChapters);
      if (!Array.isArray(list)) return [];
      return list
        .filter((c) => c && Number.isFinite(Number(c.time)) && Number(c.time) >= 0 && typeof c.title === "string")
        .map((c) => ({ time: Number(c.time), title: c.title }))
        .sort((a, b) => a.time - b.time);
    } catch { return []; }
  }

  function mount(media) {
    if (media.dataset.epMediaPlayerReady || ["native", "none"].includes(media.dataset.epPlayerMode)) return;
    const wrapper = media.closest("figure") || media.parentElement;
    if (!wrapper) return;
    const mode = media.dataset.epPlayerMode || "custom";
    const skin = media.dataset.epPlayerSkin || "editorial";
    wrapper.dataset.epMediaSkin = skin;

    const controls = make("div", `ep-media-controls ep-media-controls--${mode} ep-media-controls--skin-${skin}`);
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", media.getAttribute("aria-label") || labels.controls);

    const playlist = [...document.querySelectorAll('[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]')];
    const seek = makeScrubber({ className: "ep-media-seek", min: 0, max: 0, step: 0.1, value: 0, disabled: true, label: labels.position });
    controls.append(seek);

    const bar = make("div", "ep-media-bar");
    const transport = make("div", `ep-media-transport${playlist.length < 2 ? " ep-media-transport--single" : ""}`);
    const previous = button(labels.previous, "←");
    const next = button(labels.next, "→");
    previous.hidden = next.hidden = playlist.length < 2;
    const play = button(labels.play, labels.play);
    play.classList.add("ep-media-play");
    const current = make("span", "ep-media-time", "00:00");
    const divider = make("span", "ep-media-sep", "/");
    const total = make("span", "ep-media-time", media.dataset.epDurationLabel || format(Number(media.dataset.epDuration)));
    transport.append(previous, play, next, current, divider, total);

    const tools = make("div", "ep-media-tools");
    const mute = button(labels.mute, labels.volume);
    mute.setAttribute("aria-pressed", "false");
    const volume = makeScrubber({ className: "ep-media-volume", min: 0, max: 1, step: 0.02, value: media.volume, label: labels.volume });
    const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const speed = button(labels.speed, `${media.playbackRate || 1}×`);
    speed.classList.add("ep-media-speed");
    const showSpeed = () => {
      speed.textContent = `${media.playbackRate || 1}×`;
      speed.title = `${labels.speed} ${media.playbackRate || 1}×`;
      speed.setAttribute("aria-label", `${labels.speed} ${media.playbackRate || 1}×`);
    };
    showSpeed();

    const tracks = [...media.querySelectorAll('track[kind="captions"],track[kind="subtitles"]')];
    const captions = button(labels.captions, labels.captions);
    captions.setAttribute("aria-pressed", "false");
    captions.hidden = tracks.length === 0;
    let activeTrackIndex = tracks.findIndex((t) => t.hasAttribute("default"));
    const syncCaptions = () => {
      if (!tracks.length) return;
      tracks.forEach((t, idx) => {
        if (t.track) t.track.mode = idx === activeTrackIndex ? "showing" : "disabled";
      });
      const active = activeTrackIndex >= 0 ? tracks[activeTrackIndex] : null;
      captions.setAttribute("aria-pressed", String(Boolean(active)));
      const text = active ? `${labels.captions}: ${active.getAttribute("label") || active.getAttribute("srclang") || ""}` : labels.captionsOff;
      captions.setAttribute("aria-label", text);
      captions.title = text;
    };

    const repeat = button(labels.repeat, labels.repeat);
    repeat.setAttribute("role", "switch");
    repeat.setAttribute("aria-checked", String(Boolean(media.loop)));
    const fullscreen = button(labels.fullscreen, labels.fullscreen);
    fullscreen.hidden = !(wrapper.requestFullscreen || media.requestFullscreen || document.exitFullscreen);
    const pip = button(labels.pip, labels.pip);
    pip.hidden = !(typeof HTMLVideoElement !== "undefined" && media instanceof HTMLVideoElement && document.pictureInPictureEnabled && media.requestPictureInPicture);
    const download = make("a", "ep-media-control ep-media-download", labels.download);
    download.setAttribute("aria-label", labels.download);
    download.title = labels.download;
    download.setAttribute("download", "");
    const sourceElement = media.querySelector("source[src],source[data-ep-media-src]");
    const source = media.getAttribute("src") || sourceElement?.getAttribute("src") || sourceElement?.dataset.epMediaSrc || "";
    if (source) download.href = source;
    else download.hidden = true;

    tools.append(mute, volume, speed, captions, repeat, pip, download, fullscreen);
    bar.append(transport, tools);
    controls.append(bar);

    const chapters = parseChapters(media);
    let chapterButtons = [];
    if (chapters.length) {
      const strip = make("div", "ep-media-chapters");
      strip.setAttribute("aria-label", labels.chapters);
      chapterButtons = chapters.map((chap) => {
        const btn = make("button", "ep-media-chapter", `${format(chap.time)} ${chap.title}`);
        btn.type = "button";
        btn.addEventListener("click", () => seekTo(chap.time, true));
        strip.append(btn);
        return { chap, btn };
      });
      controls.append(strip);
    }

    let waveCanvas = null, waveCtx = null, waveRaf = 0, audioCtx = null, analyser = null, freqBins = null;
    if (media.tagName === "AUDIO" && (media.dataset.epWaveform === "true" || skin === "studio" || skin === "tape") && typeof window.requestAnimationFrame === "function") {
      waveCanvas = make("canvas", "ep-media-waveform");
      waveCanvas.setAttribute("aria-hidden", "true");
      waveCanvas.width = 320;
      waveCanvas.height = 36;
      controls.append(waveCanvas);
      try { waveCtx = waveCanvas.getContext?.("2d") || null; } catch { waveCtx = null; }
    }

    const status = make("span", "ep-media-status", "");
    status.setAttribute("role", "status");
    const retry = button(labels.retry, labels.retry);
    retry.classList.add("ep-media-retry");
    retry.hidden = true;
    controls.append(status, retry);

    let pendingSeek = null;
    let isSeekingInput = false;

    const drawWave = (playing) => {
      if (!waveCtx || !waveCanvas) return;
      const w = waveCanvas.width, h = waveCanvas.height;
      waveCtx.clearRect(0, 0, w, h);
      const bars = 48, gap = 3, barW = Math.max(2, (w - gap * (bars - 1)) / bars);
      const color = (window.getComputedStyle?.(controls)?.getPropertyValue("--ep-color-brand") || "").trim() || "#1352e2";
      const muted = (window.getComputedStyle?.(controls)?.getPropertyValue("--ep-color-border-strong") || "").trim() || "#99a3b0";
      const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration) || 1;
      const prog = Math.min(1, Math.max(0, (media.currentTime || 0) / dur));
      if (analyser && freqBins && playing) analyser.getByteFrequencyData(freqBins);
      const t = performance.now() * 0.004;
      for (let i = 0; i < bars; i++) {
        let amp = 0.14 + 0.1 * Math.sin(i * 0.7);
        if (playing) {
          if (freqBins) amp = Math.max(0.12, freqBins[Math.min(freqBins.length - 1, Math.floor(i * freqBins.length / bars))] / 255);
          else amp = 0.2 + 0.72 * Math.abs(Math.sin(t + i * 0.42) * Math.cos(t * 0.6 + i * 0.19));
        }
        const bh = Math.max(2, amp * (h - 4));
        waveCtx.fillStyle = (i / bars) <= prog ? color : muted;
        waveCtx.fillRect(i * (barW + gap), (h - bh) / 2, barW, bh);
      }
      if (playing && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        waveRaf = requestAnimationFrame(() => drawWave(!media.paused && !media.ended));
      } else waveRaf = 0;
    };

    const connectAnalyser = () => {
      if (!waveCtx || audioCtx || typeof window.AudioContext === "undefined") return;
      try {
        audioCtx = new window.AudioContext();
        const srcNode = audioCtx.createMediaElementSource(media);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        freqBins = new Uint8Array(analyser.frequencyBinCount);
        srcNode.connect(analyser);
        analyser.connect(audioCtx.destination);
      } catch { audioCtx = null; analyser = null; }
    };

    const sync = () => {
      const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration);
      const known = Number.isFinite(duration) && duration > 0;
      if (Number.isFinite(media.duration) && media.duration > 0) total.textContent = format(media.duration);
      else if (known) total.textContent = media.dataset.epDurationLabel || format(duration);
      const position = isSeekingInput && pendingSeek !== null
        ? pendingSeek
        : (Number.isFinite(media.currentTime) ? media.currentTime : 0);
      current.textContent = format(position);
      seek.setAttribute("aria-valuetext", `${current.textContent} / ${total.textContent}`);
      seek.disabled = !known;
      seek.max = known ? String(duration) : "0";
      seek.value = known ? String(Math.min(position, duration)) : "0";
      const playing = !media.paused && !media.ended;
      wrapper.toggleAttribute?.("data-ep-playing", playing);
      play.textContent = playing ? labels.pause : labels.play;
      play.setAttribute("aria-label", playing ? labels.pause : labels.play);
      play.setAttribute("aria-pressed", String(playing));
      mute.setAttribute("aria-pressed", String(media.muted));
      mute.setAttribute("aria-label", media.muted ? labels.unmute : labels.mute);
      mute.textContent = media.muted ? labels.mute : labels.volume;
      showSpeed();
      repeat.setAttribute("aria-checked", String(Boolean(media.loop)));
      volume.disabled = media.muted;
      volume.value = media.muted ? "0" : String(media.volume);
      if (chapterButtons.length) {
        let activeIdx = -1;
        for (let i = 0; i < chapterButtons.length; i++) {
          if (position >= chapterButtons[i].chap.time - 0.25) activeIdx = i;
        }
        chapterButtons.forEach(({ btn }, idx) => btn.setAttribute("aria-current", idx === activeIdx ? "true" : "false"));
      }
      if (waveCtx) {
        if (playing && !waveRaf) drawWave(true);
        else if (!playing) drawWave(false);
      }
    };

    const activateDeferredMedia = (target = media) => {
      let changed = false;
      for (const element of [target, ...target.querySelectorAll("source")]) {
        for (const [attribute, name] of [["src", "epMediaSrc"], ["poster", "epMediaPoster"]]) {
          if (element.dataset[name] && !element.hasAttribute(attribute)) {
            element.setAttribute(attribute, element.dataset[name]);
            changed = true;
          }
        }
      }
      if (!changed) return;
      target.dataset.epMediaLoaded = "";
      delete target.dataset.epMediaDeferred;
      delete target.dataset.epMediaError;
      if (target.nextElementSibling?.matches?.(".ep-media-placeholder")) target.nextElementSibling.remove();
      target.load();
    };

    const applyPendingSeek = () => {
      if (pendingSeek === null || !Number.isFinite(media.duration) || media.duration <= 0) return;
      const destination = Math.min(media.duration, Math.max(0, pendingSeek));
      pendingSeek = null;
      isSeekingInput = false;
      try { media.currentTime = destination; } catch { pendingSeek = destination; }
    };

    const seekTo = (destination, autoplay = false) => {
      if (!Number.isFinite(destination) || destination < 0) return;
      if (!Number.isFinite(media.duration) || media.duration <= 0) {
        pendingSeek = destination;
        activateDeferredMedia();
        status.textContent = labels.loading;
        if (autoplay) void media.play().catch(() => {});
        sync();
        return;
      }
      try { media.currentTime = Math.min(media.duration, destination); } catch { pendingSeek = destination; }
      if (autoplay && media.paused) void media.play().catch(() => {});
      sync();
    };

    const onPlay = () => {
      if (activeMedia && activeMedia !== media) activeMedia.pause();
      activeMedia = media;
      pauseOthers(media);
      if (audioCtx?.state === "suspended") void audioCtx.resume().catch(() => {});
      status.textContent = "";
      retry.hidden = true;
      sync();
    };
    const onError = () => { status.textContent = labels.failed; retry.hidden = false; sync(); };

    play.addEventListener("click", () => {
      if (media.paused) {
        activateDeferredMedia();
        connectAnalyser();
        status.textContent = labels.loading;
        void media.play().catch(() => { status.textContent = labels.failed; retry.hidden = false; });
      } else media.pause();
    });
    const selectTrack = (delta) => {
      const index = playlist.indexOf(media);
      const destination = playlist[index + delta];
      if (destination) { activateDeferredMedia(destination); void destination.play().catch(() => {}); }
    };
    previous.addEventListener("click", () => selectTrack(-1));
    next.addEventListener("click", () => selectTrack(1));
    repeat.addEventListener("click", () => { media.loop = !media.loop; sync(); });
    retry.addEventListener("click", () => {
      status.textContent = labels.retrying;
      retry.hidden = true;
      activateDeferredMedia();
      media.load();
      void media.play().catch(() => { status.textContent = labels.failed; retry.hidden = false; });
    });

    seek.addEventListener("input", () => {
      if (seek.disabled) return;
      const destination = Number(seek.value);
      if (!Number.isFinite(media.duration) || media.duration <= 0) {
        pendingSeek = destination;
        isSeekingInput = true;
        current.textContent = format(destination);
        const est = Number(media.dataset.epDuration);
        if (Number.isFinite(est) && est > 0) {
          seek.style.setProperty("--ep-media-progress", `${Math.min(100, Math.max(0, destination / est * 100))}%`);
        }
        status.textContent = labels.loading;
        return;
      }
      try { media.currentTime = destination; } catch { pendingSeek = destination; }
    });
    seek.addEventListener("change", () => {
      isSeekingInput = false;
      if (pendingSeek !== null && (!Number.isFinite(media.duration) || media.duration <= 0)) {
        activateDeferredMedia();
      }
    });

    mute.addEventListener("click", () => { media.muted = !media.muted; sync(); });
    volume.addEventListener("input", () => { media.volume = Number(volume.value); media.muted = media.volume === 0; sync(); });
    speed.addEventListener("click", () => {
      const index = rates.findIndex((rate) => rate === media.playbackRate);
      media.playbackRate = rates[(index + 1 + rates.length) % rates.length];
      showSpeed();
    });
    captions.addEventListener("click", () => {
      if (!tracks.length) return;
      activeTrackIndex = activeTrackIndex >= tracks.length - 1 ? -1 : activeTrackIndex + 1;
      syncCaptions();
    });
    fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
      else if (wrapper.requestFullscreen) void wrapper.requestFullscreen().catch(() => {});
      else if (media.requestFullscreen) void media.requestFullscreen().catch(() => {});
    });
    pip.addEventListener("click", () => {
      if (document.pictureInPictureElement) void document.exitPictureInPicture?.().catch(() => {});
      else void media.requestPictureInPicture?.().catch(() => {});
    });

    for (const event of ["loadedmetadata", "durationchange", "timeupdate", "pause", "ended", "volumechange", "ratechange"]) {
      media.addEventListener(event, () => {
        if (event === "loadedmetadata" || event === "durationchange") applyPendingSeek();
        sync();
      });
    }
    media.addEventListener("play", onPlay);
    media.addEventListener("error", onError);
    media.controls = false;
    media.dataset.epMediaPlayerReady = "true";
    wrapper.append(controls);
    syncCaptions();
    sync();
  }

  const init = () => {
    for (const el of document.querySelectorAll("[data-ep-player]")) mount(el);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
