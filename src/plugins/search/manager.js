(() => {
  const meta = document.querySelector('meta[name="ep-search-config"]');
  if (!meta) return;

  function decode(value) {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value), (char) => char.charCodeAt(0))));
  }
  let config;
  try { config = decode(meta.content); } catch { return; }

  const ui = config;
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const icon = (name, className = "") => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (className) svg.setAttribute("class", className);
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    try {
      const sprite = new URL(String(config.iconsUrl || ""), location.href);
      if (sprite.origin === location.origin && /^\/(?:assets|_edgepress)\//.test(sprite.pathname)) use.setAttribute("href", `${sprite.pathname}${sprite.search}#${name}`);
    } catch {}
    svg.append(use);
    return svg;
  };
  const trigger = make("button", "ep-search-trigger");
  trigger.type = "button";
  trigger.dataset.epSearchOpen = "";
  trigger.setAttribute("aria-label", ui.open);
  trigger.setAttribute("aria-keyshortcuts", "Control+K Meta+K");
  trigger.append(icon("search"), make("span", "ep-search-visually-hidden", ui.open), make("kbd", "ep-search-trigger-key", "K"));
  const triggerTarget = document.querySelector(".ep-header-actions");
  if (triggerTarget) triggerTarget.append(trigger);
  else { trigger.classList.add("ep-search-trigger-floating"); document.body.append(trigger); }

  const layer = make("div", "ep-search-layer");
  layer.hidden = true;
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = '<div class="ep-search-scrim" data-search-dismiss></div><section class="ep-search-dialog" role="dialog" aria-modal="true" aria-labelledby="ep-search-title"><header class="ep-search-heading"><button type="button" class="ep-search-close" data-search-dismiss></button><div><p class="ep-search-eyebrow">EdgePress</p><h2 id="ep-search-title"></h2></div></header><form class="ep-search-form" role="search"><span class="ep-search-symbol" aria-hidden="true"></span><label class="ep-search-visually-hidden" for="ep-search-query"></label><input id="ep-search-query" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="ep-search-results"><kbd class="ep-search-shortcut">Esc</kbd></form><div class="ep-search-status" role="status" aria-live="polite"></div><div class="ep-search-results" id="ep-search-results" role="listbox"></div><footer class="ep-search-footer"><span></span><span class="ep-search-keys"><kbd>↑</kbd><kbd>↓</kbd> <span></span></span></footer></section>';
  document.body.append(layer);

  const dialog = layer.querySelector(".ep-search-dialog");
  const input = layer.querySelector("input");
  const results = layer.querySelector(".ep-search-results");
  const status = layer.querySelector(".ep-search-status");
  const closeButton = layer.querySelector(".ep-search-close");
  const resultHint = layer.querySelector(".ep-search-footer > span:first-child");
  const keyboardHint = layer.querySelector(".ep-search-keys > span");
  layer.querySelector("#ep-search-title").textContent = ui.title;
  layer.querySelector(".ep-search-visually-hidden").textContent = ui.label;
  input.placeholder = ui.placeholder;
  closeButton.setAttribute("aria-label", ui.close);
  closeButton.append(icon("x"));
  layer.querySelector(".ep-search-symbol").append(icon("search"));
  resultHint.textContent = ui.hint;
  keyboardHint.textContent = ui.shortcut;

  let index = null;
  let loading = null;
  let opener = null;
  let activeIndex = -1;
  let savedOverflow = "";
  let inertState = [];

  function searchLinks() {
    return [...results.querySelectorAll("a[role=option]")];
  }
  function statusMessage(message, kind = "") {
    status.replaceChildren();
    status.className = `ep-search-status${kind ? ` is-${kind}` : ""}`;
    status.textContent = message;
    results.replaceChildren();
    activeIndex = -1;
    input.removeAttribute("aria-activedescendant");
  }
  function showError() {
    statusMessage(ui.loadError, "error");
    const retry = make("button", "ep-search-retry", ui.retry);
    retry.type = "button";
    retry.addEventListener("click", () => { loading = null; loadIndex(); });
    status.append(retry);
  }
  function normalized(value) {
    return String(value || "").normalize("NFKC").toLocaleLowerCase(document.documentElement.lang || "en");
  }
  function safePath(value) {
    const path = String(value || "");
    if (!path.startsWith("/") || path.startsWith("//")) return "";
    try {
      const url = new URL(path, location.origin);
      return url.origin === location.origin ? `${url.pathname}${url.search}${url.hash}` : "";
    } catch { return ""; }
  }
  function render(query = "") {
    if (!Array.isArray(index)) return;
    const terms = normalized(query).trim().split(/\s+/).filter(Boolean);
    const matches = index.map((item, order) => {
      if (!item || typeof item !== "object") return null;
      const title = String(item.title || "");
      const summary = String(item.summary || "");
      const tags = Array.isArray(item.tags) ? item.tags.map(String) : [];
      const category = String(item.category || "");
      const titleText = normalized(title);
      const tagText = normalized(tags.join(" "));
      const allText = normalized(`${title} ${summary} ${category} ${tags.join(" ")}`);
      if (terms.some((term) => !allText.includes(term))) return null;
      const score = terms.reduce((total, term) => total + (titleText.includes(term) ? 5 : 0) + (tagText.includes(term) ? 2 : 0), 0);
      const url = safePath(item.url);
      return url ? { item, title, summary, category, order, score, url } : null;
    }).filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order).slice(0, ui.maxResults);

    status.className = "ep-search-status";
    status.replaceChildren();
    results.replaceChildren();
    activeIndex = -1;
    input.removeAttribute("aria-activedescendant");
    if (!matches.length) {
      status.textContent = terms.length ? `${ui.noResults} “${query.trim()}”` : ui.emptyIndex;
      return;
    }
    status.replaceChildren(make("span", "", ui.results), make("strong", "", String(matches.length)), make("span", "", ui.resultCount));
    for (const { item, title, summary, category, url } of matches) {
      const link = make("a", "ep-search-result");
      link.href = url;
      link.role = "option";
      link.id = `ep-search-result-${results.children.length}`;
      link.setAttribute("aria-selected", "false");
      const heading = make("strong", "ep-search-result-title", title);
      const excerpt = make("span", "ep-search-result-summary", summary);
      const meta = make("span", "ep-search-result-meta");
      const date = String(item.date || "");
      if (category) meta.append(make("span", "ep-search-meta-item", category));
      if (date) meta.append(make("time", "ep-search-meta-item", date));
      link.append(heading);
      if (summary) link.append(excerpt);
      if (meta.textContent) link.append(meta);
      results.append(link);
    }
  }
  async function loadIndex() {
    if (index) return render(input.value);
    if (loading) return loading;
    statusMessage(ui.loading, "loading");
    loading = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(ui.indexUrl, { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(`Search index request failed (${response.status}).`);
        const value = await response.json();
        if (!Array.isArray(value)) throw new Error("Search index must be a list.");
        index = value;
        render(input.value);
      } catch {
        loading = null;
        showError();
      } finally {
        clearTimeout(timeout);
      }
    })();
    return loading;
  }
  function activate(indexToActivate) {
    const links = searchLinks();
    if (!links.length) return;
    activeIndex = (indexToActivate + links.length) % links.length;
    links.forEach((link, position) => {
      const selected = position === activeIndex;
      link.setAttribute("aria-selected", String(selected));
      link.classList.toggle("is-active", selected);
    });
    input.setAttribute("aria-activedescendant", links[activeIndex].id);
    links[activeIndex].scrollIntoView({ block: "nearest" });
  }
  function open(event) {
    opener = event?.currentTarget || document.activeElement;
    layer.hidden = false;
    layer.inert = false;
    layer.setAttribute("aria-hidden", "false");
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inertState = [...document.body.children].filter((child) => child !== layer).map((child) => [child, child.inert]);
    for (const [child] of inertState) child.inert = true;
    input.focus();
    loadIndex();
  }
  function close() {
    if (layer.hidden) return;
    layer.hidden = true;
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = savedOverflow;
    for (const [child, wasInert] of inertState) child.inert = wasInert;
    inertState = [];
    input.removeAttribute("aria-activedescendant");
    opener?.focus?.();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ep-search-open]");
    if (button) open({ currentTarget: button });
  });
  layer.addEventListener("click", (event) => {
    if (event.target === layer || event.target.closest("[data-search-dismiss]")) close();
  });
  input.addEventListener("input", () => {
    if (index) render(input.value);
    else if (!loading) loadIndex();
  });
  layer.querySelector("form").addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("keydown", (event) => {
    const links = searchLinks();
    if (event.key === "ArrowDown" && links.length) { event.preventDefault(); activate(activeIndex + 1); }
    else if (event.key === "ArrowUp" && links.length) { event.preventDefault(); activate(activeIndex < 0 ? links.length - 1 : activeIndex - 1); }
    else if (event.key === "Enter" && activeIndex >= 0 && links[activeIndex]) { event.preventDefault(); links[activeIndex].click(); }
  });
  results.addEventListener("mousemove", (event) => {
    const link = event.target.closest("a[role=option]");
    if (link) activate(searchLinks().indexOf(link));
  });
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (layer.hidden) open(); else input.focus();
      return;
    }
    if (layer.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key === "Tab") {
      const focusable = [...dialog.querySelectorAll("button:not([disabled]), input:not([disabled]), a[href]")].filter((node) => !node.closest("[hidden]"));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
})();
