import { componentMessages, tocMessages } from "../i18n.js";
import { escapeHtml } from "../../content.js";

export function createTocComponent(config = {}) {
  const source = config.components?.toc || {};
  const depth = source.depth ?? 3;
  if (!Number.isInteger(depth) || depth < 2 || depth > 6) throw new Error("components.toc.depth must be an integer from 2 to 6");
  if (source.interactive !== undefined && typeof source.interactive !== "boolean") throw new Error("components.toc.interactive must be boolean");
  if (source.collapsible !== undefined && typeof source.collapsible !== "boolean") throw new Error("components.toc.collapsible must be boolean");
  const interactive = source.interactive !== false;
  const collapsible = source.collapsible !== false;
  return {
    name: "toc",
    enabled: source === true || source.enabled === true,
    interactive,
    collapsible,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    isEnabledForPage(page = {}) {
      return this.enabled && page.tocEnabled === true && Array.isArray(page.toc) && page.toc.length > 0;
    },
    render(entries, language, articleHtml) {
      const title = escapeHtml(componentMessages(tocMessages, language).title);
      const byId = new Map(entries.map(item => [escapeHtml(item.id), item]));
      const root = { level: 0, children: [] };
      const parents = [root];
      // Use the final order after removing duplicated page titles and resolving slots.
      for (const [, rank, key] of articleHtml.matchAll(/<h([2-6])\b[^>]*\sid="([^"]+)"[^>]*>/gi)) {
        const entry = byId.get(key);
        const level = Number(rank);
        if (!entry?.text || level > depth) continue;
        byId.delete(key);
        while (parents.at(-1).level >= level) parents.pop();
        const branch = { ...entry, level, children: [] };
        parents.at(-1).children.push(branch);
        parents.push(branch);
      }
      if (!root.children.length) return "";
      function outline(items) {
        if (!items.length) return "";
        return "<ul>" + items.map(({ level, id, text, children }) =>
          '<li class="level-' + level + '"><a href="#' + escapeHtml(encodeURIComponent(id)) + '">' +
          escapeHtml(text) + '</a>' + outline(children) + '</li>').join("") + "</ul>";
      }
      const attrs = interactive
        ? (collapsible ? ' data-ep-toc' : ' data-ep-toc data-ep-toc-collapsible="false"')
        : ' data-ep-toc-static="true" open';
      return '<details class="ep-toc"' + attrs + '><summary class="ep-toc-title">' + title + '</summary>'
        + '<nav aria-label="' + title + '">' + outline(root.children) + '</nav></details>';
    }
  };
}
