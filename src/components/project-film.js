import { renderMedia } from "./media.js";

const captionLocales = Object.freeze({
  en: { language: "en", label: "English" },
  "zh-cn": { language: "zh-CN", label: "简体中文" },
  "zh-sg": { language: "zh-SG", label: "简体中文（新加坡）" },
  "zh-tw": { language: "zh-TW", label: "繁體中文" }
});

export function createProjectFilmBlocks() {
  return {
    "project-showcase": {
      attributes: {
        title: { type: "string", required: true },
        layout: { type: "enum", values: ["grid", "reel", "feature", "stack"], default: "feature" }
      },
      render({ attrs, body, escapeHtml }) {
        const layoutClass = attrs.layout && attrs.layout !== "grid" ? ` project-film-grid--${attrs.layout}` : "";
        return `<section class="project-showcase" data-ep-playlist><h2>${escapeHtml(attrs.title)}</h2><div class="project-film-grid${layoutClass}">${body}</div></section>`;
      }
    },
    "project-film": {
      selfClosing: true,
      attributes: {
        id: { type: "string", required: true, matches: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
        link: { type: "string" },
        caption: { type: "enum", values: Object.keys(captionLocales), default: "en" },
        captions: { type: "array" },
        player: { type: "enum", values: ["custom", "native", "minimal"], default: "custom" },
        skin: { type: "string", default: "cinema" },
        src: { type: "url" },
        manifest: { type: "url" },
        sourceType: { type: "string" },
        poster: { type: "url" },
        sources: { type: "array" },
        tracks: { type: "array" },
        controls: { type: "array" },
        rates: { type: "array" },
        step: { type: "number" },
        durationSeconds: { type: "number" },
        chapters: { type: "array" },
        title: { type: "string", required: true },
        description: { type: "string", required: true }
      },
      render({ attrs, escapeHtml }) {
        const primaryKey = captionLocales[attrs.caption] ? attrs.caption : "en";
        const trackKeys = Array.isArray(attrs.captions) && attrs.captions.length
          ? [...new Set([primaryKey, ...attrs.captions.filter((k) => Object.hasOwn(captionLocales, k))])]
          : [primaryKey];
        const title = escapeHtml(attrs.title);
        const id = attrs.id;
        const skin = attrs.skin || "cinema";
        const tracks = attrs.tracks || trackKeys.map(key => {
          const { language: lang, label } = captionLocales[key];
          return { src: "/videos/" + id + "." + key + ".vtt", lang, label, default: key === primaryKey };
        });
        const video = renderMedia({
          ...attrs, skin, tracks,
          src: attrs.src || "/videos/" + id + ".mp4",
          sourceType: attrs.sourceType || (attrs.src ? undefined : "video/mp4"),
          poster: attrs.poster ?? "/videos/" + id + "-poster.jpg"
        });
        const channel = attrs.link ? ' data-ep-link="' + escapeHtml(attrs.link) + '"' : "";
        return `<figure id="${escapeHtml(id)}"${channel} class="project-film ep-media-figure ep-media-skin--${skin}"><h3>${title}</h3>${video}<figcaption>${escapeHtml(attrs.description)}</figcaption></figure>`;
      }
    }
  };
}
