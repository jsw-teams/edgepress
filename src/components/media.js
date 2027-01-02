import { assertSafeUrl, escapeHtml } from "../html.js";
import { formatMediaDuration } from "../media-metadata.js";

const parts = new Set("play previous next seek clock volume mute speed loop captions fullscreen pip download chapters".split(" "));
const audioParts = new Set("play previous next seek clock volume mute speed loop title queue collapse".split(" "));

export function validateTransport(options, music = false) {
  if (options.controls !== undefined) {
    const allowed = music ? audioParts : parts;
    const seen = new Set();
    if (!Array.isArray(options.controls)) throw new Error("Media controls must be an array of rows");
    for (const row of options.controls) {
      if (typeof row !== "string" || !row.trim()) throw new Error("Media control rows cannot be empty");
      for (const key of row.trim().split(/\s+/)) {
        if (!allowed.has(key) || seen.has(key)) throw new Error("Unknown or duplicate media control " + key);
        seen.add(key);
      }
    }
    if (!seen.has("play")) throw new Error("Media controls require play");
    if (music && !seen.has("queue")) throw new Error("Music controls require queue");
  }
  if (options.rates !== undefined && (!Array.isArray(options.rates) || !options.rates.includes(1) ||
      options.rates.some(n => !Number.isFinite(n) || n < .25 || n > 4))) {
    throw new Error("Media rates must include 1 and be between .25 and 4");
  }
  if (options.step !== undefined && (!Number.isFinite(options.step) || options.step <= 0)) throw new Error("Invalid media seek step");
  if (options.skin && !/^[a-z][a-z0-9-]{0,47}$/.test(options.skin)) throw new Error("Invalid media skin");
}

export function validateRecording(record) {
  if (record.durationSeconds !== undefined && (!Number.isFinite(record.durationSeconds) ||
      record.durationSeconds <= 0 || record.durationSeconds > 604800)) throw new Error("Media durationSeconds must be positive and at most 604800 seconds");
  if (record.peaks && (!Array.isArray(record.peaks) || record.peaks.some(n => !Number.isFinite(n) || n < 0 || n > 1))) {
    throw new Error("Media peaks must contain normalized numbers");
  }
}

function url(value, tag) {
  if (typeof value !== "string" || !value.trim() || /[\\\u0000-\u001f]/.test(value)) throw new Error("Invalid " + tag + " URL");
  assertSafeUrl(tag, "src", value);
  return escapeHtml(value);
}

const SUBTITLE_LANGUAGE_NAMES = {
  "zh-cn": "简体中文",
  "zh-sg": "简体中文",
  "zh-hans": "简体中文",
  "zh-tw": "繁體中文",
  "zh-hk": "繁體中文（香港）",
  "zh-mo": "繁體中文（澳門）",
  "zh-hant": "繁體中文",
  zh: "中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  fr: "Français",
  de: "Deutsch",
  es: "Español"
};

function subtitleLabelFor(lang) {
  const key = String(lang || "").toLowerCase();
  return SUBTITLE_LANGUAGE_NAMES[key] || SUBTITLE_LANGUAGE_NAMES[key.split("-")[0]] || lang;
}

function normalizeSubtitleTracks(attrs) {
  const defaultLang = typeof attrs.captionLang === "string" && /^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(attrs.captionLang)
    ? attrs.captionLang
    : (typeof attrs.language === "string" && /^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(attrs.language) ? attrs.language : "en");
  const list = [];
  const seen = new Set();
  const pushTrack = (entry) => {
    if (!entry || typeof entry.src !== "string" || !entry.src.trim()) return;
    const key = entry.src.trim();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(entry);
  };
  if (Array.isArray(attrs.tracks)) {
    for (const track of attrs.tracks) pushTrack(track);
  }
  if (attrs.captionSrc) {
    pushTrack({ src: attrs.captionSrc, lang: defaultLang, label: attrs.captionLabel || defaultLang, kind: "captions", default: false });
  }
  for (const field of ["subtitle", "subtitles", "vtt"]) {
    if (typeof attrs[field] === "string" && attrs[field].trim()) {
      const src = attrs[field].trim();
      const inferredLang = src.match(/[._-](zh-tw|zh-cn|zh-sg|zh-hk|zh-mo|zh-hans|zh-hant|zh|en|ja|ko|fr|de|es)(?:\.[a-z0-9]+)?$/i)?.[1] || defaultLang;
      const label = (list.length === 0 && attrs.captionLabel) ? attrs.captionLabel : subtitleLabelFor(inferredLang);
      pushTrack({ src, lang: inferredLang, label, kind: "subtitles", default: !list.some(t => t.default) });
    }
  }
  return list;
}

