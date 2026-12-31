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
        layout: { type: "enum", values: ["grid", "reel", "feature", "stack"], default: "grid" }
      },
      render({ attrs, body, escapeHtml }) {
        const layoutClass = attrs.layout && attrs.layout !== "grid" ? ` project-film-grid--${attrs.layout}` : "";
        return `<section class="project-showcase"><h2>${escapeHtml(attrs.title)}</h2><div class="project-film-grid${layoutClass}">${body}</div></section>`;
      }
    },
    "project-film": {
      selfClosing: true,
      attributes: {
        id: { type: "string", required: true, matches: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
        caption: { type: "enum", values: Object.keys(captionLocales), default: "en" },
        captions: { type: "array" },
        player: { type: "enum", values: ["custom", "native", "minimal"], default: "custom" },
        skin: { type: "enum", values: ["editorial", "cinema", "studio", "minimal", "tape"], default: "cinema" },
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
        const chaptersAttr = Array.isArray(attrs.chapters) && attrs.chapters.length
          ? ` data-ep-chapters="${escapeHtml(JSON.stringify(attrs.chapters.slice(0, 40)))}"`
          : "";
        const tracks = trackKeys.map((key) => {
          const locale = captionLocales[key];
          return `<track kind="captions" src="/videos/${id}.${key}.vtt" srclang="${locale.language}" label="${escapeHtml(locale.label)}"${key === primaryKey ? " default" : ""}>`;
        }).join("");
        return `<figure class="project-film ep-media-figure ep-media-skin--${escapeHtml(skin)}"><h3>${title}</h3><video data-ep-essential data-ep-player="true" data-ep-player-mode="${escapeHtml(attrs.player || "custom")}" data-ep-player-skin="${escapeHtml(skin)}"${chaptersAttr} controls preload="none" poster="/videos/${id}-poster.jpg" aria-label="${title}"><source src="/videos/${id}.mp4" type="video/mp4">${tracks}</video><figcaption>${escapeHtml(attrs.description)}</figcaption></figure>`;
      }
    }
  };
}
