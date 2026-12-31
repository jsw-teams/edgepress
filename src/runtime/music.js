document.addEventListener("DOMContentLoaded", () => {
  const zh = document.documentElement.lang.toLowerCase().startsWith("zh");
  const tw = /(?:-|^)(?:hant|tw|hk|mo)(?:-|$)/i.test(document.documentElement.lang);
  const text = (en, cn, traditional = cn) => zh ? (tw ? traditional : cn) : en;
  const safeSrc = (src) => typeof src === "string" && (/^\/(?!\/)[^\\\s]+$/.test(src) || /^https:\/\/[^\s\\]+$/i.test(src));
  const entries = Object.entries(settings.tracks ?? {}).filter(([, track]) => typeof track?.title === "string" && safeSrc(track.src));
  if (!entries.length || document.querySelector(".ep-listen")) return;

  const skin = ["dock", "bar", "tape", "minimal", "studio"].includes(settings.skin) ? settings.skin : "dock";
  const make = (tag, className, content) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  };
  const button = (name, content = name) => {
    const element = make("button", "", content);
    element.type = "button";
    element.setAttribute("aria-label", name);
    return element;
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

  const svg = (d) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">${d}</svg>`;
  const ICON = {
    note: svg('<path d="M9 3v11.3A3.5 3.5 0 1 0 11 17.5V8h6V3H9z"/>'),
    close: svg('<path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z"/>'),
    prev: svg('<path d="M6 5h2v14H6zM20 5v14L9.5 12z"/>'),
    next: svg('<path d="M16 5h2v14h-2zM4 5l10.5 7L4 19z"/>'),
    play: svg('<path d="M7 4.5v15l13-7.5z"/>'),
    pause: svg('<path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/>')
  };

  const dock = make("aside", `ep-listen ep-listen--${skin}`);
  dock.dataset.epSkin = skin;
  dock.setAttribute("aria-label", text("Ambient audio deck", "环境音播放器", "環境音播放器"));

  const panel = make("div", "ep-listen-panel");
  panel.id = "ep-listen-panel";
  panel.hidden = true;
  const launch = button(text("Open audio player", "打开音频播放器", "開啟音訊播放器"), text("Audio", "音频", "音訊"));
  launch.className = "ep-listen-launch";
  launch.innerHTML = ICON.note;
  launch.setAttribute("aria-expanded", "false");
  launch.setAttribute("aria-controls", panel.id);
  const close = button(text("Close audio player", "关闭音频播放器", "關閉音訊播放器"), "×");
  close.className = "ep-listen-close";
  close.innerHTML = ICON.close;
  const heading = make("h2", "", text("Ambient deck", "环境音台", "環境音台"));
  const header = make("div", "ep-listen-header");
  header.append(heading, close);

  const trackLabel = make("label", "ep-listen-field", text("Track", "曲目", "曲目"));
  const tracks = make("select");
  entries.forEach(([key, track]) => { tracks.add(new Option(track.title, key)); });
  const hour = new Date().getHours();
  const timeKey = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const selected = [document.documentElement.dataset.seasonalMoment, timeKey].find((key) => entries.some(([id]) => id === key));
  tracks.value = selected || entries[0][0];
  trackLabel.append(tracks);

  const artwork = make("div", "ep-listen-artwork");
  artwork.setAttribute("aria-hidden", "true");
  artwork.innerHTML = '<span class="ep-listen-artwork-orbit"></span><span class="ep-listen-artwork-core"></span><span class="ep-listen-artwork-bars"><i></i><i></i><i></i><i></i><i></i></span>';
  const details = make("div", "ep-listen-details");
  const title = make("p", "ep-listen-title");
  const description = make("p", "ep-listen-description");
  const artist = make("p", "ep-listen-artist");
  details.append(title, description, artist);

  const transport = make("div", "ep-listen-transport");
  const back = button(text("Previous track", "上一首", "上一首"), "‹");
  const forward = button(text("Next track", "下一首", "下一首"), "›");
  const play = button(text("Play", "播放", "播放"));
  play.className = "ep-listen-play";
  play.innerHTML = ICON.play;
  back.innerHTML = ICON.prev;
  forward.innerHTML = ICON.next;
  transport.append(back, play, forward);
  back.disabled = forward.disabled = entries.length < 2;

  const timeline = make("div", "ep-listen-timeline");
  const current = make("span", "", "00:00");
  const duration = make("span", "", "—");
  const seek = make("input");
  seek.type = "range";
  seek.min = "0";
  seek.max = "0";
  seek.step = ".1";
  seek.disabled = true;
  seek.setAttribute("aria-label", text("Playback position", "播放进度", "播放進度"));
  timeline.append(current, seek, duration);

  const preferences = make("div", "ep-listen-preferences");
  const volumeLabel = make("label", "ep-listen-volume", text("Volume", "音量", "音量"));
  const volume = make("input");
  volume.type = "range";
  volume.min = "0";
  volume.max = "100";
  volume.value = String(settings.volume ?? 28);
  volumeLabel.append(volume);
  const repeatLabel = make("label", "ep-listen-repeat", text("Repeat", "循环", "循環"));
  const repeat = make("input");
  repeat.type = "checkbox";
  repeat.checked = true;
  repeatLabel.prepend(repeat);
  const speedLabel = make("label", "ep-listen-speed", text("Speed", "倍速", "倍速"));
  const speed = make("select");
  for (const rate of ["0.75", "1", "1.25", "1.5", "2"]) {
    const option = new Option(`${rate}×`, rate);
    option.selected = rate === "1";
    speed.add(option);
  }
  speedLabel.append(speed);
  preferences.append(volumeLabel, speedLabel, repeatLabel);

  const live = make("p", "ep-listen-status");
  live.setAttribute("role", "status");
  const listening = make("div", "ep-listen-listening");
  listening.append(artwork, details);
  const controls = make("div", "ep-listen-controls");
  controls.append(transport, timeline, preferences);
  panel.append(header, listening, trackLabel, controls, live);

  const mini = make("div", "ep-listen-mini");
  const quick = button(text("Play", "播放", "播放"));
  const trackName = make("span", "ep-listen-mini-title");
  const trackTime = make("span", "ep-listen-mini-time");
  launch.append(trackName, trackTime);
  mini.append(launch, quick);
  dock.append(panel, mini);
  document.body.append(dock);

  let audio;
  let generation = 0;
  let requested = false;
  let pendingSeek = null;
  const trackInfo = () => entries[tracks.selectedIndex][1];

  function describe() {
    const track = trackInfo();
    title.textContent = trackName.textContent = track.title;
    launch.title = track.title;
    launch.setAttribute("aria-label", text("Open audio player", "打开音频播放器", "開啟音訊播放器") + " · " + track.title);
    description.textContent = track.concept || "";
    description.hidden = !description.textContent;
    artist.textContent = track.artist || "";
    artist.hidden = !artist.textContent;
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
    seek.style.setProperty("--ep-media-progress", `${totalLength > 0 ? Math.min(100, Math.max(0, (position / totalLength) * 100)) : 0}%`);
    current.textContent = format(position);
    duration.textContent = totalLength > 0 ? (known ? format(actualLength) : trackInfo().durationLabel || format(declaredLength)) : "—";
    trackTime.textContent = duration.textContent !== "—" ? duration.textContent : "";
    seek.setAttribute("aria-valuetext", `${format(position)} / ${duration.textContent}`);
  }

  function playback() {
    const playing = Boolean(audio && !audio.paused && !audio.ended);
    dock.toggleAttribute("data-playing", playing);
    const state = requested ? text("Cancel", "取消", "取消") : playing ? text("Pause", "暂停", "暫停") : text("Play", "播放", "播放");
    for (const control of [play, quick]) {
      control.innerHTML = requested ? ICON.close : playing ? ICON.pause : ICON.play;
      control.setAttribute("aria-label", state);
      control.title = state;
    }
  }

  function initialize() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "none";
    audio.loop = repeat.checked;
    audio.volume = Number(volume.value) / 100;
    audio.playbackRate = Number(speed.value);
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
      if (!repeat.checked && entries.length > 1) {
        tracks.selectedIndex = (tracks.selectedIndex + 1) % entries.length;
        describe();
        void start();
      }
    });
    audio.addEventListener("error", () => {
      if (!audio.getAttribute("src")) return;
      requested = false;
      live.textContent = text("Track unavailable. Try again.", "曲目暂不可用，请重试。", "曲目暫不可用，請重試。");
      playback();
    });
    return audio;
  }

  // Pause ambient audio automatically when any page video/audio starts playing
  window.EdgePress?.on?.("media:play", (source) => {
    if (audio && source !== audio && !audio.paused) audio.pause();
  });

  async function start() {
    const player = initialize();
    const active = ++generation;
    const source = trackInfo().src;
    if (player.getAttribute("src") !== source || player.error) player.src = source;
    requested = true;
    live.textContent = text("Loading track…", "正在加载曲目…", "正在載入曲目…");
    playback();
    try {
      await player.play();
      if (active === generation) live.textContent = "";
    } catch {
      if (active === generation) live.textContent = text("Playback failed. Try again.", "播放失败，请重试。", "播放失敗，請重試。");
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
    live.textContent = trackInfo().title;
    if (resume) void start();
    else playback();
  }

  const videos = document.querySelectorAll("video[controls], video[data-ep-player]");
  if (videos.length && typeof IntersectionObserver === "function") {
    const conflicts = new Set();
    let observer;
    const watchVideos = () => {
      observer?.disconnect();
      conflicts.clear();
      observer = new IntersectionObserver((items) => {
        for (const entry of items) {
          if (entry.isIntersecting) conflicts.add(entry.target);
          else conflicts.delete(entry.target);
        }
        dock.classList.toggle("over-video", conflicts.size > 0);
      }, { rootMargin: "-" + Math.max(0, innerHeight - 100) + "px 0px 0px -" + Math.max(0, innerWidth - 300) + "px" });
      videos.forEach((video) => observer.observe(video));
    };
    watchVideos();
    window.addEventListener("resize", watchVideos);
  }

  tracks.addEventListener("change", changeTrack);
  for (const [control, delta] of [[back, -1], [forward, 1]]) control.addEventListener("click", () => {
    tracks.selectedIndex = (tracks.selectedIndex + delta + entries.length) % entries.length;
    changeTrack();
  });
  for (const control of [quick, play]) control.addEventListener("click", () => {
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

  seek.addEventListener("input", () => {
    if (seek.disabled) return;
    const target = Number(seek.value);
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = target;
    } else {
      pendingSeek = target;
      progress();
    }
  });
  seek.addEventListener("change", () => {
    if (pendingSeek !== null) void start();
  });

  volume.addEventListener("input", () => { if (audio) audio.volume = Number(volume.value) / 100; });
  speed.addEventListener("change", () => { if (audio) audio.playbackRate = Number(speed.value); });
  repeat.addEventListener("change", () => { if (audio) audio.loop = repeat.checked; });

  function toggle(open) {
    panel.hidden = !open;
    mini.hidden = open;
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
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !dock.contains(event.target)) {
      panel.hidden = true;
      mini.hidden = false;
      launch.setAttribute("aria-expanded", "false");
    }
  });
  describe();
  progress();
  playback();
}, { once: true });