export function renderMedia(attrs) {
  validateTransport(attrs);
  validateRecording(attrs);
  const { mediaType: type = "video", player = "custom", skin = type === "video" ? "cinema" : "editorial", preload = "none", durationSeconds } = attrs;
  const title = attrs.title || (type === "audio" ? "Audio" : "Video");
  if (!["audio", "video"].includes(type) || !["custom", "minimal", "native"].includes(player) ||
      !["auto", "metadata", "none"].includes(preload)) throw new Error("Invalid media type, player or preload");
  const sources = [...(attrs.sources || []), ...(attrs.src ? [{ src: attrs.src, type: attrs.sourceType }] : [])].map(source =>
    `<source data-ep-essential src="${url(source.src, "source")}"${source.type ? ` type="${escapeHtml(source.type)}"` : ""}>`).join("");
  const captions = normalizeSubtitleTracks(attrs);
  let hasDefault = false;
  const tracks = captions.map(({ src, label, lang = "en", kind = "captions", default: primary }) => {
    if (!["subtitles", "captions", "descriptions", "chapters", "metadata"].includes(kind)) throw new Error("Invalid media track kind");
    if (typeof lang !== "string" || !/^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(lang)) throw new Error("Invalid media track language");
    if (primary && hasDefault) throw new Error("Multiple default tracks");
    if (primary) hasDefault = true;
    return `<track kind="${kind}" src="${url(src, "track")}" srclang="${lang}" label="${escapeHtml(label || lang)}"${primary ? player === "native" ? " default" : " data-ep-default" : ""}>`;
  }).join("");
  let extra = type === "video" ? " playsinline" : "";
  if (type === "video" && attrs.poster) extra += ` poster="${url(attrs.poster, "img")}"`;
  if (attrs.manifest) extra += ` data-ep-manifest="${url(attrs.manifest, "source")}"`;
  if (attrs.loop) extra += " loop";
  if (durationSeconds) extra += ` data-ep-duration="${durationSeconds}" data-ep-duration-label="${formatMediaDuration(durationSeconds)}"`;
  const enhanced = player !== "native";
  let ssrChapters = "";
  if (enhanced) {
    extra += ` data-ep-player-skin="${skin}"`;
    if (captions.length && attrs.controls && !attrs.controls.join(" ").split(/\s+/).includes("captions")) throw new Error("Keep the captions control for captioned media");
    const chapters = (attrs.chapters || []).map(chapter => {
      if (!Number.isFinite(chapter?.time) || chapter.time < 0 || typeof chapter.title !== "string" || !chapter.title.trim()) throw new Error("Invalid media chapter");
      return { time: chapter.time, title: chapter.title };
    }).sort((a,b) => a.time - b.time);
    if (chapters.some((c,i) => c.time === chapters[i-1]?.time || c.time >= durationSeconds)) throw new Error("Duplicate chapter or chapter outside the recording");
    for (const [key, data] of Object.entries({ controls:attrs.controls, chapters:chapters.length ? chapters : undefined, waveform:attrs.waveform, peaks:attrs.peaks, rates:attrs.rates, step:attrs.step })) {
      if (data !== undefined) extra += ` data-ep-${key}="${escapeHtml(JSON.stringify(data))}"`;
    }
    if (type === "video" && chapters.length) {
      ssrChapters = `<div class="ep-media-chapters" role="group" data-ep-ssr-chapters>${chapters.map(c => `<button type="button" class="ep-media-control ep-media-chapter">${escapeHtml(formatMediaDuration(c.time) + " " + c.title)}</button>`).join("")}</div>`;
    }
  }
  const mode = enhanced ? ` data-ep-player="true" data-ep-player-mode="${player}"` : "";
  return `<${type} data-ep-essential${mode} controls preload="${preload}"${extra} aria-label="${escapeHtml(title)}">${sources}${tracks}</${type}>${ssrChapters}`;
}
