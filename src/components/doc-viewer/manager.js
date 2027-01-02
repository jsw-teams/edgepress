(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const t = engine.messages({
    en: {
      load: "Load document preview",
      unload: "Close preview",
      expand: "Expand",
      restore: "Exit expanded view",
      loading: "Loading document…",
      failed: "Could not preview this document inline. Use the direct link above.",
      deferred: "Document preview paused in data-saver mode.",
      external: "Inline preview is unavailable for this format. Open or download the source file."
    },
    "zh-CN": {
      load: "加载文档预览",
      unload: "关闭预览",
      expand: "展开阅读",
      restore: "退出展开",
      loading: "正在加载文档…",
      failed: "无法内联预览此文档，请使用上方链接打开或下载。",
      deferred: "省流模式下暂未自动加载文档预览。",
      external: "当前格式不支持浏览器内联预览，请直接打开或下载源文件。"
    },
    "zh-TW": {
      load: "載入文件預覽",
      unload: "關閉預覽",
      expand: "展開閱讀",
      restore: "退出展開",
      loading: "正在載入文件…",
      failed: "無法內嵌預覽此文件，請使用上方連結開啟或下載。",
      deferred: "省流模式下暫未自動載入文件預覽。",
      external: "目前格式不支援瀏覽器內嵌預覽，請直接開啟或下載原始檔案。"
    },
    ja: {
      load: "ドキュメントを読み込む",
      unload: "プレビューを閉じる",
      expand: "拡大表示",
      restore: "拡大を終了",
      loading: "ドキュメントを読み込んでいます…",
      failed: "インライン表示できませんでした。上のリンクから開いてください。",
      deferred: "省データモードのためプレビューを待機しています。",
      external: "この形式はインライン表示に対応していません。上のリンクから開いてください。"
    }
  });

  const isLowMode = () => document.documentElement.dataset.epDataSaver === "low";

  engine.register("docViewer", "[data-ep-doc-viewer]", (root, scope) => {
    const { element, listen, announce } = scope;
    const interactive = root.dataset.epDocInteractive !== "false";
    const previewable = root.dataset.epDocPreviewable === "true";
    const src = root.dataset.epDocSrc || "";
    const manifestUrl = root.dataset.epDocManifest || "";
    const chapters = (() => {
      try { return JSON.parse(root.dataset.epDocChapters || "[]"); } catch { return []; }
    })();
    const format = root.dataset.epDocFormat || "file";
    const title = root.dataset.epDocTitle || "Document";
    const deferExplicit = root.dataset.epDocDefer === "true";
    const actions = root.querySelector(".ep-doc-actions");
    const stage = root.querySelector(".ep-doc-stage");
    if ((!src && !manifestUrl) || !stage) return;

    let loaded = false;
    let expanded = false;
    let fetchScope = null;
    let activeBlobUrl = null;
    const revokeBlob = () => {
      if (activeBlobUrl) { URL.revokeObjectURL(activeBlobUrl); activeBlobUrl = null; }
    };

    const toggleBtn = interactive && previewable ? element("button", "ep-doc-btn ep-doc-toggle", t.load) : null;
    const expandBtn = interactive && previewable ? element("button", "ep-doc-btn ep-doc-expand", t.expand) : null;
    if (toggleBtn && actions) actions.prepend(toggleBtn);
    if (expandBtn && actions) {
      expandBtn.hidden = true;
      actions.append(expandBtn);
    }

    function setExpanded(next) {
      expanded = Boolean(next && loaded);
      root.toggleAttribute("data-ep-doc-expanded", expanded);
      if (expandBtn) {
        expandBtn.textContent = expanded ? t.restore : t.expand;
        expandBtn.setAttribute("aria-pressed", String(expanded));
      }
      document.documentElement.classList.toggle("ep-doc-lock", Boolean(document.querySelector("[data-ep-doc-expanded]")));
    }

    function showPlaceholder(message, offerButton) {
      stage.replaceChildren();
      const box = element("div", "ep-doc-placeholder");
      box.append(element("p", "ep-doc-status", message));
      if (offerButton && interactive && previewable) {
        const trigger = element("button", "ep-doc-load", t.load + " (" + format.toUpperCase() + ")");
        listen(trigger, "click", () => loadPreview(true));
        box.append(trigger);
      }
      stage.append(box);
    }

    function unload() {
      fetchScope?.dispose();
      fetchScope = null;
      revokeBlob();
      loaded = false;
      setExpanded(false);
      root.removeAttribute("data-ep-media-loaded");
      if (toggleBtn) toggleBtn.textContent = t.load;
      if (expandBtn) expandBtn.hidden = true;
      showPlaceholder(isLowMode() ? t.deferred : t.load, true);
    }

    async function loadPreview(manual = false) {
      if (!previewable) {
        showPlaceholder(t.external, false);
        return;
      }
      if (!manual && (deferExplicit || isLowMode())) {
        showPlaceholder(t.deferred, true);
        return;
      }
      if (loaded) return;
      fetchScope?.dispose();
      fetchScope = scope.child();
      revokeBlob();
      loaded = true;
      root.dataset.epMediaLoaded = "";
      if (toggleBtn) toggleBtn.textContent = t.unload;
      if (expandBtn) expandBtn.hidden = false;
      stage.replaceChildren();

      if (manifestUrl && engine.fetchChunked) {
        const progressBox = element("div", "ep-doc-placeholder");
        const statusEl = element("p", "ep-doc-status", t.loading);
        const barTrack = element("div", "ep-doc-progress");
        const barFill = element("span", "ep-doc-progress-fill");
        barTrack.append(barFill);
        progressBox.append(statusEl, barTrack);
        stage.append(progressBox);
        try {
          const chunked = await engine.fetchChunked(manifestUrl, {
            signal: fetchScope.signal,
            onProgress({ loadedChunks, totalChunks, percent }) {
              statusEl.textContent = `${t.loading} ${loadedChunks}/${totalChunks} (${percent}%)`;
              barFill.style.inlineSize = percent + "%";
            }
          });
          if (fetchScope.signal.aborted) return;
          if (chunked.manifest.strategy === "pages") {
            let currentPage = 1;
            const totalPages = chunked.manifest.totalPages || chunked.manifest.chunks.length;
            const pager = element("div", "ep-doc-pager");
            const prevBtn = element("button", "ep-doc-btn", "←");
            const pageInfo = element("span", "ep-doc-page-info", `1 / ${totalPages}`);
            const nextBtn = element("button", "ep-doc-btn", "→");
            const pre = element("pre", "ep-doc-text");
            pre.tabIndex = 0;
            const telemetry = element("div", "ep-doc-telemetry");
            telemetry.setAttribute("aria-live", "polite");
            pager.append(prevBtn, pageInfo, nextBtn);
            if (chapters.length) {
              const chapNav = element("div", "ep-doc-chapters");
              for (const ch of chapters) {
                const b = element("button", "ep-doc-btn", ch.title);
                listen(b, "click", () => renderPage(Math.max(1, Math.min(totalPages, Number(ch.page) || 1))));
                chapNav.append(b);
              }
              pager.append(chapNav);
            }
            async function renderPage(p) {
              currentPage = p;
              prevBtn.disabled = currentPage <= 1;
              nextBtn.disabled = currentPage >= totalPages;
              pageInfo.textContent = `${currentPage} / ${totalPages}`;
              pre.textContent = t.loading;
              const rec = chunked.fetchChunkMeta
                ? await chunked.fetchChunkMeta(currentPage - 1, fetchScope.signal)
                : { bytes: await chunked.fetchChunk(currentPage - 1, fetchScope.signal), url: chunked.manifest.chunks[currentPage - 1]?.url || "", status: 200, cacheHit: false, ms: 0 };
              if (fetchScope.signal.aborted) return;
              pre.textContent = new TextDecoder("utf-8").decode(rec.bytes);
              pre.scrollTop = 0;
              const kb = (rec.bytes.byteLength / 1024).toFixed(2);
              telemetry.textContent = `GET ${rec.url} | HTTP ${rec.status} | ${kb} KiB | Cache API: ${rec.cacheHit ? "HIT" : "MISS"} | ${rec.ms} ms`;
            }
            listen(prevBtn, "click", () => { if (currentPage > 1) renderPage(currentPage - 1); });
            listen(nextBtn, "click", () => { if (currentPage < totalPages) renderPage(currentPage + 1); });
            stage.replaceChildren(pager, telemetry, pre);
            await renderPage(1);
            announce(title);
            return;
          }
          if (format === "pdf" || (chunked.manifest.mediaType || "").includes("pdf")) {
            activeBlobUrl = chunked.createObjectUrl();
            const frame = element("iframe", "ep-doc-frame");
            frame.title = title;
            frame.src = activeBlobUrl;
            stage.replaceChildren(frame);
            announce(title);
            return;
          }
          const text = await chunked.blob.text();
          if (fetchScope.signal.aborted) return;
          const pre = element("pre", "ep-doc-text");
          pre.tabIndex = 0;
          pre.textContent = text.slice(0, 800000);
          stage.replaceChildren(pre);
          announce(title);
          return;
        } catch {
          if (fetchScope?.signal.aborted) return;
          loaded = false;
          if (toggleBtn) toggleBtn.textContent = t.load;
          if (expandBtn) expandBtn.hidden = true;
          showPlaceholder(t.failed, true);
          return;
        }
      }

      if (format === "pdf") {
        const frame = element("iframe", "ep-doc-frame");
        frame.title = title;
        frame.src = src;
        frame.loading = "lazy";
        frame.referrerPolicy = "no-referrer";
        stage.append(frame);
        announce(title);
        return;
      }

      const loadingNote = element("p", "ep-doc-status", t.loading);
      stage.append(loadingNote);
      try {
        const response = await fetch(src, { signal: fetchScope.signal, credentials: "same-origin" });
        if (!response.ok) throw new Error("Document fetch failed");
        const text = await response.text();
        if (fetchScope.signal.aborted) return;
        const pre = element("pre", "ep-doc-text");
        pre.tabIndex = 0;
        pre.textContent = text.slice(0, 500000);
        stage.replaceChildren(pre);
        announce(title);
      } catch (err) {
        if (fetchScope?.signal.aborted) return;
        loaded = false;
        if (toggleBtn) toggleBtn.textContent = t.load;
        if (expandBtn) expandBtn.hidden = true;
        showPlaceholder(t.failed, true);
      }
    }

    root.epLoadDocument = () => loadPreview(true);

    if (toggleBtn) {
      listen(toggleBtn, "click", () => {
        if (loaded) unload();
        else loadPreview(true);
      });
    }
    if (expandBtn) {
      listen(expandBtn, "click", () => setExpanded(!expanded));
    }
    listen(document, "keydown", (event) => {
      if (event.key === "Escape" && expanded) {
        event.preventDefault();
        setExpanded(false);
        expandBtn?.focus({ preventScroll: true });
      }
    });
    listen(window, "ep:loading-mode", (event) => {
      if (event.detail === "normal" && !deferExplicit && !loaded && interactive && previewable) {
        loadPreview(false);
      } else if (event.detail === "low" && !loaded) {
        showPlaceholder(t.deferred, true);
      }
    });

    if (!previewable) {
      showPlaceholder(t.external, false);
    } else if (!interactive || deferExplicit || isLowMode()) {
      showPlaceholder(isLowMode() ? t.deferred : t.load, interactive);
    } else {
      const gate = window.EdgePressLoading;
      if (gate?.ready) {
        gate.ready.then((mode) => {
          if (scope.signal.aborted) return;
          if (mode === "low") showPlaceholder(t.deferred, true);
          else loadPreview(false);
        });
      } else {
        loadPreview(false);
      }
    }

    return () => {
      fetchScope?.dispose();
      revokeBlob();
      setExpanded(false);
      toggleBtn?.remove();
      expandBtn?.remove();
      delete root.epLoadDocument;
    };
  });
})();
