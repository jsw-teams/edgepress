(() => {
  const labels = (() => {
    const language = document.documentElement.lang || "en";
    if (/zh-tw|zh-hant/i.test(language)) return { controls: "媒體控制", play: "播放", pause: "暫停", mute: "靜音", unmute: "取消靜音", volume: "音量", position: "播放進度", speed: "速度", captions: "字幕", captionsOff: "關閉字幕", fullscreen: "全螢幕", pip: "子母畫面", download: "下載媒體", previous: "上一段媒體", next: "下一段媒體", repeat: "循環播放", more: "更多播放控制", retry: "重試", loading: "正在載入媒體", failed: "媒體載入失敗", retrying: "正在重試", chapters: "章節" };
    if (/zh/i.test(language)) return { controls: "媒体控制", play: "播放", pause: "暂停", mute: "静音", unmute: "取消静音", volume: "音量", position: "播放进度", speed: "速度", captions: "字幕", captionsOff: "关闭字幕", fullscreen: "全屏", pip: "画中画", download: "下载媒体", previous: "上一段媒体", next: "下一段媒体", repeat: "循环播放", more: "更多播放控制", retry: "重试", loading: "正在加载媒体", failed: "媒体加载失败", retrying: "正在重试", chapters: "章节" };
    return { controls: "Media controls", play: "Play", pause: "Pause", mute: "Mute", unmute: "Unmute", volume: "Volume", position: "Playback position", speed: "Playback speed", captions: "Captions", captionsOff: "Captions off", fullscreen: "Fullscreen", pip: "Picture in picture", download: "Download media", previous: "Previous media", next: "Next media", repeat: "Loop playback", more: "More playback controls", retry: "Retry", loading: "Loading media", failed: "Media failed to load", retrying: "Retrying media", chapters: "Chapters" };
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
    if (text) element.textContent = text;
    return element;
  };
  const iconPaths = {
    play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" stroke="none"/>',
    previous: '<path d="M6 5v14M19 6v12l-10-6z"/>',
    next: '<path d="M18 5v14M5 6v12l10-6z"/>',
    volume: '<path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"/>',
    muted: '<path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="m17 9 5 6m0-6-5 6"/>',
    repeat: '<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>',
    captions: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>',
    fullscreen: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/>',
    pip: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    retry: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9a7 7 0 0 1 12-2L20 12M4 12l2.5 5a7 7 0 0 0 12-2"/>'
  };
  const setIcon = (control, name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.innerHTML = iconPaths[name] || iconPaths.more;
    control.replaceChildren(svg);
  };
  const button = (label, iconName) => {
    const control = make("button", "ep-media-control");
    control.type = "button";
    control.setAttribute("aria-label", label);
    control.title = label;
    setIcon(control, iconName);
    return control;
  };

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
    const transport = make("div", `ep-media-transport${playlist.length < 2 ? " ep-media-transport--single" : ""}`);
    const previous = button(labels.previous, "previous"), next = button(labels.next, "next");
    previous.hidden = next.hidden = playlist.length < 2;
    const play = button(labels.play, "play");
    play.classList.add("ep-media-play");
    const current = make("span", "ep-media-time", "00:00");
    const total = make("span", "ep-media-time", media.dataset.epDurationLabel || format(Number(media.dataset.epDuration)));
    const seek = make("input", "ep-media-seek");
    seek.type = "range"; seek.min = "0"; seek.max = "0"; seek.step = ".1"; seek.disabled = true;
    seek.setAttribute("aria-label", labels.position);
    seek.setAttribute("aria-valuetext", current.textContent);
    transport.append(previous, play, current, seek, total, next);
    controls.append(transport);

    const options = make("details", "ep-media-options");
    const optionsToggle = make("summary", "ep-media-options-toggle");
    optionsToggle.setAttribute("aria-label", labels.more);
    optionsToggle.title = labels.more;
    setIcon(optionsToggle, "more");
    options.append(optionsToggle);
    const optionsPanel = make("div", "ep-media-options-panel");
    const mute = button(labels.mute, "volume");
    mute.setAttribute("aria-pressed", "false");
    const repeat = button(labels.repeat, "repeat");
    repeat.setAttribute("aria-pressed", String(media.loop));
    const volume = make("input", "ep-media-volume");
    volume.type = "range"; volume.min = "0"; volume.max = "1"; volume.step = ".01"; volume.value = String(media.volume);
    volume.setAttribute("aria-label", labels.volume);
    optionsPanel.append(mute, volume);
    const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const speed = button(labels.speed, "more");
    speed.classList.add("ep-media-speed");
    const showSpeed = () => {
      speed.textContent = `${media.playbackRate}×`;
      speed.title = `${labels.speed} ${media.playbackRate}×`;
      speed.setAttribute("aria-label", `${labels.speed} ${media.playbackRate}×`);
    };
    showSpeed();
    optionsPanel.append(speed);

    // Multi-track captions cycling (Off -> Track 1 -> Track 2 -> ...)
    const tracks = [...media.querySelectorAll('track[kind="captions"],track[kind="subtitles"]')];
    const captions = button(labels.captions, "captions");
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
    optionsPanel.append(captions);

    const fullscreen = button(labels.fullscreen, "fullscreen");
    fullscreen.hidden = !(wrapper.requestFullscreen || media.requestFullscreen || document.exitFullscreen);
    optionsPanel.append(fullscreen);
    const pip = button(labels.pip, "pip");
    pip.hidden = !(typeof HTMLVideoElement !== "undefined" && media instanceof HTMLVideoElement && document.pictureInPictureEnabled && media.requestPictureInPicture);
    optionsPanel.append(pip);
    const download = make("a", "ep-media-control ep-media-download");
    setIcon(download, "download");
    download.setAttribute("aria-label", labels.download);
    download.title = labels.download;
    download.setAttribute("download", "");
    const sourceElement = media.querySelector("source[src],source[data-ep-media-src]");
    const source = media.getAttribute("src") || sourceElement?.getAttribute("src") || sourceElement?.dataset.epMediaSrc || "";
    if (source) { download.href = source; optionsPanel.append(download); } else download.hidden = true;
    optionsPanel.append(repeat);
    options.append(optionsPanel);
    controls.append(options);

    // Optional chapter navigation strip
    const chapters = parseChapters(media);
    let chapterButtons = [];
    if (chapters.length) {
      const strip = make("div", "ep-media-chapters");
      strip.setAttribute("role", "list");
      strip.setAttribute("aria-label", labels.chapters);
      chapterButtons = chapters.map((chap) => {
        const btn = make("button", "ep-media-chapter");
        btn.type = "button";
        btn.setAttribute("role", "listitem");
        btn.textContent = `${format(chap.time)} ${chap.title}`;
        btn.addEventListener("click", () => {
          seekTo(chap.time, true);
        });
        strip.append(btn);
        return { chap, btn };
      });
      controls.append(strip);
    }

    // Optional responsive audio waveform/spectrum visualizer
    let waveCanvas = null, waveCtx = null, waveRaf = 0, audioCtx = null, analyser = null, freqBins = null;
    const isAudio = media.tagName === "AUDIO";
    if (isAudio && (media.dataset.epWaveform === "true" || skin === "studio" || skin === "tape") && typeof window.requestAnimationFrame === "function") {
      waveCanvas = make("canvas", "ep-media-waveform");
      waveCanvas.setAttribute("aria-hidden", "true");
      waveCanvas.width = 320;
      waveCanvas.height = 44;
      controls.append(waveCanvas);
      try { waveCtx = waveCanvas.getContext?.("2d") || null; } catch { waveCtx = null; }
    }

    const status = make("span", "ep-media-status", "");
    status.setAttribute("role", "status");
    controls.append(status);
    const retry = button(labels.retry, "retry");
    retry.classList.add("ep-media-retry"); retry.hidden = true;
    controls.append(retry);

    let pendingSeek = null;
    let isSeekingInput = false;

    const drawWave = (playing) => {
      if (!waveCtx || !waveCanvas) return;
      const w = waveCanvas.width, h = waveCanvas.height;
      waveCtx.clearRect(0, 0, w, h);
      const bars = 40;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (bars - 1)) / bars);
      const color = (window.getComputedStyle?.(controls)?.getPropertyValue("--ep-color-brand") || "").trim() || "#1352e2";
      const muted = (window.getComputedStyle?.(controls)?.getPropertyValue("--ep-color-border-strong") || "").trim() || "#99a3b0";
      const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration) || 1;
      const prog = Math.min(1, Math.max(0, (media.currentTime || 0) / dur));
      if (analyser && freqBins && playing) analyser.getByteFrequencyData(freqBins);
      const t = performance.now() * 0.004;
      for (let i = 0; i < bars; i++) {
        let amp = 0.16 + 0.12 * Math.sin(i * 0.65);
        if (playing) {
          if (freqBins) amp = Math.max(0.12, freqBins[Math.min(freqBins.length - 1, Math.floor(i * freqBins.length / bars))] / 255);
          else amp = 0.2 + 0.7 * Math.abs(Math.sin(t + i * 0.42) * Math.cos(t * 0.6 + i * 0.19));
        }
        const bh = Math.max(4, amp * (h - 6));
        waveCtx.fillStyle = (i / bars) <= prog ? color : muted;
        waveCtx.fillRect(i * (barW + gap), (h - bh) / 2, barW, bh);
      }
      if (playing && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        waveRaf = requestAnimationFrame(() => drawWave(!media.paused && !media.ended));
      } else {
        waveRaf = 0;
      }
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
      seek.style.setProperty("--ep-media-progress", `${known ? Math.min(100, Math.max(0, position / duration * 100)) : 0}%`);
      const playing = !media.paused && !media.ended;
      wrapper.toggleAttribute?.("data-ep-playing", playing);
      setIcon(play, playing ? "pause" : "play");
      play.setAttribute("aria-label", playing ? labels.pause : labels.play);
      play.setAttribute("aria-pressed", String(playing));
      mute.setAttribute("aria-pressed", String(media.muted));
      mute.setAttribute("aria-label", media.muted ? labels.unmute : labels.mute);
      setIcon(mute, media.muted ? "muted" : "volume");
      showSpeed();
      repeat.setAttribute("aria-pressed", String(media.loop));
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

    // input updates live preview & pendingSeek (without eagerly fetching bytes during scrub);
    // change triggers deferred media load when the user commits a seek before playing.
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
      activeTrackIndex = activeTrackIndex + 1 >= tracks.length ? -1 : activeTrackIndex + 1;
      syncCaptions();
      window.EdgePress?.announce?.(captions.getAttribute("aria-label"));
    });
    fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void (wrapper.requestFullscreen?.() || media.requestFullscreen?.());
    });
    pip.addEventListener("click", () => {
      if (document.pictureInPictureElement) void document.exitPictureInPicture?.();
      else void media.requestPictureInPicture?.();
    });

    // Keyboard shortcuts inside player container
    wrapper.addEventListener?.("keydown", (event) => {
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const key = event.key?.toLowerCase();
      if (key === " " || key === "k") { event.preventDefault(); play.click(); }
      else if (key === "m") { event.preventDefault(); mute.click(); }
      else if (key === "f" && !fullscreen.hidden) { event.preventDefault(); fullscreen.click(); }
      else if (key === "c" && !captions.hidden) { event.preventDefault(); captions.click(); }
      else if (key === "arrowleft" || key === "j") {
        event.preventDefault();
        seekTo(Math.max(0, (media.currentTime || 0) - (key === "j" ? 10 : 5)));
      } else if (key === "arrowright" || key === "l") {
        event.preventDefault();
        const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration) || 0;
        if (dur > 0) seekTo(Math.min(dur, (media.currentTime || 0) + (key === "l" ? 10 : 5)));
      } else if (/^[0-9]$/.test(key)) {
        const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration) || 0;
        if (dur > 0) { event.preventDefault(); seekTo((Number(key) / 10) * dur); }
      }
    });

    const onMediaEvent = () => { applyPendingSeek(); sync(); };
    const mediaEvents = ["loadedmetadata", "durationchange", "timeupdate", "seeked", "play", "pause", "ended", "volumechange", "ratechange", "error"];
    for (const event of mediaEvents) {
      media.addEventListener(event, event === "play" ? onPlay : event === "error" ? onError : onMediaEvent);
    }

    wrapper.append(controls);
    media.controls = false;
    media.dataset.epMediaPlayerReady = "true";
    syncCaptions();
    sync();

    return () => {
      if (waveRaf) cancelAnimationFrame(waveRaf);
      if (audioCtx) { try { void audioCtx.close(); } catch {} audioCtx = null; }
      for (const event of mediaEvents) {
        media.removeEventListener(event, event === "play" ? onPlay : event === "error" ? onError : onMediaEvent);
      }
    };
  }

  if (window.EdgePress?.register) {
    window.EdgePress.register("media-player", "[data-ep-player]", mount);
  } else {
    const start = () => document.querySelectorAll("[data-ep-player]").forEach(mount);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
  }
  Object.defineProperty(window, "EdgePressMedia", { configurable: true, value: Object.freeze({ format, mount }) });
})();
