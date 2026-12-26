import { componentMessages, tocMessages } from "../i18n.js";
import { escapeHtml } from "../../content.js";

export function createTocComponent(config = {}) {
  const source = config.components?.toc || {};
  return {
    name: "toc",
    enabled: source.enabled === true,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    isEnabledForPage(page = {}) {
      return this.enabled && page.tocEnabled === true && Array.isArray(page.toc) && page.toc.length > 0;
    },
    render(entries, language, articleHtml) {
      const title = escapeHtml(componentMessages(tocMessages, language).title);
      const headingIds = new Set([...articleHtml.matchAll(/<h[23]\b[^>]*\bid="([^"]+)"[^>]*>/gi)].map((match) => match[1]));
      const links = entries.filter(({ id }) => headingIds.has(escapeHtml(id))).map(({ level, id, text }) => {
        const href = "#" + encodeURIComponent(id);
        return '<li class="level-' + (Number(level) === 3 ? "3" : "2") + '"><a href="' + escapeHtml(href) + '">' + escapeHtml(text) + '</a></li>';
      });
      if (!links.length) return "";
      return '<details class="ep-toc" data-ep-toc><summary class="ep-toc-title">' + title + '</summary>'
        + '<nav aria-label="' + title + '"><ul>' + links.join("") + '</ul></nav></details>';
    }
  };
}
