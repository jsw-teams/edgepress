(() => {
  const engine = window.EdgePress;
  if (!engine) return;
  const defaults = engine.messages({
    en: {
      section: "Accessibility",
      readPage: "Read page aloud",
      stopReading: "Stop reading",
      readingStarted: "Reading page content aloud.",
      readingStopped: "Stopped reading.",
      reduceMotion: "Reduce motion",
      motionReduced: "Reduced motion enabled.",
      motionNormal: "Standard motion enabled."
    },
    "zh-CN": {
      section: "无障碍辅助",
      readPage: "朗读正文",
      stopReading: "停止朗读",
      readingStarted: "开始朗读页面正文。",
      readingStopped: "已停止朗读。",
      reduceMotion: "减少动态效果",
      motionReduced: "已开启减少动态效果。",
      motionNormal: "已恢复默认动态效果。"
    },
    "zh-TW": {
      section: "無障礙輔助",
      readPage: "朗讀正文",
      stopReading: "停止朗讀",
      readingStarted: "開始朗讀頁面正文。",
      readingStopped: "已停止朗讀。",
      reduceMotion: "減少動態效果",
      motionReduced: "已開啟減少動態效果。",
      motionNormal: "已恢復預設動態效果。"
    },
    ja: {
      section: "アクセシビリティ",
      readPage: "本文を読み上げ",
      stopReading: "読み上げを停止",
      readingStarted: "本文の読み上げを開始しました。",
      readingStopped: "読み上げを停止しました。",
      reduceMotion: "モーションを減らす",
      motionReduced: "モーション低減を有効にしました。",
      motionNormal: "標準のモーションに戻しました。"
    }
  });

  engine.register("accessibility", "body", (body, scope) => {
    const cfg = {
      screenReader: true,
      speech: true,
      fontScale: true,
      reduceMotionToggle: true,
      fontMin: 85,
      fontMax: 150,
      fontStep: 10,
      ...defaults,
      ...(scope.config("accessibility") || {})
    };
    const root = document.documentElement;
    const { element, listen, announce } = scope;

    const fontGroup = body.querySelector("[data-ep-font-controls]");
    if (fontGroup && cfg.fontScale === false) {
      fontGroup.hidden = true;
      fontGroup.previousElementSibling?.classList.contains("ep-appearance-divider") && (fontGroup.previousElementSibling.hidden = true);
    }

    let speaking = false;
    let speechBtn = null;
    let motionSwitch = null;

    function stopSpeaking(quiet = false) {
      if (!speaking) return;
      speaking = false;
      try { window.speechSynthesis?.cancel(); } catch {}
      if (speechBtn) {
        speechBtn.textContent = cfg.readPage;
        speechBtn.setAttribute("aria-pressed", "false");
      }
      if (!quiet) announce(cfg.readingStopped);
    }

    function speak(customText) {
      if (!window.speechSynthesis) return false;
      stopSpeaking(true);
      const source = typeof customText === "string" && customText.trim()
        ? customText.trim()
        : (document.querySelector("article, main")?.innerText || "").replace(/\s+/g, " ").trim();
      if (!source) return false;
      const utterance = new SpeechSynthesisUtterance(source.slice(0, 12000));
      utterance.lang = root.lang || "en";
      utterance.onend = () => stopSpeaking(true);
      utterance.onerror = () => stopSpeaking(true);
      speaking = true;
      if (speechBtn) {
        speechBtn.textContent = cfg.stopReading;
        speechBtn.setAttribute("aria-pressed", "true");
      }
      announce(cfg.readingStarted);
      window.speechSynthesis.speak(utterance);
      return true;
    }

    function setReducedMotion(on, persist = true) {
      const active = Boolean(on);
      root.dataset.epReducedMotion = active ? "true" : "false";
      if (motionSwitch) motionSwitch.setAttribute("aria-checked", String(active));
      scope.setState("reducedMotion", active);
      if (persist) {
        try {
          if (active) sessionStorage.setItem("ep-reduced-motion", "1");
          else sessionStorage.removeItem("ep-reduced-motion");
        } catch {}
        announce(active ? cfg.motionReduced : cfg.motionNormal);
      }
    }

    try {
      if (sessionStorage.getItem("ep-reduced-motion") === "1") setReducedMotion(true, false);
    } catch {}

    const panel = body.querySelector(".ep-appearance-panel");
    const tools = [];
    if (panel && (cfg.speech || cfg.reduceMotionToggle)) {
      const section = element("div", "ep-a11y-panel");
      section.setAttribute("role", "group");
      section.setAttribute("aria-label", cfg.section);
      if (cfg.reduceMotionToggle) {
        const row = element("div", "ep-a11y-row");
        const label = element("span", "ep-a11y-label", cfg.reduceMotion);
        motionSwitch = element("button", "ep-switch");
        motionSwitch.setAttribute("role", "switch");
        motionSwitch.setAttribute("aria-label", cfg.reduceMotion);
        motionSwitch.setAttribute("aria-checked", String(root.dataset.epReducedMotion === "true"));
        listen(motionSwitch, "click", () => setReducedMotion(root.dataset.epReducedMotion !== "true"));
        row.append(label, motionSwitch);
        section.append(row);
      }
      if (cfg.speech && typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined") {
        speechBtn = element("button", "ep-a11y-speech", cfg.readPage);
        speechBtn.setAttribute("aria-pressed", "false");
        listen(speechBtn, "click", () => {
          if (speaking) stopSpeaking();
          else speak();
        });
        section.append(speechBtn);
      }
      if (section.childElementCount) {
        const privacyBtn = panel.querySelector(".ep-appearance-privacy");
        if (privacyBtn) privacyBtn.before(section);
        else panel.append(section);
        tools.push(section);
      }
    }

    listen(document, "keydown", (e) => {
      if (e.key === "Escape" && speaking) {
        e.preventDefault();
        stopSpeaking();
      }
    });
    listen(document, "visibilitychange", () => {
      if (document.hidden && speaking) stopSpeaking(true);
    });
    listen(window, "pagehide", () => stopSpeaking(true));

    window.EdgePressAccessibility = Object.freeze({
      announce: (msg) => cfg.screenReader && announce(msg),
      speak,
      stopSpeaking,
      setReducedMotion,
      getReducedMotion: () => root.dataset.epReducedMotion === "true" || engine.reducedMotion(),
      setFontScale: (value) => {
        const clamped = Math.max(cfg.fontMin, Math.min(cfg.fontMax, Math.round(Number(value) || 100)));
        root.style.fontSize = clamped === 100 ? "" : clamped + "%";
        root.dataset.fontScale = String(clamped);
        scope.setState("fontScale", clamped);
      },
      resetFontScale: () => {
        root.style.fontSize = "";
        root.dataset.fontScale = "100";
        scope.setState("fontScale", 100);
      }
    });

    return () => {
      stopSpeaking(true);
      for (const node of tools) node.remove();
      delete window.EdgePressAccessibility;
    };
  });
})();
