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
        title: { type: "string", required: true }
      },
      render({ attrs, body, escapeHtml }) {
        return `<section class="project-showcase"><h2>${escapeHtml(attrs.title)}</h2><div class="project-film-grid">${body}</div></section>`;
      }
    },
    "project-film": {
      selfClosing: true,
      attributes: {
        id: { type: "string", required: true, matches: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
        caption: { type: "enum", values: Object.keys(captionLocales), default: "en" },
        player: { type: "enum", values: ["custom", "native", "minimal"], default: "custom" },
        title: { type: "string", required: true },
        description: { type: "string", required: true }
      },
      render({ attrs, escapeHtml }) {
        const locale = captionLocales[attrs.caption] || captionLocales.en;
        const title = escapeHtml(attrs.title);
        const id = attrs.id;
        return `<figure class="project-film"><h3>${title}</h3><video data-ep-essential data-ep-player="true" data-ep-player-mode="${escapeHtml(attrs.player || "custom")}" controls preload="none" poster="/videos/${id}-poster.jpg" aria-label="${title}"><source src="/videos/${id}.mp4" type="video/mp4"><track kind="captions" src="/videos/${id}.${attrs.caption}.vtt" srclang="${locale.language}" label="${escapeHtml(locale.label)}" default></video><figcaption>${escapeHtml(attrs.description)}</figcaption></figure>`;
      }
    }
  };
}
