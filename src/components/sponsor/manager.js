(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const t = engine.messages({
    en: { loadQr: "Load QR image", close: "Hide" },
    "zh-CN": { loadQr: "加载二维码", close: "收起" },
    "zh-TW": { loadQr: "載入二維碼", close: "收合" },
    ja: { loadQr: "QRコードを表示", close: "閉じる" }
  });

  const isLowMode = () => document.documentElement.dataset.epDataSaver === "low";

  engine.register("sponsor", "[data-ep-sponsor]", (root, scope) => {
    const { element, listen, identify } = scope;
    const interactive = root.dataset.epSponsorInteractive !== "false";
    const toggle = root.querySelector("[data-ep-sponsor-toggle]");
    const body = root.querySelector("[data-ep-sponsor-body]");
    const tabs = [...root.querySelectorAll("[data-ep-sponsor-tab]")];
    const panels = [...root.querySelectorAll("[data-ep-sponsor-panel]")];
    if (!body) return;

    function hydrateQr(panel, manual = false) {
      const slot = panel?.querySelector("[data-ep-sponsor-qr-src]");
      if (!slot || slot.dataset.epMediaLoaded === "true") return;
      const src = slot.dataset.epSponsorQrSrc;
      const alt = slot.dataset.epSponsorQrAlt || "";
      if (!src) return;
      if (!manual && isLowMode()) {
        if (!slot.querySelector(".ep-sponsor-qr-load")) {
          const btn = element("button", "ep-sponsor-qr-load", t.loadQr);
          listen(btn, "click", () => hydrateQr(panel, true));
          slot.replaceChildren(btn);
        }
        return;
      }
      const img = element("img", "ep-sponsor-qr-img");
      img.src = src;
      img.alt = alt;
      img.loading = "lazy";
      img.decoding = "async";
      img.setAttribute("data-ep-no-zoom", "true");
      slot.dataset.epMediaLoaded = "true";
      slot.replaceChildren(img);
    }

    let currentIndex = 0;
    function selectTab(index) {
      if (!panels.length) return;
      currentIndex = (index + panels.length) % panels.length;
      tabs.forEach((tab, i) => {
        const active = i === currentIndex;
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
      });
      panels.forEach((panel, i) => {
        const active = i === currentIndex;
        panel.hidden = !active;
        if (active && !body.hidden) hydrateQr(panel, false);
      });
    }

    function setOpen(next, focusTrigger = false) {
      body.hidden = !next;
      if (toggle) toggle.setAttribute("aria-expanded", String(next));
      root.dataset.epSponsorOpen = String(next);
      if (next) hydrateQr(panels[currentIndex], false);
      else if (focusTrigger) toggle?.focus({ preventScroll: true });
    }

    if (toggle && interactive) {
      toggle.setAttribute("aria-controls", identify(body, "ep-sponsor-body"));
      listen(toggle, "click", () => setOpen(body.hidden));
      listen(root, "keydown", (e) => {
        if (e.key === "Escape" && !body.hidden) {
          e.preventDefault();
          setOpen(false, true);
        }
      });
      listen(document, "pointerdown", (e) => {
        if (!body.hidden && !root.contains(e.target)) setOpen(false, false);
      });
    } else {
      body.hidden = false;
      hydrateQr(panels[0], false);
    }

    tabs.forEach((tab, i) => {
      listen(tab, "click", () => selectTab(i));
      listen(tab, "keydown", (e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); selectTab(i + 1); tabs[currentIndex]?.focus(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); selectTab(i - 1); tabs[currentIndex]?.focus(); }
        else if (e.key === "Home") { e.preventDefault(); selectTab(0); tabs[0]?.focus(); }
        else if (e.key === "End") { e.preventDefault(); selectTab(tabs.length - 1); tabs[currentIndex]?.focus(); }
      });
    });

    listen(window, "ep:loading-mode", (e) => {
      if (e.detail === "normal" && !body.hidden) hydrateQr(panels[currentIndex], false);
    });

    selectTab(0);
    if (!body.hidden) hydrateQr(panels[0], false);
  });
})();
