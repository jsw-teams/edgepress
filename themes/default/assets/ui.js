(() => {
  const locale = document.documentElement.lang || "en";
  const language = locale.toLowerCase().split("-")[0];
  const strings = language === "zh"
    ? { loading:"正在加载搜索索引…", loadError:"搜索索引加载失败，请重试。", noResults:"没有找到匹配内容，请尝试其他关键词。", copied:"已复制", copyFailed:"复制失败" }
    : { loading:"Loading the search index…", loadError:"The search index could not be loaded. Try again.", noResults:"No matching content. Try another search.", copied:"Copied", copyFailed:"Copy failed" };
  const backdrop = document.querySelector("[data-ep-backdrop]");
  const drawer = document.querySelector("[data-search-drawer]");
  const input = document.querySelector("[data-search-input]");
  const resultsBox = document.querySelector("[data-search-results]");
  let indexCache = null;
  let searchOpener = null;

  function openDrawer(event) {
    if (!drawer || !backdrop) return;
    searchOpener = event?.currentTarget || document.activeElement;
    drawer.inert = false;
    drawer.classList.add("is-open");
    backdrop.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    input?.focus();
    if (!indexCache) loadIndex();
  }

  function closeDrawer() {
    if (!drawer || !backdrop) return;
    drawer.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    drawer.inert = true;
    searchOpener?.focus?.();
  }

  function showMessage(message) {
    if (!resultsBox) return;
    const note = document.createElement("p");
    note.className = "ep-empty";
    note.textContent = message;
    resultsBox.replaceChildren(note);
  }

  async function loadIndex() {
    if (!resultsBox) return;
    showMessage(strings.loading);
    try {
      const indexUrl = document.querySelector('meta[name="ep-search-index"]')?.content || "/search-index.json";
      const response = await fetch(indexUrl, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("index fetch failed");
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error("invalid index");
      indexCache = items;
      renderResults("");
    } catch {
      showMessage(strings.loadError);
    }
  }

  function renderResults(query) {
    if (!resultsBox || !indexCache) return;
    const needle = query.trim().toLocaleLowerCase(locale);
    const matches = needle
      ? indexCache.filter((item) => `${item.title} ${item.summary} ${(item.tags || []).join(" ")}`.toLocaleLowerCase(locale).includes(needle))
      : indexCache.slice(0, 8);
    if (!matches.length) return showMessage(strings.noResults);
    const fragment = document.createDocumentFragment();
    for (const item of matches) {
      const link = document.createElement("a");
      const href = String(item.url || "");
      if (!href.startsWith("/") || href.startsWith("//")) continue;
      link.className = "ep-card ep-search-result";
      link.href = href;
      const title = document.createElement("strong");
      title.textContent = String(item.title || "");
      const summary = document.createElement("span");
      summary.textContent = String(item.summary || "");
      const meta = document.createElement("span");
      meta.className = "ep-card-meta";
      meta.textContent = [item.date, item.category].filter(Boolean).join(" · ");
      link.append(title, summary, meta);
      fragment.append(link);
    }
    resultsBox.replaceChildren(fragment);
  }

  document.querySelectorAll("[data-open-search]").forEach((button) => button.addEventListener("click", openDrawer));
  document.querySelectorAll("[data-close-drawer]").forEach((button) => button.addEventListener("click", closeDrawer));
  backdrop?.addEventListener("click", closeDrawer);
  input?.addEventListener("input", (event) => renderResults(event.target.value));
  document.querySelector("[data-privacy-settings]")?.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("edgepress:privacy-settings"));
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openDrawer({ currentTarget: document.activeElement });
    } else if (event.key === "Escape" && drawer?.classList.contains("is-open")) {
      event.preventDefault();
      closeDrawer();
    }
  });

  document.querySelectorAll("[data-copy-code]").forEach((button) => button.addEventListener("click", async () => {
    const code = button.closest(".ep-code-block")?.querySelector("pre code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      button.textContent = strings.copied;
    } catch {
      button.textContent = strings.copyFailed;
    }
  }));
})();
