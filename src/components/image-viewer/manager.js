(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const defaults = engine.messages({
    en: {
      label: "Image viewer",
      hint: "Wheel zoom   Drag pan   Double-click toggle   R rotate   Esc close",
      hintGallery: "Wheel zoom   Drag pan   Arrow keys switch   R rotate   Esc close",
      zoomAnnounce: "Zoom",
      rotateAnnounce: "Rotated"
    },
    "zh-CN": {
      label: "图片查看器",
      hint: "滚轮缩放   拖拽平移   双击切换   R 旋转   Esc 关闭",
      hintGallery: "滚轮缩放   拖拽平移   方向键切换   R 旋转   Esc 关闭",
      zoomAnnounce: "缩放",
      rotateAnnounce: "旋转"
    },
    "zh-TW": {
      label: "圖片檢視器",
      hint: "滾輪縮放   拖曳平移   雙擊切換   R 旋轉   Esc 關閉",
      hintGallery: "滾輪縮放   拖曳平移   方向鍵切換   R 旋轉   Esc 關閉",
      zoomAnnounce: "縮放",
      rotateAnnounce: "旋轉"
    },
    ja: {
      label: "画像ビューアー",
      hint: "ホイール拡大   ドラッグ移動   ダブルクリック切替   R 回転   Esc 閉じる",
      hintGallery: "ホイール拡大   ドラッグ移動   矢印キー切替   R 回転   Esc 閉じる",
      zoomAnnounce: "拡大率",
      rotateAnnounce: "回転"
    }
  });

  engine.register("imageViewer", "body", (body, scope) => {
    const cfg = { autoEnhance: true, interactive: true, zoom: true, ...defaults, ...(scope.config("image-viewer") || {}) };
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
      const allowZoom = cfg.zoom && triggerImg.closest("[data-ep-image-zoom]")?.dataset.epImageZoom !== "false";
      let index = Math.max(0, items.indexOf(triggerImg));
      let scale = 1;
      let panX = 0;
      let panY = 0;
      let rotation = 0;
      const pointers = new Map();
      let dragStart = null;
      let swipeX = 0;
      let pinchStart = null;
      let hudTimer = null;

      const dialog = element("dialog", "ep-dialog ep-lightbox-dialog");
      dialog.setAttribute("aria-label", cfg.label);

      const stage = element("div", "ep-lightbox-stage");
      stage.tabIndex = -1;
      const picture = element("img", "ep-lightbox-img");
      picture.draggable = false;
      stage.append(picture);

      // Minimal floating HUD — zero toolbar buttons; pure keyboard & mouse/touch control
      const hud = element("footer", "ep-lightbox-hud");
      const metaRow = element("div", "ep-lightbox-meta");
      const caption = element("span", "ep-lightbox-caption");
      const status = element("span", "ep-lightbox-status");
      metaRow.append(caption, status);
      const hint = element("p", "ep-lightbox-hint", items.length > 1 ? cfg.hintGallery : cfg.hint);
      hud.append(metaRow, hint);

      dialog.append(stage, hud);

      function clampPan(nx, ny, s = scale) {
        if (s <= 1.01) return [0, 0];
        const rect = stage.getBoundingClientRect();
        const maxX = Math.max(120, ((rect.width || window.innerWidth) * (s - 1)) * 0.62);
        const maxY = Math.max(100, ((rect.height || window.innerHeight) * (s - 1)) * 0.62);
        return [Math.max(-maxX, Math.min(maxX, nx)), Math.max(-maxY, Math.min(maxY, ny))];
      }

      function bumpHud() {
        hud.classList.remove("is-quiet");
        clearTimeout(hudTimer);
        hudTimer = setTimeout(() => {
          if (scale > 1.05) hud.classList.add("is-quiet");
        }, 1800);
      }

      function updateStatus() {
        const parts = [];
        if (items.length > 1) parts.push(`${index + 1} / ${items.length}`);
        if (allowZoom) parts.push(`${Math.round(scale * 100)}%`);
        if (rotation % 360 !== 0) parts.push(`${((rotation % 360) + 360) % 360}°`);
        status.textContent = parts.join("   ");
      }

      function applyTransform(instant = false) {
        picture.classList.toggle("is-dragging", instant);
        picture.classList.toggle("is-zoomed", scale > 1.02);
        stage.dataset.epZoomed = scale > 1.02 ? "true" : "false";
        const tx = panX + swipeX;
        picture.style.transform = `translate3d(${tx.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rotation}deg)`;
        updateStatus();
      }

      function zoomTo(targetScale, clientX, clientY, instant = false) {
        if (!allowZoom) return;
        const nextScale = Math.max(1, Math.min(5, targetScale));
        if (nextScale <= 1.01) {
          scale = 1;
          panX = 0;
          panY = 0;
        } else {
          const rect = stage.getBoundingClientRect();
          const cx = (clientX ?? (rect.left + rect.width / 2)) - (rect.left + rect.width / 2);
          const cy = (clientY ?? (rect.top + rect.height / 2)) - (rect.top + rect.height / 2);
          const ratio = nextScale / scale;
          const [nx, ny] = clampPan(cx - (cx - panX) * ratio, cy - (cy - panY) * ratio, nextScale);
          scale = nextScale;
          panX = nx;
          panY = ny;
        }
        applyTransform(instant);
        bumpHud();
      }

      function resetView() {
        scale = 1;
        panX = 0;
        panY = 0;
        rotation = 0;
        swipeX = 0;
        applyTransform(false);
        bumpHud();
      }

      function render(direction = 0) {
        const current = items[index];
        if (!current) return;
        window.EdgePressLoading?.loadElement?.(current);
        const src = imageSource(current);
        scale = 1;
        panX = 0;
        panY = 0;
        rotation = 0;
        swipeX = 0;
        if (direction) {
          picture.classList.add("is-switching");
          picture.style.transform = `translate3d(${direction * 28}px, 0, 0) scale(0.985)`;
          picture.style.opacity = "0";
          requestAnimationFrame(() => {
            picture.src = src;
            picture.alt = current.getAttribute("alt") || "";
            requestAnimationFrame(() => {
              picture.classList.remove("is-switching");
              picture.style.opacity = "";
              applyTransform(false);
            });
          });
        } else {
          picture.src = src;
          picture.alt = current.getAttribute("alt") || "";
          applyTransform(false);
        }
        const text = captionFor(current);
        caption.textContent = text;
        caption.hidden = !text;
        bumpHud();
        announce(text || `${index + 1} / ${items.length}`);
      }

      function step(delta) {
        if (items.length < 2) return;
        index = (index + delta + items.length) % items.length;
        render(delta > 0 ? 1 : -1);
      }

      const view = scope.dialog(dialog, {
        opener: triggerImg,
        focus: stage,
        close: () => {
          clearTimeout(hudTimer);
          activeDialog = null;
        }
      });
      activeDialog = view;

      // Backdrop click outside image closes smoothly
      view.listen(stage, "click", (e) => {
        if (e.target === stage && !dragStart?.moved) view.dispose();
      });

      // Mouse wheel zooms around cursor coordinates
      view.listen(stage, "wheel", (e) => {
        if (!allowZoom) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        zoomTo(scale * factor, e.clientX, e.clientY, true);
      }, { passive: false });

      // Double-click toggles crisp 2.4x zoom anchored at pointer (or resets to 1x)
      view.listen(picture, "dblclick", (e) => {
        if (!allowZoom) return;
        e.preventDefault();
        if (scale > 1.05) resetView();
        else zoomTo(2.4, e.clientX, e.clientY, false);
      });

      // Pointer drag (pan when zoomed; horizontal swipe to switch images at 1x) + 2-finger pinch zoom
      view.listen(stage, "pointerdown", (e) => {
        if (e.button && e.button !== 0) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2 && allowZoom) {
          const [a, b] = [...pointers.values()];
          pinchStart = {
            dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
            scale,
            cx: (a.x + b.x) / 2,
            cy: (a.y + b.y) / 2
          };
          dragStart = null;
          return;
        }
        if (e.target === picture) {
          e.preventDefault();
          dragStart = { id: e.pointerId, x: e.clientX, y: e.clientY, panX, panY, moved: false };
          stage.setPointerCapture?.(e.pointerId);
        }
      });

      view.listen(stage, "pointermove", (e) => {
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2 && pinchStart && allowZoom) {
          const [a, b] = [...pointers.values()];
          const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          zoomTo(pinchStart.scale * (dist / pinchStart.dist), (a.x + b.x) / 2, (a.y + b.y) / 2, true);
          return;
        }
        if (!dragStart || dragStart.id !== e.pointerId) return;
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        if (Math.hypot(dx, dy) > 4) dragStart.moved = true;
        if (scale > 1.02) {
          const [nx, ny] = clampPan(dragStart.panX + dx, dragStart.panY + dy);
          panX = nx;
          panY = ny;
          applyTransform(true);
        } else if (items.length > 1) {
          swipeX = dx * 0.45;
          applyTransform(true);
        }
      });

      const endPointer = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchStart = null;
        if (!dragStart || dragStart.id !== e.pointerId) return;
        const dx = e.clientX - dragStart.x;
        const wasSwipe = scale <= 1.02 && items.length > 1 && Math.abs(dx) > 56;
        dragStart = null;
        swipeX = 0;
        if (wasSwipe) step(dx < 0 ? 1 : -1);
        else applyTransform(false);
      };
      view.listen(stage, "pointerup", endPointer);
      view.listen(stage, "pointercancel", endPointer);

      // Full keyboard control: Esc, Arrows (switch or pan when zoomed), +/-/0 zoom, R/Shift+R rotate
      view.listen(dialog, "keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); view.dispose(); return; }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          if (scale > 1.02 && (items.length === 1 || e.shiftKey)) { [panX, panY] = clampPan(panX + 72, panY); applyTransform(false); }
          else step(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          if (scale > 1.02 && (items.length === 1 || e.shiftKey)) { [panX, panY] = clampPan(panX - 72, panY); applyTransform(false); }
          else step(1);
        } else if (e.key === "ArrowUp" && scale > 1.02) {
          e.preventDefault();
          [panX, panY] = clampPan(panX, panY + 72);
          applyTransform(false);
        } else if (e.key === "ArrowDown" && scale > 1.02) {
          e.preventDefault();
          [panX, panY] = clampPan(panX, panY - 72);
          applyTransform(false);
        } else if ((e.key === "+" || e.key === "=") && allowZoom) {
          e.preventDefault();
          zoomTo(scale * 1.35);
          announce(`${cfg.zoomAnnounce} ${Math.round(scale * 100)}%`);
        } else if ((e.key === "-" || e.key === "_") && allowZoom) {
          e.preventDefault();
          zoomTo(scale / 1.35);
          announce(`${cfg.zoomAnnounce} ${Math.round(scale * 100)}%`);
        } else if (e.key === "0") {
          e.preventDefault();
          resetView();
          announce(`${cfg.zoomAnnounce} 100%`);
        } else if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          rotation += e.shiftKey ? -90 : 90;
          applyTransform(false);
          bumpHud();
          announce(`${cfg.rotateAnnounce} ${((rotation % 360) + 360) % 360}°`);
        }
      });

      render(0);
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
