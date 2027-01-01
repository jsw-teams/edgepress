(()=>{
  window.EdgePress.register("search", "body", (body, scope) => {
    const ui = scope.config("search");
    if (!ui) return;
    const { element, identify } = scope;
    const locale = document.documentElement.lang || "en";
    const normalized = value => String(value || "").normalize("NFKC").toLocaleLowerCase(locale);
    const icon = name => {
      const node = element("span", "ep-search-icon ep-search-icon--" + name);
      node.setAttribute("aria-hidden", "true");
      if (name === "x") node.textContent = "×";
      return node;
    };
    const triggers = body.querySelectorAll("[data-ep-search-open]");
    if (!triggers.length) {
      const button = element("button", "ep-search-trigger");
      button.dataset.epSearchOpen = "";
      button.setAttribute("aria-label", ui.open);
      button.title = ui.title;
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-keyshortcuts", "Control+K Meta+K");
      button.append(icon("search"), element("span", "ep-search-trigger-label", ui.open));
      const toolbar = body.querySelector(".ep-header-actions");
      if (toolbar) toolbar.prepend(button);
      else { button.classList.add("ep-search-trigger-floating"); body.append(button); }
      scope.cleanup(() => button.remove());
    }
    let lastQuery = "", index, current;
    function prepare(items) {
      if (!Array.isArray(items)) throw new Error("Bad search index");
      const data = [];
      for (const entry of items) {
        if (!entry || typeof entry.url !== "string" || !/^\/(?!\/)/.test(entry.url) || entry.url.includes("\\")) continue;
        const title = String(entry.title || "").trim();
        if (!title) continue;
        let path;
        try { path = new URL(entry.url, location.origin); } catch { continue; }
        if (path.origin !== location.origin) continue;
        const text = normalized(title);
        const tags = normalized([entry.category, ...Array.isArray(entry.tags) ? entry.tags : []].join(" "));
        const sections = (Array.isArray(entry.sections) ? entry.sections : []).filter(item => item?.id && item.text)
          .map(item => ({ text: String(item.text), id: String(item.id), key: normalized(item.text) }));
        data.push({ ...entry, title, url: path.pathname + path.search, text, tags, sections, corpus: text + " " + tags + " " + normalized(entry.summary) });
      }
      return data;
    }
    function queryIndex(query) {
      const terms = [...new Set(normalized(query).split(/\s+/))];
      const matches = [];
      for (const item of index) {
        const remaining = terms.filter(term => !item.corpus.includes(term));
        let section, best = 0;
        for (const part of item.sections) {
          if (!remaining.every(term => part.key.includes(term))) continue;
          const weight = terms.reduce((n, term) => n + Number(part.key.includes(term)), 0);
          if (weight > best) { section = part; best = weight; }
        }
        if (remaining.length && !section) continue;
        const sectionLink = section && !terms.every(term => item.text.includes(term));
        const score = terms.reduce((sum, term) => sum +
          (item.text.startsWith(term) ? 9 : item.text.includes(term) ? 6 : item.tags.includes(term) ? 3 : 0), best * 2);
        matches.push({ item, score, section: sectionLink ? section : undefined });
      }
      return matches.sort((a,b) => b.score - a.score).slice(0, ui.maxResults);
    }

    function open(opener) {
      if (current) { current.root.querySelector("input").focus(); return; }
      if (document.querySelector("dialog:modal")) return;
      document.dispatchEvent(new Event("ep:search-open"));
      const dialog = element("dialog", "ep-dialog ep-search-dialog");
      const heading = element("header", "ep-search-heading");
      const title = element("h2", "", ui.title);
      dialog.setAttribute("aria-labelledby", identify(title, "ep-search-title"));
      const dismiss = element("button", "ep-search-close");
      dismiss.setAttribute("aria-label", ui.close);
      dismiss.append(icon("x"));
      heading.append(title, dismiss);
      const form = element("form", "ep-search-form");
      form.setAttribute("role", "search");
      const input = element("input");
      Object.assign(input, { type: "search", id: "ep-search-query", value: lastQuery, placeholder: ui.placeholder, spellcheck: false, autocomplete: "off", enterKeyHint: "search" });
      input.setAttribute("role", "combobox");
      input.setAttribute("aria-label", ui.label);
      input.setAttribute("aria-autocomplete", "list");
      input.setAttribute("aria-expanded", "false");
      form.append(icon("search"), input);
      const info = element("div", "ep-search-state");
      const status = element("p", "ep-search-status", ui.start);
      status.setAttribute("role", "status");
      const retry = element("button", "ep-search-retry", ui.retry);
      retry.hidden = true;
      info.append(status, retry);
      const results = element("div", "ep-search-results");
      results.setAttribute("role", "listbox");
      results.setAttribute("aria-label", ui.results);
      input.setAttribute("aria-controls", identify(results, "ep-search-results"));
      results.hidden = true;
      dialog.append(heading, form, info, results, element("footer", "ep-search-footer", ui.hint));
      const view = scope.dialog(dialog, { opener, focus: input, close: () => { current = null; lastQuery = input.value; } });
      current = view;
      input.select();
      let composing = false, active = -1, options = [], loading = false;
      function clear(message) {
        input.removeAttribute("aria-activedescendant");
        input.setAttribute("aria-expanded", "false");
        results.hidden = true;
        results.replaceChildren();
        options = [];
        active = -1;
        status.textContent = message;
        retry.hidden = true;
      }
      function render() {
        if (view.signal.aborted || composing) return;
        const query = input.value.trim();
        if (!query) return clear(ui.start);
        if (!index) return load();
        if (!index.length) return clear(ui.emptyIndex);
        const matches = queryIndex(query);
        clear(matches.length ? matches.length + " " + ui.resultCount : ui.noResults + " “" + query + "”");
        if (!matches.length) return;
        options = matches.map(({ item, section }) => {
          const link = element("a", "ep-search-result");
          link.href = item.url + (section ? "#" + encodeURIComponent(section.id) : "");
          identify(link, "ep-result");
          link.tabIndex = -1;
          link.setAttribute("role", "option");
          link.setAttribute("aria-selected", "false");
          const copy = element("span", "ep-search-result-copy");
          copy.append(element("strong", "ep-search-result-title", item.title));
          if (section) copy.append(element("span", "ep-search-result-section", "↳ " + section.text));
          else if (item.summary) copy.append(element("span", "ep-search-result-summary", item.summary));
          const meta = element("span", "ep-search-result-meta");
          if (item.category) meta.append(element("span", "", item.category));
          if (item.date) {
            const stamp = element("time", "", item.date.split("T")[0]);
            stamp.dateTime = item.date;
            meta.append(stamp);
          }
          link.append(copy);
          if (meta.childElementCount) link.append(meta);
          return link;
        });
        results.append(...options);
        results.hidden = false;
        results.scrollTop = 0;
        input.setAttribute("aria-expanded", "true");
      }
      async function load() {
        if (loading) return;
        loading = true;
        clear(ui.loading);
        const request = view.child();
        const cancel = request.timeout(request.dispose, ui.timeout);
        try {
          const response = await fetch(ui.indexUrl, { mode: "same-origin", signal: request.signal, headers: { Accept: "application/json" } });
          if (!response.ok) throw new Error("Search index unavailable");
          const json = await response.json();
          if (view.signal.aborted) return;
          index = prepare(json);
          render();
        } catch {
          if (view.signal.aborted) return;
          clear(ui.loadError);
          retry.hidden = false;
        } finally {
          cancel();
          request.dispose();
          loading = false;
        }
      }
      function activate(index) {
        options[active]?.setAttribute("aria-selected", "false");
        active = (index + options.length) % options.length;
        const selected = options[active];
        selected.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", selected.id);
        selected.scrollIntoView({ block: "nearest" });
      }
      view.listen(dismiss, "click", view.dispose);
      view.listen(retry, "click", () => { input.focus(); load(); });
      view.listen(input, "compositionstart", () => { composing = true; });
      view.listen(input, "compositionend", () => { composing = false; render(); });
      view.listen(input, "input", e => { if (!e.isComposing) render(); });
      view.listen(dialog, "cancel", e => { if (composing) e.preventDefault(); });
      view.listen(form, "submit", e => {
        e.preventDefault();
        if (!composing) options[Math.max(0, active)]?.click();
      });
      view.listen(input, "keydown", e => {
        if (composing || e.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") { e.preventDefault(); view.dispose(); return; }
        if (!options.length) return;
        if (e.key === "ArrowDown") { e.preventDefault(); activate(active + 1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); activate(active < 0 ? options.length - 1 : active - 1); }
      });
      view.listen(results, "click", e => {
        const result = e.target.closest("a");
        if (!result || e.button || e.defaultPrevented || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
        if (result.pathname === location.pathname && result.hash) {
          const heading = document.getElementById(decodeURIComponent(result.hash.slice(1)));
          if (heading) {
            view.dispose();
            scope.emit("reveal", heading);
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
          }
        }
      });
      const fit = () => {
        if (!window.visualViewport) return;
        dialog.style.setProperty("--viewport", visualViewport.height + "px");
        dialog.style.setProperty("--viewport-top", visualViewport.offsetTop + "px");
      };
      view.listen(window.visualViewport, "resize", fit);
      fit();
      render();
    }
    scope.listen(document, "click", event => {
      const trigger = event.target.closest?.("[data-ep-search-open]");
      if (trigger) open(trigger);
    });
    scope.listen(document, "keydown", e => {
      if (!e.defaultPrevented && !e.altKey && !e.shiftKey && !e.isComposing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (!current && document.querySelector("dialog:modal")) return;
        e.preventDefault();
        open(document.activeElement);
      }
    });
  });
})();
