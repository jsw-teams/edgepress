import { validateTransport, validateRecording } from "../media.js";
import { assertSafeUrl } from "../../html.js";

export function createMusicComponent(config = {}) {
  const source = config.components?.music ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = settings.enabled === true;
  if (enabled) {
    validateTransport(settings, true);
    if (settings.launcher !== undefined && !["dock", "header", "inline"].includes(settings.launcher)) {
      throw new Error("Invalid music.launcher");
    }
    if (settings.collapsed !== undefined && typeof settings.collapsed !== "boolean") {
      throw new Error("music.collapsed must be boolean");
    }
    if (settings.collapsible !== undefined && typeof settings.collapsible !== "boolean") {
      throw new Error("music.collapsible must be boolean");
    }
    if (settings.interactive !== undefined && typeof settings.interactive !== "boolean") {
      throw new Error("music.interactive must be boolean");
    }
    if (settings.cover) assertSafeUrl("img", "src", settings.cover);
    if (settings.volume !== undefined && (!Number.isFinite(settings.volume) || settings.volume < 0 || settings.volume > 100)) {
      throw new Error("components.music.volume must be between 0 and 100");
    }
    if (!settings.tracks || typeof settings.tracks !== "object" || !Object.keys(settings.tracks).length) {
      throw new Error("components.music.tracks must contain at least one track");
    }
    for (const [key, track] of Object.entries(settings.tracks)) {
      if ((typeof track?.src !== "string" || !track.src.trim()) && (typeof track?.manifest !== "string" || !track.manifest.trim())) {
        throw new Error("Missing music source or manifest for " + key);
      }
      if (track.src) assertSafeUrl("audio", "src", track.src);
      if (track.manifest) assertSafeUrl("audio", "src", track.manifest);
      if (typeof track.title !== "string" || !track.title.trim()) throw new Error("Missing music title for " + key);
      validateRecording(track);
      if (track.cover) assertSafeUrl("img", "src", track.cover);
    }
  }
  return {
    name: "music",
    enabled,
    interactive: settings.interactive !== false,
    collapsible: settings.collapsible !== false,
    runtimeScript: new URL("../../runtime/music.js", import.meta.url),
    runtimeStylesheet: new URL("../../runtime/music.css", import.meta.url),
    resolveOptions(mediaMetadata, mediaInfo) {
      if (!enabled) return null;
      return {
        ...settings,
        interactive: settings.interactive !== false,
        collapsible: settings.collapsible !== false,
        tracks: Object.fromEntries(Object.entries(settings.tracks).map(([key, track]) => {
          const info = typeof mediaInfo === "function" ? mediaInfo(mediaMetadata, track.src) : null;
          return [key, {
            ...track,
            ...(info ? {
              durationSeconds: info.durationSeconds,
              durationLabel: info.durationLabel,
              ...(!track.manifest && info.manifest ? { manifest: info.manifest } : {})
            } : {})
          }];
        }))
      };
    }
  };
}
