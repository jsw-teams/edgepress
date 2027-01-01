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

export function renderMedia(attrs) {
  validateTransport(attrs);
  validateRecording(attrs);
  const { mediaType: type = "video", player = "custom", skin = "editorial", preload = "none", durationSeconds } = attrs;
  const title = attrs.title || (type === "audio" ? "Audio" : "Video");
  if (!["audio", "video"].includes(type) || !["custom", "minimal", "native"].includes(player) ||
      !["auto", "metadata", "none"].includes(preload)) throw new Error("Invalid media type, player or preload");
  const sources = [...(attrs.sources || []), {src:attrs.src, type:attrs.sourceType}].map(source =>
    `<source data-ep-essential src="${url(source.src, "source")}"${source.type ? ` type="${escapeHtml(source.type)}"` : ""}>`).join("");
  const captions = attrs.tracks || (attrs.captionSrc ? [{ src:attrs.captionSrc, lang:attrs.captionLang, label:attrs.captionLabel }] : []);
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
  if (attrs.loop) extra += " loop";
  if (durationSeconds) extra += ` data-ep-duration="${durationSeconds}" data-ep-duration-label="${formatMediaDuration(durationSeconds)}"`;
  const enhanced = player !== "native";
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
  }
  const mode = enhanced ? ` data-ep-player="true" data-ep-player-mode="${player}"` : "";
  return `<${type} data-ep-essential${mode} controls preload="${preload}"${extra} aria-label="${escapeHtml(title)}">${sources}${tracks}</${type}>`;
}
