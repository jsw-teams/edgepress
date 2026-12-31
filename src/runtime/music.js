document.addEventListener("DOMContentLoaded", () => {
  const zh = document.documentElement.lang.toLowerCase().startsWith("zh");
  const tw = /(?:-|^)(?:hant|tw|hk|mo)(?:-|$)/i.test(document.documentElement.lang);
  const text = (en, cn, traditional = cn) => zh ? (tw ? traditional : cn) : en;
  const safeSrc = (src) => typeof src === "string" && (/^\/(?!\/)[^\\\s]+$/.test(src) || /^https:\/\/[^\s\\]+$/i.test(src));
  const entries = Object.entries(settings.tracks ?? {}).filter(([, track]) => typeof track?.title === "string" && safeSrc(track.src));
  if (!entries.length || document.querySelector(".ep-listen")) return;

  const skin = ["dock", "bar", "tape", "minimal", "studio"].includes(settings.skin) ? settings.skin : "minimal";
  const make = (tag, className, content) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  };
  const trigger = (className, label, content = label) => {
    const el = make("button", className, content);
    el.type = "button";
    el.setAttribute("aria-label", label);
    el.title = label;
    return el;
  };
  const format = (number) => {
    const seconds = Math.max(0, Math.floor(Number.isFinite(number) ? number : 0));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    return hours
      ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
      : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  };

  function makeHairlineSlider({ className, min = 0, max = 100, step = 0.1, value = 0, label, disabled = false, onInput, onChange }) {
    if (window.EdgePress?.createScrubber) {
      return window.EdgePress.createScrubber({ className, min, max, step, value, label, disabled, onInput, onChange });
    }
    let lo = min, hi = max, cur = value, isDisabled = disabled;
    const el = make("div", `ep-scrubber ${className || ""}`.trim());
    el.setAttribute("role", "slider");
    el.setAttribute("tabindex", isDisabled ? "-1" : "0");
    el.setAttribute("aria-label", label || "");
    const track = make("span", "ep-scrubber__track");
    const fill = make("span", "ep-scrubber__fill");
    const thumb = make("span", "ep-scrubber__thumb");
    track.append(fill, thumb);
    el.append(track);
    const sync = () => {
      const span = hi - lo;
      const pct = `${span > 0 ? Math.min(100, Math.max(0, ((cur - lo) / span) * 100)) : 0}%`;
      el.style.setProperty("--ep-scrubber-progress", pct);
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
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      cur = lo + ratio * (hi - lo);
      sync();
      onInput?.(cur);
      if (commit) onChange?.(cur);
    };
    let dragging = false;
    el.addEventListener("pointerdown", (e) => {
      if (isDisabled || e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      el.classList.add("is-dragging");
      el.setPointerCapture?.(e.pointerId);
      updateAt(e.clientX, false);
    });
    el.addEventListener("pointermove", (e) => { if (dragging) updateAt(e.clientX, false); });
    const stop = (e) => { if (!dragging) return; dragging = false; el.classList.remove("is-dragging"); updateAt(e.clientX, true); };
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", () => { dragging = false; el.classList.remove("is-dragging"); });
    el.addEventListener("keydown", (e) => {
      if (isDisabled || hi <= lo) return;
      const delta = Math.max(step, (hi - lo) / 30);
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(hi, cur + delta);
      else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(lo, cur - delta);
      else if (e.key === "Home") next = lo;
      else if (e.key === "End") next = hi;
      if (next === null) return;
      e.preventDefault();
      cur = next;
      sync();
      onInput?.(cur);
      onChange?.(cur);
    });
    Object.defineProperties(el, {
      min: { get: () => String(lo), set: (v) => { lo = Number(v) || 0; sync(); } },
      max: { get: () => String(hi), set: (v) => { hi = Number(v) || 0; sync(); } },
      value: { get: () => String(cur), set: (v) => { cur = Math.min(Math.max(lo, hi), Math.max(lo, Number(v) || 0)); sync(); } },
      disabled: { get: () => isDisabled, set: (v) => { isDisabled = Boolean(v); sync(); } }
    });
    sync();
    return el;
  }

  const hour = new Date().getHours();
  const timeKey = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const initialKey = [document.documentElement.dataset.seasonalMoment, timeKey].find((key) => entries.some(([id]) => id === key));
  let activeIndex = Math.max(0, entries.findIndex(([id]) => id === initialKey));
  let loopEnabled = true;
  let volumeLevel = Math.min(100, Math.max(0, Number(settings.volume ?? 28))) / 100;
  const rates = [0.75, 1, 1.25, 1.5, 2];
  let rateIndex = 1;

  const dock = make("aside", `ep-listen ep-listen--${skin}`);
  dock.dataset.epSkin = skin;
  dock.setAttribute("aria-label", text("Ambient acoustic strip", "环境音频条", "環境音訊條"));

  // Collapsed architectural hairline bar docked flush to viewport bottom-right
  const mini = make("div", "ep-listen-mini");
  const pulse = make("span", "ep-listen-pulse");
  pulse.setAttribute("aria-hidden", "true");
  pulse.innerHTML = "<i></i><i></i><i></i>";
  const quick = trigger("ep-listen-quick", text("Play", "播放", "播放"), text("Play", "播放", "播放"));
  const trackName = make("span", "ep-listen-mini-title");
  const trackTime = make("span", "ep-listen-mini-time");
  const launch = trigger("ep-listen-launch", text("Expand acoustic strip", "展开音频条", "展開音訊條"), "");
  launch.setAttribute("aria-expanded", "false");
  launch.setAttribute("aria-controls", "ep-listen-panel");
  launch.append(pulse, trackName, trackTime);
  mini.append(quick, launch);

  // Expanded flush full-edge architectural acoustic ribbon (zero card, zero native form controls)
  const panel = make("div", "ep-listen-panel");
  panel.id = "ep-listen-panel";
  panel.hidden = true;

  let audio;
  let generation = 0;
  let requested = false;
  let pendingSeek = null;
  const trackInfo = () => entries[activeIndex][1];

  // Top edge full-width hairline progress scrubber
  const seek = makeHairlineSlider({
    className: "ep-listen-seek",
    min: 0,
    max: 0,
    step: 0.1,
    value: 0,
    disabled: true,
    label: text("Playback position", "播放进度", "播放進度"),
    onInput: (target) => {
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = target;
      } else {
        pendingSeek = target;
        progress();
      }
    },
    onChange: () => {
      if (pendingSeek !== null) void start();
    }
  });

  const body = make("div", "ep-listen-body");
  const transport = make("div", "ep-listen-transport");
  const back = trigger("ep-listen-action", text("Previous track", "上一首", "上一首"), "←");
  const play = trigger("ep-listen-play", text("Play", "播放", "播放"), text("Play", "播放", "播放"));
  const forward = trigger("ep-listen-action", text("Next track", "下一首", "下一首"), "→");
  back.hidden = forward.hidden = entries.length < 2;
  const clock = make("span", "ep-listen-clock");
  const current = make("span", "ep-listen-current", "00:00");
  const sep = make("span", "ep-listen-sep", "/");
  const duration = make("span", "ep-listen-duration", "—");
  clock.append(current, sep, duration);
  transport.append(back, play, forward, clock);

  // Horizontal inline typographic track index (zero <select>)
  const trackRail = make("div", "ep-listen-tracks");
  trackRail.setAttribute("role", "radiogroup");
  trackRail.setAttribute("aria-label", text("Tracks", "曲目", "曲目"));
  const trackButtons = entries.map(([, track], idx) => {
    const btn = trigger("ep-listen-track", track.title, `${String(idx + 1).padStart(2, "0")} ${track.title}`);
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(idx === activeIndex));
    btn.addEventListener("click", () => {
      if (idx === activeIndex) return;
      activeIndex = idx;
      changeTrack();
    });
    trackRail.append(btn);
    return btn;
  });

  // Secondary bare hairline controls (volume rail, speed cycle, loop switch, close)
  const meta = make("div", "ep-listen-meta");
  const volWrap = make("div", "ep-listen-vol");
  const volLabel = make("span", "ep-listen-vol-label", text("Vol", "音量", "音量"));
  const volume = makeHairlineSlider({
    className: "ep-listen-volume",
    min: 0,
    max: 100,
    step: 1,
    value: Math.round(volumeLevel * 100),
    label: text("Volume", "音量", "音量"),
    onInput: (val) => {
      volumeLevel = Math.min(1, Math.max(0, val / 100));
      if (audio) audio.volume = volumeLevel;
    }
  });
  volWrap.append(volLabel, volume);

  const speed = trigger("ep-listen-action ep-listen-speed", text("Playback speed", "播放倍速", "播放倍速"), "1×");
  speed.addEventListener("click", () => {
    rateIndex = (rateIndex + 1) % rates.length;
    const rate = rates[rateIndex];
    speed.textContent = `${rate}×`;
    if (audio) audio.playbackRate = rate;
  });

  const repeat = trigger("ep-listen-switch", text("Loop track", "循环播放", "循環播放"), text("Loop", "循环", "循環"));
  repeat.setAttribute("role", "switch");
  repeat.setAttribute("aria-checked", String(loopEnabled));
  repeat.addEventListener("click", () => {
    loopEnabled = !loopEnabled;
    repeat.setAttribute("aria-checked", String(loopEnabled));
    if (audio) audio.loop = loopEnabled;
  });

  const close = trigger("ep-listen-close", text("Collapse acoustic strip", "收起音频条", "收起音訊條"), "—");
  meta.append(volWrap, speed, repeat, close);

  const live = make("p", "ep-listen-status");
  live.setAttribute("role", "status");
  body.append(transport, trackRail, meta);
  panel.append(seek, body, live);
  dock.append(panel, mini);
  document.body.append(dock);

  function describe() {
    const track = trackInfo();
    trackName.textContent = track.title;
    launch.title = track.title;
    launch.setAttribute("aria-label", text("Expand acoustic strip", "展开音频条", "展開音訊條") + " · " + track.title);
    trackButtons.forEach((btn, idx) => btn.setAttribute("aria-checked", String(idx === activeIndex)));
  }

  function progress() {
    const position = pendingSeek !== null && (!audio || !Number.isFinite(audio.duration)) ? pendingSeek : (audio?.currentTime || 0);
    const actualLength = audio?.duration;
    const known = Number.isFinite(actualLength) && actualLength > 0;
    const declaredLength = Number(trackInfo()?.durationSeconds);
    const totalLength = known ? actualLength : (Number.isFinite(declaredLength) && declaredLength > 0 ? declaredLength : 0);
    seek.disabled = totalLength <= 0;
    seek.max = totalLength > 0 ? String(totalLength) : "0";
    seek.value = String(Math.min(position, totalLength || 0));
    current.textContent = format(position);
    duration.textContent = totalLength > 0 ? (known ? format(actualLength) : trackInfo().durationLabel || format(declaredLength)) : "—";
    trackTime.textContent = duration.textContent !== "—" ? duration.textContent : "";
    seek.setAttribute("aria-valuetext", `${format(position)} / ${duration.textContent}`);
  }

  function playback() {
    const playing = Boolean(audio && !audio.paused && !audio.ended);
    dock.toggleAttribute("data-playing", playing);
    const label = requested ? text("Cancel", "取消", "取消") : playing ? text("Pause", "暂停", "暫停") : text("Play", "播放", "播放");
    for (const control of [play, quick]) {
      control.textContent = label;
      control.setAttribute("aria-label", label);
      control.setAttribute("aria-pressed", String(playing));
      control.title = label;
    }
  }

  function initialize() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "none";
    audio.loop = loopEnabled;
    audio.volume = volumeLevel;
    audio.playbackRate = rates[rateIndex];
    for (const event of ["loadedmetadata", "durationchange", "timeupdate"]) {
      audio.addEventListener(event, () => {
        if (pendingSeek !== null && Number.isFinite(audio.duration) && audio.duration > 0) {
          const target = Math.min(audio.duration, Math.max(0, pendingSeek));
          pendingSeek = null;
          try { audio.currentTime = target; } catch {}
        }
        progress();
      });
    }
    for (const event of ["play", "pause", "ended", "playing"]) audio.addEventListener(event, playback);
    audio.addEventListener("play", () => { window.EdgePress?.emit?.("media:play", audio); });
    audio.addEventListener("ended", () => {
      if (!loopEnabled && entries.length > 1) {
        activeIndex = (activeIndex + 1) % entries.length;
        describe();
        void start();
      }
    });
    audio.addEventListener("error", () => {
      if (!audio.getAttribute("src")) return;
      requested = false;
      live.textContent = text("Track unavailable", "曲目暂不可用", "曲目暫不可用");
      playback();
    });
    return audio;
  }

  window.EdgePress?.on?.("media:play", (source) => {
    if (audio && source !== audio && !audio.paused) audio.pause();
  });

  async function start() {
    const player = initialize();
    const active = ++generation;
    const source = trackInfo().src;
    if (player.getAttribute("src") !== source || player.error) player.src = source;
    requested = true;
    live.textContent = text("Loading…", "正在加载…", "正在載入…");
    playback();
    try {
      await player.play();
      if (active === generation) live.textContent = "";
    } catch {
      if (active === generation) live.textContent = text("Playback failed", "播放失败", "播放失敗");
    } finally {
      if (active === generation) {
        requested = false;
        playback();
      }
    }
  }

  function changeTrack() {
    const resume = requested || Boolean(audio && !audio.paused);
    generation++;
    requested = false;
    pendingSeek = null;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    describe();
    progress();
    live.textContent = "";
    if (resume) void start();
    else playback();
  }

  back.addEventListener("click", () => { activeIndex = (activeIndex - 1 + entries.length) % entries.length; changeTrack(); });
  forward.addEventListener("click", () => { activeIndex = (activeIndex + 1) % entries.length; changeTrack(); });
  for (const control of [quick, play]) {
    control.addEventListener("click", () => {
      if (requested || (audio && !audio.paused)) {
        const cancelling = requested;
        generation++;
        requested = false;
        audio?.pause();
        if (cancelling && audio) {
          audio.removeAttribute("src");
          audio.load();
        }
        live.textContent = "";
        playback();
      } else {
        void start();
      }
    });
  }

  function toggle(open) {
    panel.hidden = !open;
    mini.hidden = open;
    dock.toggleAttribute("data-open", open);
    launch.setAttribute("aria-expanded", String(open));
    if (open) play.focus();
    else launch.focus();
  }
  launch.addEventListener("click", () => toggle(panel.hidden));
  close.addEventListener("click", () => toggle(false));
  dock.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    event.preventDefault();
    toggle(false);
  });

  describe();
  progress();
  playback();
}, { once: true });
