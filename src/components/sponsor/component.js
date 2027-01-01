import { componentMessages, sponsorMessages } from "../i18n.js";
import { assertSafeUrl, escapeHtml } from "../../html.js";

function normalizeChannels(list = []) {
  if (!Array.isArray(list)) throw new Error("sponsor.channels must be an array");
  return list.map((item, idx) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`sponsor.channels[${idx}] must be an object`);
    const label = String(item.label || item.name || "").trim();
    if (!label) throw new Error(`sponsor.channels[${idx}] needs a label`);
    const qr = typeof item.qr === "string" && item.qr.trim() ? item.qr.trim() : "";
    const url = typeof item.url === "string" && item.url.trim() ? item.url.trim() : "";
    if (!qr && !url) throw new Error(`sponsor.channels[${idx}] needs qr or url`);
    if (qr) assertSafeUrl("img", "src", qr);
    if (url) assertSafeUrl("a", "href", url);
    return {
      id: String(item.id || `channel-${idx + 1}`).replace(/[^a-z0-9_-]/gi, "-"),
      label,
      qr,
      url,
      note: typeof item.note === "string" ? item.note.trim() : ""
    };
  });
}

export function renderSponsor(attrs = {}, options = {}) {
  const messages = componentMessages(sponsorMessages, options.language);
  const channels = normalizeChannels(attrs.channels ?? options.channels ?? []);
  const title = String(attrs.title || options.title || messages.title).trim();
  const description = String(attrs.description || options.description || messages.description).trim();
  const triggerLabel = String(attrs.triggerLabel || options.triggerLabel || messages.trigger).trim();
  const interactive = attrs.interactive !== false && options.interactive !== false;
  const collapsed = attrs.collapsed !== undefined ? attrs.collapsed !== false : options.collapsed !== false;
  const idAttr = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
  const extraClass = attrs.class ? ` ${escapeHtml(attrs.class)}` : "";

  const tabsHtml = channels.length > 1
    ? `<div class="ep-sponsor-tabs" role="tablist" aria-label="${escapeHtml(title)}">` +
      channels.map((ch, idx) =>
        `<button type="button" class="ep-sponsor-tab" role="tab" aria-selected="${idx === 0 ? "true" : "false"}" data-ep-sponsor-tab="${escapeHtml(ch.id)}">${escapeHtml(ch.label)}</button>`
      ).join("") + `</div>`
    : "";

  const panelsHtml = channels.map((ch, idx) => {
    const external = /^https?:\/\//i.test(ch.url);
    const rel = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    const qrHtml = ch.qr
      ? `<div class="ep-sponsor-qr" data-ep-sponsor-qr-src="${escapeHtml(ch.qr)}" data-ep-sponsor-qr-alt="${escapeHtml(ch.label)}"><noscript><img src="${escapeHtml(ch.qr)}" alt="${escapeHtml(ch.label)}" loading="lazy" decoding="async"></noscript></div>`
      : "";
    const linkHtml = ch.url
      ? `<a class="ep-sponsor-link" href="${escapeHtml(ch.url)}"${rel}>${escapeHtml(ch.label)}</a>`
      : "";
    const noteHtml = ch.note ? `<p class="ep-sponsor-note">${escapeHtml(ch.note)}</p>` : "";
    return `<div class="ep-sponsor-panel" role="tabpanel" data-ep-sponsor-panel="${escapeHtml(ch.id)}"${idx > 0 ? " hidden" : ""}>${qrHtml}${linkHtml}${noteHtml}</div>`;
  }).join("");

  return [
    `<aside${idAttr} class="ep-block ep-block--sponsor ep-sponsor${extraClass}"`,
    ` data-ep-sponsor="true"`,
    ` data-ep-sponsor-interactive="${interactive ? "true" : "false"}"`,
    ` data-ep-sponsor-collapsed="${collapsed ? "true" : "false"}"`,
    ` aria-label="${escapeHtml(title)}">`,
    `<div class="ep-sponsor-bar">`,
    `<div class="ep-sponsor-copy">`,
    `<strong class="ep-sponsor-title">${escapeHtml(title)}</strong>`,
    description ? `<span class="ep-sponsor-desc">${escapeHtml(description)}</span>` : "",
    `</div>`,
    interactive && channels.length
      ? `<button type="button" class="ep-sponsor-trigger" data-ep-sponsor-toggle aria-expanded="${collapsed ? "false" : "true"}">${escapeHtml(triggerLabel)}</button>`
      : "",
    `</div>`,
    channels.length
      ? `<div class="ep-sponsor-body" data-ep-sponsor-body${interactive && collapsed ? " hidden" : ""}>${tabsHtml}${panelsHtml}</div>`
      : "",
    `</aside>`
  ].join("");
}

export function createSponsorComponent(config = {}) {
  const source = config.components?.sponsor;
  const settings = source && typeof source === "object" ? source : {};
  const enabled = source !== false && settings.enabled !== false;
  const channels = settings.channels ? normalizeChannels(settings.channels) : [];
  for (const key of ["autoPost", "interactive", "collapsed"]) {
    if (settings[key] !== undefined && typeof settings[key] !== "boolean") {
      throw new Error(`components.sponsor.${key} must be boolean`);
    }
  }
  return {
    name: "sponsor",
    enabled,
    autoPost: enabled && settings.autoPost === true && channels.length > 0,
    interactive: settings.interactive !== false,
    collapsed: settings.collapsed !== false,
    channels,
    title: settings.title,
    description: settings.description,
    triggerLabel: settings.triggerLabel,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    renderForPost(language) {
      if (!this.autoPost) return "";
      return renderSponsor({}, {
        language,
        channels: this.channels,
        title: this.title,
        description: this.description,
        triggerLabel: this.triggerLabel,
        interactive: this.interactive,
        collapsed: this.collapsed
      });
    }
  };
}
