import { validateTransport } from "../media.js";

export function createMediaComponent(config = {}) {
  const rawMedia = config.components?.media;
  const rawVideo = config.components?.video;
  const source = rawMedia !== undefined ? rawMedia : rawVideo;
  const settings = source && typeof source === "object" ? source : {};
  const disabled = rawMedia === false || rawVideo === false || rawMedia?.enabled === false || rawVideo?.enabled === false;
  if (!disabled && Object.keys(settings).length) {
    validateTransport(settings, false);
    if (settings.interactive !== undefined && typeof settings.interactive !== "boolean") {
      throw new Error("components.media.interactive must be boolean");
    }
  }
  return {
    name: "media",
    enabled: !disabled,
    interactive: settings.interactive !== false,
    defaultSkin: settings.skin || "editorial",
    runtimeScript: new URL("../media-player.js", import.meta.url),
    runtimeStylesheet: new URL("../media-player.css", import.meta.url)
  };
}
