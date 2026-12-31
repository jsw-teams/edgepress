(() => {
  const meta = document.querySelector('meta[name="ep-consent-config"]');
  if (!meta) return;

  function decode(value) {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value), (char) => char.charCodeAt(0))));
  }
  let config;
  try { config = decode(meta.content); } catch { return; }

  const ui = config;
  const optionalCategories = ["preferences", "analytics", "targetedAds", "saleShare"];
  const forcedOffByGpc = new Set(["targetedAds", "saleShare"]);
  const storageKey = `edgepress-consent:${String(config.siteId || location.hostname)}`;
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const makeAction = (className, text, label = text) => {
    const btn = make("button", className, text);
    btn.type = "button";
    btn.setAttribute("aria-label", label);
    return btn;
  };
  function makeSwitch(category, labelText) {
    let checked = false;
    const btn = make("button", "ep-consent-switch");
    btn.type = "button";
    btn.id = "ep-consent-" + category;
    btn.dataset.category = category;
    btn.setAttribute("role", "switch");
    btn.setAttribute("aria-checked", "false");
    btn.setAttribute("aria-label", labelText);
    const rail = make("span", "ep-consent-switch__rail");
    const knob = make("span", "ep-consent-switch__knob");
    rail.append(knob);
    btn.append(rail);
    Object.defineProperty(btn, "checked", {
      get: () => checked,
      set: (value) => {
        checked = Boolean(value);
        btn.setAttribute("aria-checked", String(checked));
      }
    });
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      btn.checked = !btn.checked;
    });
    return btn;
  }

  function categoryFor(value) {
    const category = String(value || "preferences");
    if (category === "marketing") return "targetedAds";
    if (category === "essential") return category;
    return optionalCategories.includes(category) ? category : "preferences";
  }
  const services = (Array.isArray(config.services) ? config.services : []).filter((service) => {
    if (!service || !/^[a-zA-Z0-9_-]{1,64}$/.test(String(service.id || ""))) return false;
    try {
      const url = new URL(String(service.src || ""));
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }).map((service) => ({ ...service, category: categoryFor(service.category) }));
  const disclosuresById = new Map();
  for (const item of Array.isArray(config.disclosures) ? config.disclosures : []) {
    if (!item || !/^[a-zA-Z0-9_-]{1,64}$/.test(String(item.id || ""))) continue;
    disclosuresById.set(String(item.id), {
      id: String(item.id), category: categoryFor(item.category),
      title: String(item.title || item.id), provider: String(item.provider || ""),
      purpose: String(item.purpose || ""), storage: String(item.storage || "")
    });
  }
  for (const service of services) {
    const existing = disclosuresById.get(service.id) || {};
    disclosuresById.set(service.id, {
      ...existing, id: service.id, category: service.category,
      title: String(service.title || existing.title || service.id),
      provider: String(service.provider || existing.provider || ""),
      purpose: String(service.purpose || service.description || existing.purpose || ""),
      storage: String(service.storage || existing.storage || "")
    });
  }
  if (!disclosuresById.has("edgepress-consent-storage")) {
    disclosuresById.set("edgepress-consent-storage", {
      id: "edgepress-consent-storage", category: "essential", title: ui.preferenceStorageTitle,
      provider: ui.firstParty, purpose: ui.preferenceStoragePurpose
    });
  }
  const disclosures = [...disclosuresById.values()];
  const zh = document.documentElement.lang.startsWith("zh");
  const traditional = /tw|hant/i.test(document.documentElement.lang);
  const shortLabel = (en, cn, tw) => zh ? (traditional ? tw : cn) : en;

  const root = make("div", "ep-consent-root");
  const banner = make("aside", "ep-consent-banner");
  root.toggleAttribute("data-notice-only", Boolean(config.noticeOnly));
  banner.setAttribute("aria-labelledby", "ep-consent-banner-title");
  const bannerCopy = make("div", "ep-consent-banner-copy");
  const bannerTitle = make("h2", "", shortLabel("Privacy & local storage", "隐私与本地存储", "隱私與本機儲存"));
  bannerTitle.id = "ep-consent-banner-title";
  bannerCopy.append(bannerTitle);
  const gpcCategories = new Set(["targetedAds", "saleShare"]);
  const hasGpc = navigator.globalPrivacyControl === true && disclosures.some((service) => gpcCategories.has(service.category));
  const bannerActions = make("div", "ep-consent-actions");
  const bannerReject = makeAction("ep-consent-btn", shortLabel("Essential only", "仅必要", "僅必要"), ui.rejectAll);
  bannerReject.dataset.consentAction = "reject";
  const bannerManage = makeAction("ep-consent-btn", shortLabel("Preferences", "设置", "設定"), ui.customize);
  bannerManage.dataset.consentAction = "customize";
  const bannerAccept = makeAction("ep-consent-btn ep-consent-btn--primary", shortLabel("Accept", "接受", "接受"), ui.acceptAll);
  bannerAccept.dataset.consentAction = "accept";
  bannerActions.append(bannerReject, bannerManage, bannerAccept);
  banner.append(bannerCopy, bannerActions);

  const layer = make("div", "ep-consent-layer");
  layer.hidden = true;
  const backdrop = make("div", "ep-consent-backdrop");
  backdrop.setAttribute("aria-hidden", "true");
  const dialog = make("section", "ep-consent-dialog");
  dialog.id = "ep-consent-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "ep-consent-title");
  const heading = make("header", "ep-consent-heading");
  const title = make("h2", "", shortLabel("Privacy preferences", "隐私设置", "隱私設定"));
  title.id = "ep-consent-title";
  title.tabIndex = -1;
  const close = makeAction("ep-consent-close", shortLabel("Close", "关闭", "關閉"), ui.close);
  close.dataset.consentClose = "";
  heading.append(title, close);

  const categories = make("div", "ep-consent-categories");
  const required = make("div", "ep-consent-category ep-consent-required");
  const requiredCopy = make("div", "ep-consent-category-copy");
  requiredCopy.append(make("strong", "", ui.essential));
  const requiredServices = disclosures.filter((service) => service.category === "essential");
  const reqBadge = make("span", "ep-consent-required-badge", ui.alwaysOn);
  required.append(requiredCopy, reqBadge);
  categories.append(required);

  const switches = new Map();
  const servicesByCategory = new Map(optionalCategories.map((category) => [category, disclosures.filter((service) => service.category === category)]));
  const configuredCategories = new Set(optionalCategories.filter((category) => servicesByCategory.get(category)?.length));
  for (const category of optionalCategories) {
    const configured = servicesByCategory.get(category) || [];
    if (!configured.length) continue;
    const row = make("div", "ep-consent-category");
    const copy = make("div", "ep-consent-category-copy");
    const catLabel = make("span", "ep-consent-category-label", ui[category]);
    copy.append(catLabel);
    const toggle = makeSwitch(category, ui[category]);
    if (navigator.globalPrivacyControl === true && forcedOffByGpc.has(category)) {
      toggle.checked = false;
      toggle.disabled = true;
    }
    row.append(copy, toggle);
    categories.append(row);
    switches.set(category, toggle);
  }

  const saveStatus = make("p", "ep-consent-save-status");
  saveStatus.setAttribute("role", "status");
  saveStatus.hidden = true;
  const panelActions = make("footer", "ep-consent-actions ep-consent-panel-actions");
  const reject = makeAction("ep-consent-btn", shortLabel("Essential only", "仅必要", "僅必要"), ui.rejectAll);
  reject.dataset.consentAction = "reject";
  const accept = makeAction("ep-consent-btn", shortLabel("Accept all", "全部接受", "全部接受"), ui.acceptAll);
  accept.dataset.consentAction = "accept";
  const save = makeAction("ep-consent-btn ep-consent-btn--primary", shortLabel("Save", "保存", "儲存"), ui.save);
  save.dataset.consentAction = "save";
  if (config.noticeOnly) {
    bannerActions.replaceChildren(bannerManage, bannerAccept);
    panelActions.append(save);
  } else {
    panelActions.append(reject, accept, save);
  }

  const panelBody = make("div", "ep-consent-content");
  panelBody.append(categories);
  const values = new Map();
  if (config.noticeOnly) {
    categories.replaceChildren();
    for (const service of requiredServices) {
      const row = make("div", "ep-setting-row");
      const nameWrap = make("span", "ep-setting-name");
      nameWrap.append(make("strong", "", service.title));
      const value = make("span", "ep-setting-value");
      values.set(service.id, value);
      row.append(nameWrap, value);
      categories.append(row);
    }
    const reset = makeAction("ep-consent-btn ep-settings-reset", shortLabel("Reset local data", "清除本地偏好", "清除本機偏好"));
    reset.addEventListener("click", () => {
      try {
        for (const key of ["ep-theme-mode", "ep-font-scale", "ep-language-choice", "edgepress-data-saver:" + config.siteId, storageKey]) localStorage.removeItem(key);
        sessionStorage.removeItem("edgepress-data-saver:" + config.siteId);
        location.reload();
      } catch {
        saveStatus.hidden = false;
        saveStatus.textContent = ui.error;
      }
    });
    panelActions.prepend(reset);
  }
  function showSettings() {
    if (!config.noticeOnly) return;
    const mode = document.documentElement.dataset.themeMode;
    const theme = mode === "dark" ? shortLabel("Dark", "深色", "深色") : mode === "light" ? shortLabel("Light", "浅色", "淺色") : shortLabel("Auto", "自动", "自動");
    const language = config.displayLanguage;
    const site = values.get("site-settings");
    if (site) {
      const scale = document.documentElement.dataset.fontScale;
      site.textContent = [language, theme, scale && scale + "%"].filter(Boolean).join(" / ");
    }
    const saver = values.get("data-saver");
    if (saver) saver.textContent = ({ low: shortLabel("Low", "省流", "省流"), normal: shortLabel("Full", "完整", "完整") })[document.documentElement.dataset.epDataSaver] || shortLabel("Auto", "自动", "自動");
    const notice = values.get("edgepress-consent-storage");
    if (notice) notice.textContent = decisionMade ? new Date(record.expiresAt).toLocaleDateString(document.documentElement.lang || undefined) : shortLabel("Local", "本地", "本地");
  }
  const panelFooter = make("div", "ep-consent-footer");
  panelFooter.append(saveStatus, panelActions);
  dialog.append(heading, panelBody, panelFooter);
  layer.append(backdrop, dialog);
  root.append(banner, layer);
  document.body.append(root);

  const footerNav = document.querySelector(".ep-footer nav");
  const footer = footerNav || document.querySelector(".ep-footer-inner") || document.querySelector(".ep-footer");
  const existingPrivacyButtons = [...document.querySelectorAll(".ep-footer [data-privacy-settings], .ep-footer [data-consent-open]")];
  const privacyButton = existingPrivacyButtons.shift() || make("button", "ep-consent-manage");
  for (const duplicate of existingPrivacyButtons) duplicate.remove();
  privacyButton.classList.add("ep-consent-manage");
  const manageLabel = shortLabel("Privacy settings", "隐私设置", "隱私設定");
  privacyButton.textContent = manageLabel;
  privacyButton.setAttribute("aria-label", manageLabel);
  privacyButton.dataset.consentOpen = "";
  privacyButton.setAttribute("aria-haspopup", "dialog");
  privacyButton.setAttribute("aria-controls", dialog.id);
  bannerManage.setAttribute("aria-haspopup", "dialog");
  bannerManage.setAttribute("aria-controls", dialog.id);
  if (privacyButton.localName === "button") privacyButton.type = "button";
  if (!privacyButton.isConnected) {
    if (footer) footer.append(privacyButton);
    else {
      privacyButton.classList.add("ep-consent-launcher");
      document.body.append(privacyButton);
    }
  }

  const optOutKey = storageKey + ":sale-share-opt-out";
  let optedOut = false;
  try { optedOut = localStorage.getItem(optOutKey) === "1"; } catch {}
  let gpcActive = navigator.globalPrivacyControl === true || optedOut;
  if (config.showOptOut && navigator.globalPrivacyControl === true) {
    try { localStorage.setItem(optOutKey, "1"); } catch {}
  }
  const optOut = makeAction("ep-consent-manage ep-consent-opt-out", ui.optOutLabel || shortLabel("Do not share", "拒绝共享", "拒絕共享"));
  function reflectOptOut() {
    if (!gpcActive) return;
    optOut.textContent = ui.optOutSaved || shortLabel("Opted out", "已关闭共享", "已關閉共享");
    optOut.disabled = true;
    for (const category of forcedOffByGpc) {
      const toggle = switches.get(category);
      if (toggle) { toggle.checked = false; toggle.disabled = true; }
    }
  }
  if (config.showOptOut) {
    privacyButton.after(optOut);
    reflectOptOut();
    optOut.addEventListener("click", () => {
      gpcActive = true;
      try { localStorage.setItem(optOutKey, "1"); } catch {}
      for (const category of forcedOffByGpc) choice[category] = false;
      reflectOptOut();
      persist(decisionMade || config.noticeOnly ? "saved" : "unanswered");
    });
  }

  const emptyCategories = () => Object.fromEntries(optionalCategories.map((category) => [category, false]));
  const allConfiguredCategories = () => ({ ...emptyCategories(), ...Object.fromEntries([...configuredCategories].map((category) => [category, true])) });
  let record = null;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (stored && Number(stored.expiresAt) <= Date.now()) localStorage.removeItem(storageKey);
    if (stored && stored.schemaVersion === 1 && Number(stored.policyVersion) === Number(config.version || 1) && String(stored.policyHash || "") === String(config.policyHash || "") && Number(stored.expiresAt) > Date.now()) record = stored;
  } catch {}
  let decisionMade = record?.decision === "saved";
  let choice = emptyCategories();
  if (decisionMade) {
    for (const category of configuredCategories) {
      const stored = record?.categories?.[category] ?? (category === "targetedAds" ? record?.categories?.marketing : undefined);
      choice[category] = stored === true && !(gpcActive && forcedOffByGpc.has(category));
    }
  }
  function syncInputs() {
    for (const [category, toggle] of switches) toggle.checked = !toggle.disabled && choice[category];
  }
  syncInputs();

  const loaded = new Map();
  let opener = null;
  let previousOverflow = "";
  let inertState = [];
  function effectiveCategories() {
    const effective = { ...choice, essential: true };
    if (gpcActive) for (const category of forcedOffByGpc) effective[category] = false;
    return effective;
  }
  function categoryIsAllowed(category) {
    return category === "essential" || (Boolean(choice[category]) && !(gpcActive && forcedOffByGpc.has(category)));
  }
  function updateServices() {
    let revoked = false;
    for (const service of services) {
      const allowed = categoryIsAllowed(service.category);
      const current = loaded.get(service.id);
      if (allowed && !current) {
        const script = document.createElement("script");
        script.src = service.src;
        script.async = true;
        if (service.type === "module") script.type = "module";
        if (service.integrity) { script.integrity = String(service.integrity); script.crossOrigin = "anonymous"; }
        script.dataset.epConsentService = service.id;
        document.head.append(script);
        loaded.set(service.id, script);
      } else if (!allowed && current) {
        current.remove();
        loaded.delete(service.id);
        revoked = true;
      }
    }
    return revoked;
  }
  window.addEventListener("storage", (event) => {
    if (event.key === optOutKey && event.newValue === "1") {
      gpcActive = true;
      reflectOptOut();
      for (const category of forcedOffByGpc) choice[category] = false;
      if (updateServices()) location.reload();
    }
    if (event.key === storageKey && event.newValue !== JSON.stringify(record)) {
      const saved = JSON.parse(event.newValue || "null");
      if (saved?.decision === "saved" && saved.policyHash === config.policyHash &&
          [...configuredCategories].some((category) => choice[category] && !saved.categories?.[category])) location.reload();
    }
  });
  function makeRecord(decision = decisionMade ? "saved" : "unanswered") {
    const now = Date.now();
    return {
      schemaVersion: 1,
      policyVersion: Number(config.version || 1),
      policyHash: String(config.policyHash || ""),
      decision,
      categories: { ...choice, essential: true },
      decisionAt: decision === "saved" ? now : Number(record?.decisionAt) || null,
      createdAt: Number(record?.createdAt) || now,
      updatedAt: now,
      expiresAt: now + Math.max(1, Number(config.expiryDays) || 180) * 86400000,
      gpc: { saleShareOptOut: gpcActive, targetedAdsOptOut: gpcActive, lastSeenAt: navigator.globalPrivacyControl === true ? now : null }
    };
  }
  function persist(decision = "saved") {
    decisionMade = decision === "saved";
    record = makeRecord(decision);
    let persisted = true;
    try { localStorage.setItem(storageKey, JSON.stringify(record)); } catch { persisted = false; }
    const revoked = updateServices();
    const effective = effectiveCategories();
    const eventDetail = { ...record, categories: effective, effectiveCategories: effective, preferences: { ...record.categories } };
    window.dispatchEvent(new CustomEvent("edgepress:consentchange", { detail: eventDetail }));
    window.dispatchEvent(new CustomEvent("edgepress:consentsaved", { detail: eventDetail }));
    if (!persisted) {
      saveStatus.textContent = ui.error;
      saveStatus.hidden = false;
      if (!layer.hidden) return false;
      banner.hidden = false;
      return false;
    } else {
      saveStatus.hidden = true;
    }
    banner.hidden = decisionMade || config.showBanner === false;
    closePanel();
    if (revoked) location.reload();
    return persisted;
  }
  function applyGpcToStoredRecord() {
    if (!gpcActive) return;
    const previous = record || makeRecord("unanswered");
    const now = Date.now();
    record = {
      ...previous,
      policyHash: String(config.policyHash || ""),
      categories: { ...choice, essential: true },
      updatedAt: now,
      gpc: { saleShareOptOut: true, targetedAdsOptOut: true, lastSeenAt: now }
    };
    try { localStorage.setItem(storageKey, JSON.stringify(record)); } catch {}
  }
  function focusables() {
    return [...dialog.querySelectorAll("button:not([disabled])")].filter((node) => !node.closest("[hidden]"));
  }
  function openPanel(event) {
    if (!layer.hidden) return;
    opener = event?.currentTarget || document.activeElement;
    syncInputs();
    showSettings();
    saveStatus.hidden = true;
    layer.hidden = false;
    banner.hidden = true;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inertState = [...document.body.children].filter((node) => node !== root).map((node) => [node, node.inert]);
    for (const [node] of inertState) node.inert = true;
    panelBody.scrollTop = 0;
    title.focus();
  }
  function closePanel() {
    if (layer.hidden) return;
    layer.hidden = true;
    document.body.style.overflow = previousOverflow;
    for (const [node, wasInert] of inertState) node.inert = wasInert;
    inertState = [];
    banner.hidden = decisionMade || config.showBanner === false;
    const target = opener && opener.isConnected && opener !== document.body && !opener.closest?.("[hidden]") ? opener : privacyButton;
    target?.focus?.({ preventScroll: true });
  }
  function acceptAll() {
    choice = allConfiguredCategories();
    if (gpcActive) for (const category of forcedOffByGpc) choice[category] = false;
    syncInputs();
    persist("saved");
  }
  function rejectAll() {
    choice = emptyCategories();
    syncInputs();
    persist("saved");
  }
  function saveChoice() {
    for (const [category, toggle] of switches) if (!toggle.disabled) choice[category] = toggle.checked;
    persist("saved");
  }
  banner.addEventListener("click", (event) => {
    const action = event.target.closest("[data-consent-action]")?.dataset.consentAction;
    if (action === "accept") acceptAll();
    else if (action === "reject") rejectAll();
    else if (action === "customize") openPanel({ currentTarget: bannerManage });
  });
  dialog.addEventListener("click", (event) => {
    const action = event.target.closest("[data-consent-action]")?.dataset.consentAction;
    if (action === "accept") acceptAll();
    else if (action === "reject") rejectAll();
    else if (action === "save") saveChoice();
    else if (event.target.closest("[data-consent-close]")) closePanel();
  });
  backdrop.addEventListener("click", closePanel);
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest?.("[data-privacy-settings], [data-consent-open]");
    if (!trigger || trigger.matches(":disabled")) return;
    event.preventDefault();
    openPanel({ currentTarget: trigger });
  });
  window.addEventListener("edgepress:privacy-settings", () => openPanel({ currentTarget: privacyButton }));
  document.addEventListener("keydown", (event) => {
    if (layer.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); closePanel(); return; }
    if (event.key === "Tab") {
      const nodes = focusables();
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === title || document.activeElement === first)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });

  if (config.showOptOut && navigator.globalPrivacyControl === true) applyGpcToStoredRecord();
  updateServices();
  banner.hidden = decisionMade || config.showBanner === false;
  if (hasGpc) banner.dataset.gpc = "true";
  function canRememberAppearance() {
    return !config.rememberAppearance || (record?.expiresAt > Date.now() && effectiveCategories().preferences === true);
  }
  function syncAppearance() {
    if (!config.rememberAppearance) return;
    const mode = document.documentElement.dataset.themeMode;
    try {
      if (!canRememberAppearance()) localStorage.removeItem("ep-theme-mode");
      else if (mode === "light" || mode === "dark") localStorage.setItem("ep-theme-mode", mode);
    } catch {}
  }
  syncAppearance();
  window.addEventListener("edgepress:consentchange", syncAppearance);
  window.EdgePressConsent = {
    open: () => openPanel({ currentTarget: privacyButton }),
    close: closePanel,
    canRememberAppearance,
    getState: () => ({ decision: decisionMade ? "saved" : "unanswered", categories: effectiveCategories() })
  };
})();
