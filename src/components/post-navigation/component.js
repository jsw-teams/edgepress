import { localeFamily } from "../i18n.js";
import { escapeHtml } from "../../html.js";

const LABELS = {
  en: { nav: "Article navigation", newer: "Newer", older: "Older", archive: "All posts" },
  "zh-CN": { nav: "文章阅读导航", newer: "上一篇", older: "下一篇", archive: "返回归档" },
  "zh-TW": { nav: "文章閱讀導覽", newer: "上一篇", older: "下一篇", archive: "返回彙整" },
  ja: { nav: "記事ナビゲーション", newer: "新しい記事", older: "前の記事", archive: "一覧へ戻る" }
};

export function createPostNavigationComponent(config = {}) {
  const raw = config.components?.postNavigation;
  const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const enabled = raw === true || settings.enabled === true;
  const showArchive = settings.showArchive !== false;

  if (settings.showArchive !== undefined && typeof settings.showArchive !== "boolean") {
    throw new Error("components.postNavigation.showArchive must be boolean");
  }

  return {
    name: "postNavigation",
    enabled,
    showArchive,
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    render(post, posts, language, defaultLanguage) {
      if (!enabled || !post?.url || !Array.isArray(posts) || posts.length < 2) return "";
      const index = posts.findIndex((item) => item.url === post.url);
      if (index < 0) return "";
      const labels = LABELS[localeFamily(language)] || LABELS.en;
      const normalizedLanguage = String(language || "en").toLowerCase();
      const normalizedDefault = String(defaultLanguage || "en").toLowerCase();
      const archiveUrl = normalizedLanguage === normalizedDefault ? "/archives/" : `/${normalizedLanguage}/archives/`;
      const prev = posts[index - 1];
      const next = posts[index + 1];
      const link = (target, labelKey, relation) => target
        ? `<a class="ep-post-navigation__link ep-post-navigation__link--${relation}" rel="${relation}" href="${escapeHtml(target.url)}"><span class="ep-post-navigation__direction">${escapeHtml(labels[labelKey])}</span><span class="ep-post-navigation__title">${escapeHtml(target.title)}</span></a>`
        : `<span class="ep-post-navigation__spacer" aria-hidden="true"></span>`;
      const archiveHtml = showArchive
        ? `<div class="ep-post-navigation__footer"><a class="ep-post-navigation__archive" href="${escapeHtml(archiveUrl)}">${escapeHtml(labels.archive)}</a></div>`
        : "";
      return `<nav class="ep-post-navigation" data-ep-post-nav="true" aria-label="${escapeHtml(labels.nav)}"><div class="ep-post-navigation__items">${link(prev, "newer", "prev")}${link(next, "older", "next")}</div>${archiveHtml}</nav>`;
    }
  };
}
