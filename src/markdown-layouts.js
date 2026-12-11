const layoutVariants = Object.freeze({
  hero: new Set(["spotlight", "centered"]),
  cards: new Set(["featured", "quiet"]),
  steps: new Set(["compact"]),
  split: new Set(["surface"]),
  callout: new Set(["warning", "success"]),
  feature: new Set(["surface", "line"]),
  tiles: new Set(["featured"]),
  timeline: new Set(["compact"]),
  metrics: new Set(["compact"]),
  faq: new Set(["flat"]),
  action: new Set(["brand"]),
  links: new Set(["rows"]),
  mount: new Set(),
});

export const markdownLayoutNames = new Set(Object.keys(layoutVariants));

export function isMarkdownLayoutVariant(name, variant) {
  return !variant || layoutVariants[name]?.has(variant) === true;
}

function layoutClass(name, variant) {
  return `ep-layout ep-layout--${name}${variant ? ` ep-layout--variant-${variant}` : ""}`;
}

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderFaq(source, render) {
  const html = render(source);
  const question = /<h3 id="([A-Za-z][A-Za-z0-9_-]*)">([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3 id="|$)/g;
  let match;
  let cursor = 0;
  let found = false;
  let output = "";

  while ((match = question.exec(html))) {
    found = true;
    output += html.slice(cursor, match.index);
    output += `<details class="ep-faq-item"><summary id="${match[1]}">${match[2]}</summary><div class="ep-faq-answer">${match[3].trim()}</div></details>`;
    cursor = question.lastIndex;
  }

  if (!found) throw new Error('Markdown "faq" layout requires one or more ### question headings');
  return output + html.slice(cursor);
}

export function renderMarkdownLayout({ name, variant, label, wrapper, source, parts, renderPart }) {
  if (name === "mount") {
    if (source.trim()) throw new Error('Markdown "mount" layout only accepts its label in the directive');
    if (!label?.trim()) throw new Error('Markdown "mount" layout requires a quoted accessible label');
    return `<div class="${layoutClass(name, variant)}"${wrapper} data-tool-mount="" role="region" aria-label="${escapeAttribute(label.trim())}"></div>`;
  }

  if (name === "hero" || name === "split" || name === "feature") {
    const secondary = parts[1]?.trim()
      ? `<div class="ep-layout__secondary">${renderPart(parts[1])}</div>`
      : "";
    return `<div class="${layoutClass(name, variant)}"${wrapper}><div class="ep-layout__primary">${renderPart(parts[0])}</div>${secondary}</div>`;
  }

  if (name === "callout") {
    return `<aside class="${layoutClass(name, variant)}" role="note"${wrapper}>${renderPart(source)}</aside>`;
  }

  if (name === "faq") {
    return `<div class="${layoutClass(name, variant)}"${wrapper}>${renderFaq(source, (value) => renderPart(value))}</div>`;
  }

  return `<div class="${layoutClass(name, variant)}"${wrapper}>${renderPart(source, name)}</div>`;
}
