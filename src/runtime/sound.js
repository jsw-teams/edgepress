const locale = document.documentElement.lang.toLowerCase();
const chinese = locale.startsWith("zh");
const traditional = /(?:-|^)(?:hant|tw|hk|mo)(?:-|$)/.test(locale);
const label = (en, cn, tw) => chinese ? (traditional ? tw : cn) : en;
let enabled = false;
let context;
let noise;
let previous = 0;
try { enabled = sessionStorage.getItem("ep-interface-sound") === "on"; } catch {}

const cues = {
  step: { filter: 1350, duration: .072, level: .54 },
  play: { filter: 1850, duration: .095, level: .46 },
  pause: { filter: 680, duration: .065, level: .30 },
  done: { filter: 2200, duration: .1, level: .52 }
};
function play(cue) {
  if (!enabled || performance.now() - previous < 55) return;
  const settingsForCue = cues[cue];
  if (!settingsForCue) return;
  previous = performance.now();
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) return;
  try {
    context ||= new AudioEngine();
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * .1), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const sound = context.createBufferSource();
    const tone = context.createBiquadFilter();
    const gain = context.createGain();
    const t = context.currentTime;
    const volume = Math.max(0, Math.min(35, Number(settings.volume ?? 14))) / 100;
    sound.buffer = noise;
    tone.type = "bandpass";
    tone.frequency.value = settingsForCue.filter;
    tone.Q.value = .72;
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0001, volume * settingsForCue.level), t + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, t + settingsForCue.duration);
    sound.connect(tone).connect(gain).connect(context.destination);
    context.resume().catch(() => {});
    sound.start(t);
    sound.stop(t + settingsForCue.duration);
    sound.onended = () => { sound.disconnect(); tone.disconnect(); gain.disconnect(); };
  } catch {}
}
function bind(button) {
  const text = label("Interface sound", "界面音效", "介面音效");
  button.textContent = text;
  button.setAttribute("aria-label", text);
  button.hidden = false;
  const sync = () => button.setAttribute("aria-pressed", String(enabled));
  sync();
  window.addEventListener("ep:sound-change", sync);
  button.addEventListener("click", () => {
    enabled = !enabled;
    try { sessionStorage.setItem("ep-interface-sound", enabled ? "on" : "off"); } catch {}
    window.dispatchEvent(new Event("ep:sound-change"));
    if (enabled) {
      try { play("step"); } catch {}
    }
  });
}
window.EdgePressFeedback = { play, bind };
for (const button of document.querySelectorAll("[data-ep-sound-switch]")) bind(button);

if (settings.footer === true) {
  const footer = document.querySelector(".ep-footer-inner, .ep-footer");
  if (footer) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ep-sound-switch";
    bind(button);
    footer.append(button);
  }
}
