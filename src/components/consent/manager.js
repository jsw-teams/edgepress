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
  const iconPaths = {
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M9.5 12.2l1.8 1.8 3.6-3.8"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    sliders: '<path d="M4 7h16M4 17h16M9 7a2 2 0 1 0 0 .01M15 17a2 2 0 1 0 0 .01"/>',
    chart: '<path d="M5 19V11M12 19V6M19 19v-8"/>',
    ads: '<path d="M4 11v2h3l5 4V7L7 11H4z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.3 10.9l7.4-4.3M8.3 13.1l7.4 4.3"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
    refresh: '<path d="M4 12a8 8 0 1 1 2.3 5.6"/><path d="M4 17v-5h5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
    gauge: '<path d="M4.5 16a8 8 0 1 1 15 0"/><path d="M12 12l4-3"/>'
  };
  const makeIcon = (name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ep-consent-svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.innerHTML = iconPaths[name] || iconPaths.shield;
    return svg;
  };
  const makeIconBtn = (className, iconName, labelText) => {
    const btn = make("button", className);
    btn.type = "button";
    btn.setAttribute("aria-label", labelText);
    btn.title = labelText;
    btn.append(makeIcon(iconName));
    return btn;
  };
  const categoryIcon = { essential: "lock", preferences: "sliders", analytics: "chart", targetedAds: "ads", saleShare: "share" };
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
  const bannerTitle = make("h2", "", shortLabel("Privacy", "隐私", "隱私"));
  bannerTitle.id = "ep-consent-banner-title";
  bannerCopy.append(makeIcon("shield"), bannerTitle);
  const gpcCategories = new Set(["targetedAds", "saleShare"]);
  const hasGpc = navigator.globalPrivacyControl === true && disclosures.some((service) => gpcCategories.has(service.category));
  const bannerActions = make("div", "ep-consent-actions");
  const bannerReject = makeIconBtn("ep-consent-icon-btn", "x", ui.rejectAll);
  bannerReject.dataset.consentAction = "reject";
  const bannerManage = makeIconBtn("ep-consent-icon-btn", "settings", ui.customize);
  bannerManage.dataset.consentAction = "customize";
  const bannerAccept = makeIconBtn("ep-consent-icon-btn ep-consent-icon-btn--primary", "check", ui.acceptAll);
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
  const headingTitle = make("div", "ep-consent-heading-title");
  const title = make("h2", "", shortLabel("Privacy", "隐私设置", "隱私設定"));
  title.id = "ep-consent-title";
  title.tabIndex = -1;
  headingTitle.append(makeIcon("shield"), title);
  const close = makeIconBtn("ep-consent-close", "x", ui.close);
  close.dataset.consentClose = "";
  heading.append(headingTitle, close);

  const categories = make("div", "ep-consent-categories");
  const required = make("div", "ep-consent-category ep-consent-required");
  const requiredCopy = make("div", "ep-consent-category-copy");
  requiredCopy.append(makeIcon("lock"), make("strong", "", ui.essential));
  const requiredServices = disclosures.filter((service) => service.category === "essential");
  const reqIcon = make("span", "ep-consent-required-badge");
  reqIcon.setAttribute("aria-label", ui.alwaysOn);
  reqIcon.title = ui.alwaysOn;
  reqIcon.append(makeIcon("check"));
  required.append(requiredCopy, reqIcon);
  categories.append(required);

  const checkboxes = new Map();
  const servicesByCategory = new Map(optionalCategories.map((category) => [category, disclosures.filter((service) => service.category === category)]));
  const configuredCategories = new Set(optionalCategories.filter((category) => servicesByCategory.get(category)?.length));
  for (const category of optionalCategories) {
    const configured = servicesByCategory.get(category) || [];
    if (!configured.length) continue;
    const row = make("div", "ep-consent-category");
    const copy = make("div", "ep-consent-category-copy");
    const catLabel = make("label", "ep-consent-category-label", ui[category]);
    copy.append(makeIcon(categoryIcon[category] || "sliders"), catLabel);
    const input = make("input", "ep-consent-toggle");
    input.type = "checkbox";
    input.dataset.category = category;
    input.id = "ep-consent-" + category;
    catLabel.htmlFor = input.id;
    if (navigator.globalPrivacyControl === true && forcedOffByGpc.has(category)) {
      input.checked = false;
      input.disabled = true;
    }
    row.append(copy, input);
    categories.append(row);
    checkboxes.set(category, input);
  }

  const saveStatus = make("p", "ep-consent-save-status");
  saveStatus.setAttribute("role", "status");
  saveStatus.hidden = true;
  const panelActions = make("footer", "ep-consent-actions ep-consent-panel-actions");
  const reject = makeIconBtn("ep-consent-icon-btn", "x", ui.rejectAll);
  reject.dataset.consentAction = "reject";
  const save = makeIconBtn("ep-consent-icon-btn ep-consent-icon-btn--primary", "check", ui.save);
  save.dataset.consentAction = "save";
  const accept = makeIconBtn("ep-consent-icon-btn", "shield", ui.acceptAll);
  accept.dataset.consentAction = "accept";
  if (config.noticeOnly) {
    bannerActions.replaceChildren(bannerManage, bannerAccept);
    panelActions.append(save);
  } else {
    panelActions.append(reject, accept, save);
  }

  const panelBody = make("div", "ep-consent-content");
  panelBody.append(categories);
  const values = new Map();
  const settingIcons = { "site-settings": "globe", "data-saver": "gauge", "edgepress-consent-storage": "shield" };
  if (config.noticeOnly) {
    categories.replaceChildren();
    for (const service of requiredServices) {
      const row = make("div", "ep-setting-row");
      const nameWrap = make("span", "ep-setting-name");
      nameWrap.append(makeIcon(settingIcons[service.id] || "lock"), make("strong", "", service.title));
      const value = make("span", "ep-setting-value");
      values.set(service.id, value);
      row.append(nameWrap, value);
      categories.append(row);
    }
    const reset = makeIconBtn("ep-consent-icon-btn ep-settings-reset", "refresh", shortLabel("Reset", "重置", "重設"));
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
  privacyButton.replaceChildren(makeIcon("shield"));
  privacyButton.setAttribute("aria-label", manageLabel);
  privacyButton.title = manageLabel;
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
  const optOut = makeIconBtn("ep-consent-manage ep-consent-opt-out", "share", ui.optOutLabel || shortLabel("Opt out", "拒绝共享", "拒絕共享"));
  function reflectOptOut() {
    if (!gpcActive) return;
    optOut.setAttribute("aria-label", ui.optOutSaved || shortLabel("Opted out", "已关闭共享", "已關閉共享"));
    optOut.title = optOut.getAttribute("aria-label");
    optOut.disabled = true;
    for (const category of forcedOffByGpc) {
      const input = checkboxes.get(category);
      if (input) { input.checked = false; input.disabled = true; }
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
    for (const [category, input] of checkboxes) input.checked = !input.disabled && choice[category];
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
    return [...dialog.querySelectorAll("button:not([disabled]), input:not([disabled])")].filter((node) => !node.closest("[hidden]"));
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
    for (const [category, input] of checkboxes) if (!input.disabled) choice[category] = input.checked;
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
    canRememberAppearance,
    open: () => openPanel({ currentTarget: privacyButton }),
    getConsent: effectiveCategories,
    getRecord: () => record ? JSON.parse(JSON.stringify(record)) : null,
    reject: rejectAll,
    accept: acceptAll
  };
})();
