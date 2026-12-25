document.addEventListener("DOMContentLoaded", () => {
const chinese = document.documentElement.lang.startsWith("zh");
const moment = document.documentElement.dataset.seasonalMoment;
const hour = new Date().getHours();
const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
const tracks = settings.tracks;
const track = tracks[moment] || tracks[period];

if (track && document.body && !document.querySelector(".site-music-dock")) {
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const formatTime = (value) => {
    if (!Number.isFinite(value) || value < 0) return "0:00";
    const seconds = Math.floor(value);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };

  const dock = make("div", "site-music-dock");
  const launch = make("button", "site-music-launch");
  launch.type = "button";
  launch.setAttribute("aria-expanded", "false");
  launch.setAttribute("aria-controls", "site-music-panel");
  launch.setAttribute("aria-label", (chinese ? "打开音乐播放器" : "Open music player"));
  const launchIcon = make("span", "site-music-icon");
  launchIcon.setAttribute("aria-hidden", "true");
  launch.append(launchIcon, make("span", "site-music-launch-label", (chinese ? "音乐" : "Music")));

  const panel = make("section", "site-music-panel");
  panel.id = "site-music-panel";
  panel.hidden = true;
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", (chinese ? "音乐播放器" : "Music player"));
  const head = make("div", "site-music-head");
  const title = make("h2", "site-music-title", (chinese ? "正在收听" : "Now playing"));
  const close = make("button", "site-music-close");
  close.type = "button";
  close.setAttribute("aria-label", (chinese ? "关闭播放器" : "Close music player"));
  close.append(make("span", "site-music-close-icon"));
  head.append(title, close);

  const trackTitle = make("p", "site-music-track", track.title);
  const concept = make("p", "site-music-concept", track.concept);
  const audio = document.createElement("audio");
  audio.className = "site-music-audio";
  audio.src = track.src;
  audio.loop = true;
  audio.preload = "none";
  audio.setAttribute("aria-hidden", "true");
  audio.tabIndex = -1;

  const timeline = make("div", "site-music-timeline");
  const elapsed = make("span", "site-music-time", "0:00");
  const seek = document.createElement("input");
  seek.className = "site-music-seek";
  seek.type = "range";
  seek.min = "0";
  seek.max = "1000";
  seek.value = "0";
  seek.setAttribute("aria-label", chinese ? "播放进度" : "Seek track");
  const duration = make("span", "site-music-time", "0:00");
  timeline.append(elapsed, seek, duration);

  const controls = make("div", "site-music-controls");
  const play = make("button", "site-music-play");
  play.type = "button";
  play.setAttribute("aria-label", (chinese ? "播放" : "Play"));
  play.setAttribute("aria-pressed", "false");
  play.append(make("span", "site-music-play-icon"));
  const volume = make("label", "site-music-volume");
  volume.append(make("span", "site-music-volume-label", (chinese ? "音量" : "Volume")));
  const volumeInput = document.createElement("input");
  volumeInput.className = "site-music-volume-input";
  volumeInput.type = "range";
  volumeInput.min = "0";
  volumeInput.max = "100";
  volumeInput.value = String(settings.volume ?? 28);
  audio.volume = Number(volumeInput.value) / 100;
  volumeInput.setAttribute("aria-label", (chinese ? "音量" : "Volume"));
  volume.append(volumeInput);
  const playlist = Object.values(tracks);
  let index = playlist.indexOf(track);
  const transport = make("div", "site-music-transport");
  const skip = step => {
    const button = make("button", "site-music-skip");
    button.type = "button";
    button.setAttribute("aria-label", step < 0 ? (chinese ? "上一首" : "Previous track") : (chinese ? "下一首" : "Next track"));
    button.dataset.direction = step < 0 ? "back" : "forward";
    button.addEventListener("click", async () => {
      const resume = !audio.paused;
      index = (index + step + playlist.length) % playlist.length;
      const next = playlist[index];
      trackTitle.textContent = next.title;
      concept.textContent = next.concept;
      seek.value = "0";
      error.hidden = true;
      audio.src = next.src;
      audio.load();
      syncTimeline();
      if (resume) {
        try { await audio.play(); }
        catch { error.hidden = false; error.textContent = chinese ? "播放失败，请重试。" : "Playback failed. Try again."; }
      }
    });
    return button;
  };
  trackTitle.setAttribute("aria-live", "polite");
  if (playlist.length > 1) transport.append(skip(-1), play, skip(1));
  else transport.append(play);
  controls.append(transport, volume);

  const error = make("p", "site-music-error");
  error.hidden = true;
  error.setAttribute("role", "status");
  const record = make("div", "site-music-record");
  record.setAttribute("aria-hidden", "true");
  const description = make("div", "site-music-info");
  description.append(trackTitle, concept);
  const cover = make("div", "site-music-cover");
  cover.append(record, description);
  panel.append(head, cover, timeline, controls, error);
  dock.append(panel, launch, audio);
  document.body.append(dock);

  const syncPlayback = () => {
    const playing = !audio.paused;
    dock.classList.toggle("is-playing", playing);
    launch.setAttribute("aria-label", playing ? trackTitle.textContent : (chinese ? "打开播放器" : "Open player"));
    play.setAttribute("aria-pressed", String(playing));
    play.setAttribute("aria-label", playing ? (chinese ? "暂停" : "Pause") : (chinese ? "播放" : "Play"));
  };
  const syncTimeline = () => {
    elapsed.textContent = formatTime(audio.currentTime);
    duration.textContent = formatTime(audio.duration);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      seek.value = String(Math.round(audio.currentTime / audio.duration * 1000));
      seek.setAttribute("aria-valuetext", `${formatTime(audio.currentTime)} of ${formatTime(audio.duration)}`);
    }
  };
  const closePanel = () => {
    panel.hidden = true;
    launch.setAttribute("aria-expanded", "false");
    launch.focus();
  };

  launch.addEventListener("click", () => {
    if (!panel.hidden) { closePanel(); return; }
    if (!audio.readyState && !audio.error) audio.preload = "metadata";
    panel.hidden = false;
    launch.setAttribute("aria-expanded", "true");
    play.focus();
  });
  close.addEventListener("click", closePanel);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });
  play.addEventListener("click", async () => {
    error.hidden = true;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        error.textContent = (chinese ? "播放失败，请重试。" : "The selected track could not be played.");
        error.hidden = false;
      }
    } else {
      audio.pause();
    }
    syncPlayback();
  });
  seek.addEventListener("input", () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = audio.duration * Number(seek.value) / 1000;
    }
  });
  volumeInput.addEventListener("input", () => { audio.volume = Number(volumeInput.value) / 100; });
  audio.addEventListener("loadedmetadata", syncTimeline);
  audio.addEventListener("durationchange", syncTimeline);
  audio.addEventListener("timeupdate", syncTimeline);
  audio.addEventListener("play", syncPlayback);
  audio.addEventListener("pause", syncPlayback);
  audio.addEventListener("error", () => {
    error.textContent = (chinese ? "曲目加载失败，请重试。" : "The selected track could not be loaded.");
    error.hidden = false;
  });
}

}, { once:true });
