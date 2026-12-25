(() => {
  const meta = document.querySelector('meta[name="ep-search-config"]');
  if (!meta || typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;

  let ui;
  try {
    ui = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content), (char) => char.charCodeAt(0))));
  } catch { return; }

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const icon = (name) => {
    const node = make("span", "ep-search-icon ti ti-" + name);
    node.setAttribute("aria-hidden", "true");
    return node;
  };
  const keyboard = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : ui.shortcut;
  const trigger = make("button", "ep-search-trigger");
  trigger.type = "button";
  trigger.dataset.epSearchOpen = "";
  trigger.setAttribute("aria-label", ui.open);
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-controls", "ep-search");
  trigger.setAttribute("aria-keyshortcuts", "Control+K Meta+K");
  const key = make("kbd", "ep-search-trigger-key", keyboard);
  key.setAttribute("aria-hidden", "true");
  trigger.append(icon("search"), make("span", "ep-search-trigger-label", ui.open), key);
  const target = document.querySelector(".ep-header-actions");
  if (target?.hasAttribute("data-ep-header-tools")) target.prepend(trigger);
  else if (target) target.append(trigger);
  else { trigger.classList.add("ep-search-trigger-floating"); document.body.append(trigger); }
  const menuToggle = target?.closest(".ep-header-inner")?.querySelector(":scope > .ep-nav-toggle");
  let mobileTrigger = null;
  if (menuToggle && !target.hasAttribute("data-ep-header-tools")) {
    mobileTrigger = trigger.cloneNode(true);
    mobileTrigger.classList.add("ep-search-trigger-mobile");
    trigger.classList.add("ep-search-trigger-desktop");
    menuToggle.before(mobileTrigger);
  }

  const dialog = make("dialog", "ep-search-dialog");
  dialog.id = "ep-search";
  dialog.setAttribute("aria-labelledby", "ep-search-title");
  dialog.innerHTML = '<header class="ep-search-heading"><h2 id="ep-search-title"></h2><button type="button" class="ep-search-close" data-search-dismiss></button></header><form class="ep-search-form" role="search"><span class="ep-search-symbol" aria-hidden="true"></span><label class="ep-search-visually-hidden" for="ep-search-query"></label><input id="ep-search-query" type="search" autocomplete="off" enterkeyhint="search" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ep-search-results"></form><div class="ep-search-state"><p class="ep-search-status" role="status" aria-live="polite" aria-atomic="true"></p></div><div class="ep-search-results" id="ep-search-results" role="listbox" hidden></div><footer class="ep-search-footer"></footer>';
  document.body.append(dialog);

  const input = dialog.querySelector("input");
  const results = dialog.querySelector(".ep-search-results");
  const state = dialog.querySelector(".ep-search-state");
  const status = dialog.querySelector(".ep-search-status");
  const closeButton = dialog.querySelector(".ep-search-close");
  const retry = make("button", "ep-search-retry", ui.retry);
  retry.type = "button";
  retry.hidden = true;
  state.append(retry);
  dialog.querySelector("#ep-search-title").textContent = ui.title;
  dialog.querySelector(".ep-search-visually-hidden").textContent = ui.label;
  results.setAttribute("aria-label", ui.results);
  input.placeholder = ui.placeholder;
  closeButton.setAttribute("aria-label", ui.close);
  closeButton.append(icon("x"));
  dialog.querySelector(".ep-search-symbol").append(icon("search"));
  dialog.querySelector(".ep-search-footer").textContent = ui.hint;

  let index = null;
  let loading = null;
  let opener = null;
  let options = [];
  let activeIndex = -1;
  let composing = false;

  function clearOptions(message) {
    input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-expanded", "false");
    results.hidden = true;
    results.replaceChildren();
    options = [];
    activeIndex = -1;
    status.textContent = message;
    retry.hidden = true;
  }
  function normalized(value) {
    return String(value || "").normalize("NFKC").toLocaleLowerCase(document.documentElement.lang || "en");
  }
  function safePath(value) {
    const path = String(value || "");
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "";
    try {
      const url = new URL(path, location.origin);
      return url.origin === location.origin ? url.pathname + url.search + url.hash : "";
    } catch { return ""; }
  }
  function prepare(indexItems) {
    return indexItems.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const title = String(item.title || "").trim();
      const url = safePath(item.url);
      if (!title || !url) return [];
      const summary = String(item.summary || "");
      const tags = Array.isArray(item.tags) ? item.tags.map(String).join(" ") : "";
      const category = String(item.category || "");
      return [{
        title, url, summary, category, date: String(item.date || ""),
        titleText: normalized(title), tagText: normalized(tags),
        allText: normalized([title, tags, category, summary].join(" "))
      }];
    });
  }
  function render(query = "") {
    if (!index) return;
    const cleaned = query.trim();
    if (!cleaned || !index.length) {
      clearOptions(index.length ? ui.start : ui.emptyIndex);
      return;
    }
    const terms = normalized(cleaned).split(/\s+/).filter(Boolean);
    const matches = index.filter((item) => terms.every((term) => item.allText.includes(term)))
      .map((item) => ({
        item,
        score: terms.reduce((total, term) => total + (item.titleText.startsWith(term) ? 8 : item.titleText.includes(term) ? 5 : 0) + (item.tagText.includes(term) ? 2 : 0), 0)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, ui.maxResults);
    clearOptions(matches.length ? matches.length + " " + ui.resultCount : ui.noResults + " “" + cleaned + "”");
    if (!matches.length) return;

    const entries = document.createDocumentFragment();
    options = matches.map(({ item }, i) => {
      const link = make("a", "ep-search-result");
      link.href = item.url;
      link.id = "ep-search-result-" + i;
      link.tabIndex = -1;
      link.setAttribute("role", "option");
      link.setAttribute("aria-selected", "false");
      const copy = make("span", "ep-search-result-copy");
      copy.append(make("strong", "ep-search-result-title", item.title));
      if (item.summary) copy.append(make("span", "ep-search-result-summary", item.summary));
      const context = make("span", "ep-search-result-meta");
      if (item.category) context.append(make("span", "", item.category));
      if (item.date) {
        const date = make("time", "", item.date);
        if (/^\d{4}-\d{2}-\d{2}$/.test(item.date)) date.dateTime = item.date;
        context.append(date);
      }
      link.append(copy);
      if (context.childElementCount) link.append(context);
      entries.append(link);
      return link;
    });
    results.append(entries);
    results.hidden = false;
    results.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
  }
  function loadIndex() {
    if (index) return render(input.value);
    if (loading) return loading;
    clearOptions(ui.loading);
    loading = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(ui.indexUrl, { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error("Search index unavailable");
        const value = await response.json();
        if (!Array.isArray(value)) throw new Error("Invalid search index");
        index = prepare(value);
        if (!composing) render(input.value);
      } catch {
        clearOptions(ui.loadError);
        retry.hidden = false;
      } finally {
        clearTimeout(timeout);
        loading = null;
      }
    })();
    return loading;
  }
  function activate(next) {
    if (!options.length) return;
    if (activeIndex >= 0) options[activeIndex].setAttribute("aria-selected", "false");
    activeIndex = (next + options.length) % options.length;
    const selected = options[activeIndex];
    selected.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", selected.id);
    selected.scrollIntoView({ block: "nearest" });
  }
  function open(source) {
    if (dialog.open) { input.focus(); return; }
    if (document.querySelector("dialog:modal")) return;
    opener = source || document.activeElement;
    document.dispatchEvent(new Event("ep:search-open"));
    dialog.showModal();
    document.documentElement.classList.add("ep-search-open");
    input.focus();
    loadIndex();
  }
  function close() {
    if (dialog.open) dialog.close();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ep-search-open]");
    if (button) open(button);
  });
  closeButton.addEventListener("click", close);
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !composing && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      close();
    }
  });
  let pressedOutside = false;
  const outside = (event) => {
    const r = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
  };
  dialog.addEventListener("pointerdown", (event) => { pressedOutside = outside(event); });
  dialog.addEventListener("click", (event) => { if (pressedOutside && outside(event)) close(); pressedOutside = false; });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("ep-search-open");
    composing = false;
    if (opener?.isConnected && opener.getClientRects().length) opener.focus();
    else (mobileTrigger?.getClientRects().length ? mobileTrigger : trigger).focus();
  });

  const update = () => { if (index) render(input.value); };
  retry.addEventListener("click", () => { input.focus(); loadIndex(); });
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; update(); });
  input.addEventListener("input", (event) => { if (!composing && !event.isComposing) update(); });
  dialog.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!composing && options.length) options[Math.max(0, activeIndex)].click();
  });
  input.addEventListener("keydown", (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || !options.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); activate(activeIndex + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); activate(activeIndex < 0 ? options.length - 1 : activeIndex - 1); }
  });
  document.addEventListener("keydown", (event) => {
    if (document.querySelector('.ep-consent-layer:not([hidden])') || event.isComposing || event.defaultPrevented || event.altKey || event.shiftKey) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && (dialog.open || !document.querySelector("dialog:modal"))) {
      event.preventDefault();
      open();
    }
  });
})();
