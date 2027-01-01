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
  const queue = transport.button("queue", more, true);
  queue.setAttribute("aria-controls", scope.identify(drawer,"ep-queue"));
  queue.setAttribute("aria-expanded", "false");
  const heading = el("div","ep-listen-heading");
  const label = el("strong","",settings.name || station);
  const close = transport.button("close",dismiss);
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
  const collapse = settings.collapsible === false ? null : transport.button("collapse", hide, true);
  const toolsSlot = !slot && settings.launcher === "header" && root.querySelector("[data-ep-header-tools]");
  const restore = el("button","ep-listen-restore");
  restore.type = "button";
  const preview = el("span","ep-radio-track");
  const duration = el("span","ep-radio-duration");
  const meter = el("span","ep-radio-meter");
  meter.setAttribute("aria-hidden","true");
  for (let index = 0; index < 5; index++) meter.append(el("i"));
  restore.append(meter,preview," ",duration);
  restore.setAttribute("aria-controls", scope.identify(dock,"ep-radio"));
  restore.title = show;
  restore.hidden = true;
  const tools = el("div","ep-listen-tools");
  drawer.append(heading, rail, tools);
  bar.append(audio);
  dock.append(bar, drawer);
  if (toolsSlot) {
    toolsSlot.prepend(restore);
    restore.dataset.header = "";
    scope.cleanup(() => restore.remove());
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
    restore.title = song.title + " " + duration.textContent + " · " + (bar.hidden || !toolsSlot ? show : hide);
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
  function measure() {
    const hidden = getComputedStyle(bar).getPropertyValue("--ep-radio-overflow").trim().split(/\s+/);
    for (const key of movable) {
      const item = items[key];
      const home = anchors.get(item);
      if (!home || hidden.includes(key)) {
        if (item.parentNode !== tools) tools.append(item);
      } else if (item.parentNode !== home.parentNode) home.after(item);
    }
    if (slot) return;
    const height = Math.ceil(dock.getBoundingClientRect().height);
    if (height === scope.getState("dockHeight")) return;
    document.documentElement.style.setProperty("--ep-dock-height", height + "px");
    scope.setState("dockHeight", height);
  }
  scope.resize(dock, measure);
  scope.resize(bar, measure);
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
  minimize(settings.collapsed === true, false);
  measure();
});
