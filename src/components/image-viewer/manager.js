(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const defaults = engine.messages({
    en: { label: "Image viewer", open: "Inspect image", close: "Close", prev: "Previous", next: "Next", zoomIn: "Zoom 2×", zoomOut: "Reset zoom", download: "Source" },
    "zh-CN": { label: "图片查看器", open: "查看大图", close: "关闭", prev: "上一张", next: "下一张", zoomIn: "放大 2×", zoomOut: "还原比例", download: "原图" },
    "zh-TW": { label: "圖片檢視器", open: "檢視大圖", close: "關閉", prev: "上一張", next: "下一張", zoomIn: "放大 2×", zoomOut: "還原比例", download: "原圖" },
    ja: { label: "画像ビューアー", open: "画像を拡大", close: "閉じる", prev: "前へ", next: "次へ", zoomIn: "2倍拡大", zoomOut: "等倍に戻す", download: "元画像" }
  });

  engine.register("imageViewer", "body", (body, scope) => {
    const cfg = { autoEnhance: true, interactive: true, zoom: true, download: false, ...defaults, ...(scope.config("image-viewer") || {}) };
    if (!cfg.interactive) return;
    const { element, listen, announce } = scope;
    let activeDialog = null;

    function imageSource(img) {
      return img.currentSrc || img.getAttribute("src") || img.dataset.epMediaSrc || "";
    }

    function captionFor(img) {
      const figure = img.closest("figure");
      const figcaption = figure?.querySelector("figcaption")?.textContent?.trim();
      return figcaption || img.getAttribute("alt") || "";
    }

    function eligible(img) {
      if (!img || img.tagName !== "IMG") return false;
      if (img.hasAttribute("data-ep-no-zoom") || img.closest("[data-ep-image-interactive='false']")) return false;
      if (img.closest("a, button, .ep-brand, .ep-listen, .ep-object3d, .ep-sponsor-qr")) return false;
      const explicit = Boolean(img.closest("[data-ep-image-viewer='true']"));
      if (!explicit && !cfg.autoEnhance) return false;
      if (!explicit && !img.closest(".ep-prose, main")) return false;
      if (!imageSource(img)) return false;
      if (!explicit && img.complete && img.naturalWidth > 0 && img.naturalWidth < 140 && img.naturalHeight < 140) return false;
      return true;
    }

    function collectGroup(img) {
      const host = img.closest("[data-ep-gallery]");
      if (host) {
        const key = host.dataset.epGallery;
        const nodes = [...body.querySelectorAll(`[data-ep-gallery="${CSS.escape(key)}"] img`)].filter(eligible);
        if (nodes.length) return nodes;
      }
      const container = img.closest("article, .ep-prose, main") || body;
      const nodes = [...container.querySelectorAll("img")].filter(eligible);
      return nodes.length ? nodes : [img];
    }

    function markImages() {
      const targets = body.querySelectorAll(cfg.autoEnhance ? "[data-ep-image-viewer='true'] img, .ep-prose img" : "[data-ep-image-viewer='true'] img");
      for (const img of targets) {
        if (!eligible(img)) continue;
        if (!img.dataset.epZoomBound) {
          img.dataset.epZoomBound = "true";
          img.classList.add("ep-zoomable-image");
          if (!img.hasAttribute("tabindex")) img.tabIndex = 0;
          if (!img.hasAttribute("role")) img.setAttribute("role", "button");
          if (!img.hasAttribute("aria-haspopup")) img.setAttribute("aria-haspopup", "dialog");
        }
      }
    }

    function open(triggerImg) {
      if (activeDialog || !eligible(triggerImg)) return;
      if (document.querySelector("dialog:modal")) return;
      const items = collectGroup(triggerImg);
      let index = Math.max(0, items.indexOf(triggerImg));
      let zoomed = false;
      let panX = 0;
      let panY = 0;
      let dragging = null;

      const dialog = element("dialog", "ep-dialog ep-lightbox-dialog");
      dialog.setAttribute("aria-label", cfg.label);

      const bar = element("header", "ep-lightbox-bar");
      const counter = element("span", "ep-lightbox-counter");
      const controls = element("div", "ep-lightbox-controls");
      const zoomBtn = cfg.zoom && triggerImg.closest("[data-ep-image-zoom]")?.dataset.epImageZoom !== "false"
        ? element("button", "ep-lightbox-btn", cfg.zoomIn)
        : null;
      const downloadLink = cfg.download ? element("a", "ep-lightbox-btn", cfg.download) : null;
      if (downloadLink) downloadLink.setAttribute("download", "");
      const closeBtn = element("button", "ep-lightbox-btn ep-lightbox-close", cfg.close);
      if (zoomBtn) controls.append(zoomBtn);
      if (downloadLink) controls.append(downloadLink);
      controls.append(closeBtn);
      bar.append(counter, controls);

      const stage = element("div", "ep-lightbox-stage");
      const prevBtn = element("button", "ep-lightbox-nav ep-lightbox-prev", "‹");
      prevBtn.setAttribute("aria-label", cfg.prev);
      const nextBtn = element("button", "ep-lightbox-nav ep-lightbox-next", "›");
      nextBtn.setAttribute("aria-label", cfg.next);
      const frame = element("div", "ep-lightbox-frame");
      const picture = element("img", "ep-lightbox-img");
      picture.draggable = false;
      frame.append(picture);
      stage.append(prevBtn, frame, nextBtn);

      const caption = element("p", "ep-lightbox-caption");
      dialog.append(bar, stage, caption);

      function applyTransform() {
        picture.style.transform = zoomed ? `translate(${panX}px, ${panY}px) scale(2)` : "";
        picture.classList.toggle("is-zoomed", zoomed);
        if (zoomBtn) {
          zoomBtn.textContent = zoomed ? cfg.zoomOut : cfg.zoomIn;
          zoomBtn.setAttribute("aria-pressed", String(zoomed));
        }
      }

      function render() {
        const current = items[index];
        if (!current) return;
        window.EdgePressLoading?.loadElement?.(current);
        const src = imageSource(current);
        zoomed = false;
        panX = 0;
        panY = 0;
        applyTransform();
        picture.src = src;
        picture.alt = current.getAttribute("alt") || "";
        const text = captionFor(current);
        caption.textContent = text;
        caption.hidden = !text;
        counter.textContent = items.length > 1 ? `${index + 1} / ${items.length}` : "";
        counter.hidden = items.length <= 1;
        prevBtn.hidden = nextBtn.hidden = items.length <= 1;
        if (downloadLink) downloadLink.href = src;
        announce(text || `${index + 1} / ${items.length}`);
      }

      function step(delta) {
        if (items.length < 2) return;
        index = (index + delta + items.length) % items.length;
        render();
      }

      const view = scope.dialog(dialog, {
        opener: triggerImg,
        focus: closeBtn,
        close: () => { activeDialog = null; }
      });
      activeDialog = view;

      view.listen(closeBtn, "click", view.dispose);
      view.listen(prevBtn, "click", () => step(-1));
      view.listen(nextBtn, "click", () => step(1));
      if (zoomBtn) {
        view.listen(zoomBtn, "click", () => {
          zoomed = !zoomed;
          panX = 0;
          panY = 0;
          applyTransform();
        });
        view.listen(picture, "dblclick", () => {
          zoomed = !zoomed;
          panX = 0;
          panY = 0;
          applyTransform();
        });
        view.listen(picture, "pointerdown", (e) => {
          if (!zoomed || e.button !== 0) return;
          e.preventDefault();
          dragging = { id: e.pointerId, x: e.clientX - panX, y: e.clientY - panY };
          picture.setPointerCapture?.(e.pointerId);
        });
        view.listen(picture, "pointermove", (e) => {
          if (!dragging || dragging.id !== e.pointerId) return;
          panX = Math.max(-420, Math.min(420, e.clientX - dragging.x));
          panY = Math.max(-320, Math.min(320, e.clientY - dragging.y));
          applyTransform();
        });
        const stopDrag = () => { dragging = null; };
        view.listen(picture, "pointerup", stopDrag);
        view.listen(picture, "pointercancel", stopDrag);
      }
      view.listen(dialog, "keydown", (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
        else if ((e.key === "+" || e.key === "=") && zoomBtn) { e.preventDefault(); zoomed = true; applyTransform(); }
        else if ((e.key === "-" || e.key === "0") && zoomBtn) { e.preventDefault(); zoomed = false; panX = panY = 0; applyTransform(); }
      });

      render();
    }

    listen(body, "click", (e) => {
      const img = e.target.closest?.("img");
      if (!img || !eligible(img)) return;
      e.preventDefault();
      open(img);
    });
    listen(body, "keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const img = e.target.closest?.("img.ep-zoomable-image");
      if (!img || !eligible(img)) return;
      e.preventDefault();
      open(img);
    });

    markImages();
    return () => { activeDialog?.dispose(); };
  });
})();
