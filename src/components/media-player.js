(() => {
  const labels = (() => {
    const language = document.documentElement.lang || "en";
    if (/zh-tw|zh-hant/i.test(language)) return { controls: "媒體控制", play: "播放", pause: "暫停", mute: "靜音", unmute: "取消靜音", volume: "音量", position: "播放進度", speed: "速度", captions: "字幕", fullscreen: "全螢幕", pip: "子母畫面", download: "下載媒體", previous: "上一段媒體", next: "下一段媒體", repeat: "循環播放", retry: "重試", loading: "正在載入媒體", failed: "媒體載入失敗", retrying: "正在重試" };
    if (/zh/i.test(language)) return { controls: "媒体控制", play: "播放", pause: "暂停", mute: "静音", unmute: "取消静音", volume: "音量", position: "播放进度", speed: "速度", captions: "字幕", fullscreen: "全屏", pip: "画中画", download: "下载媒体", previous: "上一段媒体", next: "下一段媒体", repeat: "循环播放", retry: "重试", loading: "正在加载媒体", failed: "媒体加载失败", retrying: "正在重试" };
    return { controls: "Media controls", play: "Play", pause: "Pause", mute: "Mute", unmute: "Unmute", volume: "Volume", position: "Playback position", speed: "Playback speed", captions: "Captions", fullscreen: "Fullscreen", pip: "Picture in picture", download: "Download media", previous: "Previous media", next: "Next media", repeat: "Loop playback", retry: "Retry", loading: "Loading media", failed: "Media failed to load", retrying: "Retrying media" };
  })();
  const format = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "—";
    const whole = Math.floor(seconds + .5), hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60), rest = whole % 60;
    return hours ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` : `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  };
  let activeMedia = null;
  document.addEventListener("play", (event) => {
    const current = event.target;
    if (!(current instanceof HTMLMediaElement)) return;
    for (const candidate of document.querySelectorAll("audio,video")) if (candidate !== current && !candidate.paused) candidate.pause();
  }, true);
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  };
  const button = (label, content = label) => {
    const control = make("button", "ep-media-control", content);
    control.type = "button";
    control.setAttribute("aria-label", label);
    return control;
  };
  function mount(media) {
    if (media.dataset.epMediaPlayerReady || ["native", "none"].includes(media.dataset.epPlayerMode)) return;
    const wrapper = media.closest("figure") || media.parentElement;
    if (!wrapper) return;
    const mode = media.dataset.epPlayerMode || "custom";
    const controls = make("div", `ep-media-controls ep-media-controls--${mode}`);
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", media.getAttribute("aria-label") || labels.controls);
    const playlist = [...document.querySelectorAll('[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]')];
    const transport = make("div", `ep-media-transport${playlist.length < 2 ? " ep-media-transport--single" : ""}`);
    const previous = button(labels.previous, "‹"), next = button(labels.next, "›");
    previous.hidden = next.hidden = playlist.length < 2;
    const play = button(labels.play, "▶");
    play.classList.add("ep-media-play");
    const current = make("span", "ep-media-time", "00:00");
    const total = make("span", "ep-media-time", media.dataset.epDurationLabel || format(Number(media.dataset.epDuration)));
    const seek = make("input", "ep-media-seek");
    seek.type = "range"; seek.min = "0"; seek.max = "0"; seek.step = ".1"; seek.disabled = true;
    seek.setAttribute("aria-label", labels.position);
    seek.setAttribute("aria-valuetext", current.textContent);
    transport.append(previous, play, current, seek, total, next);
    controls.append(transport);
    const options = make("div", "ep-media-options");
    const mute = button(labels.mute, "◖))");
    mute.setAttribute("aria-pressed", "false");
    const repeat = button(labels.repeat, "↻");
    repeat.setAttribute("aria-pressed", String(media.loop));
    const volume = make("input", "ep-media-volume");
    volume.type = "range"; volume.min = "0"; volume.max = "1"; volume.step = ".01"; volume.value = String(media.volume);
    volume.setAttribute("aria-label", labels.volume);
    options.append(mute, volume);
    const speedLabel = make("label", "ep-media-speed-label", labels.speed);
    const speed = make("select", "ep-media-speed");
    for (const rate of ["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"]) {
      const option = make("option", "", `${rate}×`); option.value = rate; option.selected = rate === "1"; speed.append(option);
    }
    speedLabel.append(speed); options.append(speedLabel);
    const tracks = [...media.querySelectorAll('track[kind="captions"],track[kind="subtitles"]')];
    const captions = button(labels.captions, "CC");
    captions.setAttribute("aria-pressed", "false");
    captions.hidden = tracks.length === 0;
    options.append(captions);
    const fullscreen = button(labels.fullscreen, "⛶");
    fullscreen.hidden = !(wrapper.requestFullscreen || media.requestFullscreen || document.exitFullscreen);
    options.append(fullscreen);
    const pip = button(labels.pip, "▣");
    pip.hidden = !(media instanceof HTMLVideoElement && document.pictureInPictureEnabled && media.requestPictureInPicture);
    options.append(pip);
    const download = make("a", "ep-media-control ep-media-download", "↓");
    download.setAttribute("aria-label", labels.download);
    download.title = labels.download;
    download.setAttribute("download", "");
    const sourceElement = media.querySelector("source[src],source[data-ep-media-src]");
    const source = media.getAttribute("src") || sourceElement?.getAttribute("src") || sourceElement?.dataset.epMediaSrc || "";
    if (source) { download.href = source; options.append(download); } else download.hidden = true;
    options.append(repeat);
    controls.append(options);
    const status = make("span", "ep-media-status", "");
    status.setAttribute("role", "status");
    controls.append(status);
    const retry = button(labels.retry, labels.retry);
    retry.classList.add("ep-media-retry"); retry.hidden = true;
    controls.append(retry);

    const sync = () => {
      const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Number(media.dataset.epDuration);
      const known = Number.isFinite(duration) && duration > 0;
      if (Number.isFinite(media.duration) && media.duration > 0) total.textContent = format(media.duration);
      else if (known) total.textContent = media.dataset.epDurationLabel || format(duration);
      const position = Number.isFinite(media.currentTime) ? media.currentTime : 0;
      current.textContent = format(position);
      seek.setAttribute("aria-valuetext", `${current.textContent} / ${total.textContent}`);
      seek.disabled = !known;
      seek.max = known ? String(duration) : "0";
      seek.value = known ? String(Math.min(position, duration)) : "0";
      seek.style.setProperty("--ep-media-progress", `${known ? Math.min(100, Math.max(0, position / duration * 100)) : 0}%`);
      const playing = !media.paused && !media.ended;
      play.textContent = playing ? "Ⅱ" : "▶";
      play.setAttribute("aria-label", playing ? labels.pause : labels.play);
      play.setAttribute("aria-pressed", String(playing));
      mute.setAttribute("aria-pressed", String(media.muted));
      mute.setAttribute("aria-label", media.muted ? labels.unmute : labels.mute);
      mute.textContent = media.muted ? "◖×" : "◖))";
      repeat.setAttribute("aria-pressed", String(media.loop));
      volume.disabled = media.muted;
      if (media.muted) volume.value = "0";
      else volume.value = String(media.volume);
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
    const onPlay = () => {
      if (activeMedia && activeMedia !== media) activeMedia.pause();
      activeMedia = media; status.textContent = ""; retry.hidden = true; sync();
    };
    const onError = () => { status.textContent = labels.failed; retry.hidden = false; sync(); };
    play.addEventListener("click", () => {
      if (media.paused) { activateDeferredMedia(); status.textContent = labels.loading; void media.play().catch(() => { status.textContent = labels.failed; retry.hidden = false; }); }
      else media.pause();
    });
    const selectTrack = (delta) => {
      const index = playlist.indexOf(media);
      const destination = playlist[index + delta];
      if (destination) { activateDeferredMedia(destination); void destination.play().catch(() => {}); }
    };
    previous.addEventListener("click", () => selectTrack(-1));
    next.addEventListener("click", () => selectTrack(1));
    repeat.addEventListener("click", () => { media.loop = !media.loop; sync(); });
    retry.addEventListener("click", () => { status.textContent = labels.retrying; retry.hidden = true; activateDeferredMedia(); media.load(); void media.play().catch(() => { status.textContent = labels.failed; retry.hidden = false; }); });
    let pendingSeek = null;
    const applyPendingSeek = () => {
      if (pendingSeek === null || !Number.isFinite(media.duration) || media.duration <= 0) return;
      const destination = Math.min(media.duration, Math.max(0, pendingSeek));
      pendingSeek = null;
      try { media.currentTime = destination; } catch { pendingSeek = destination; }
    };
    seek.addEventListener("input", () => {
      if (seek.disabled) return;
      const destination = Number(seek.value);
      if (!Number.isFinite(media.duration) || media.duration <= 0) { pendingSeek = destination; status.textContent = labels.loading; return; }
      try { media.currentTime = destination; } catch { pendingSeek = destination; }
    });
    mute.addEventListener("click", () => { media.muted = !media.muted; sync(); });
    volume.addEventListener("input", () => { media.volume = Number(volume.value); media.muted = media.volume === 0; sync(); });
    speed.addEventListener("change", () => { media.playbackRate = Number(speed.value); });
    captions.addEventListener("click", () => {
      const showing = tracks.some((track) => track.track.mode === "showing");
      for (const track of tracks) track.track.mode = showing ? "disabled" : "showing";
      captions.setAttribute("aria-pressed", String(!showing));
    });
    fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void (wrapper.requestFullscreen?.() || media.requestFullscreen?.());
    });
    pip.addEventListener("click", () => { if (document.pictureInPictureElement) void document.exitPictureInPicture?.(); else void media.requestPictureInPicture?.(); });
    for (const event of ["loadedmetadata", "durationchange", "timeupdate", "seeked", "play", "pause", "ended", "volumechange", "ratechange", "error"]) {
      media.addEventListener(event, event === "play" ? onPlay : event === "error" ? onError : () => { applyPendingSeek(); sync(); });
    }
    wrapper.append(controls);
    media.controls = false;
    media.dataset.epMediaPlayerReady = "true";
    sync();
  }
  const start = () => document.querySelectorAll("[data-ep-player]").forEach(mount);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
  Object.defineProperty(window, "EdgePressMedia", { configurable: true, value: Object.freeze({ format, mount }) });
})();
