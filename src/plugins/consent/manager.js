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
      provider: ui.firstParty, purpose: ui.preferenceStoragePurpose, storage: "localStorage"
    });
  }
  const disclosures = [...disclosuresById.values()];
  function appendServiceList(parent, items) {
    const list = make("ul", "ep-consent-services");
    for (const service of items) {
      const item = make("li", "ep-consent-service");
      const title = make("strong", "", service.title);
      const provider = service.provider ? make("span", "ep-consent-provider", service.provider) : null;
      const details = make("small", "ep-consent-purpose");
      const facts = [service.purpose, service.storage ? `${ui.storageLabel}: ${service.storage}` : ""].filter(Boolean);
      details.textContent = facts.join(". ");
      item.append(title);
      if (provider) item.append(provider);
      if (details.textContent) item.append(details);
      list.append(item);
    }
    parent.append(list);
  }

  const root = make("div", "ep-consent-root");
  const banner = make("aside", "ep-consent-banner");
  banner.setAttribute("aria-label", ui.title);
  const bannerCopy = make("div", "ep-consent-banner-copy");
  bannerCopy.append(make("strong", "", ui.title), make("p", "", ui.banner));
  const bannerGpc = make("small", "ep-consent-banner-gpc", ui.gpc);
  const gpcCategories = new Set(["targetedAds", "saleShare"]);
  bannerGpc.hidden = navigator.globalPrivacyControl !== true || !disclosures.some((service) => gpcCategories.has(service.category));
  bannerCopy.append(bannerGpc);
  const bannerActions = make("div", "ep-consent-actions");
  const bannerReject = make("button", "ep-consent-button", ui.rejectAll);
  bannerReject.type = "button";
  bannerReject.dataset.consentAction = "reject";
  const bannerManage = make("button", "ep-consent-button", ui.customize);
  bannerManage.type = "button";
  bannerManage.dataset.consentAction = "customize";
  const bannerAccept = make("button", "ep-consent-button", ui.acceptAll);
  bannerAccept.type = "button";
  bannerAccept.dataset.consentAction = "accept";
  bannerActions.append(bannerReject, bannerManage, bannerAccept);
  banner.append(bannerCopy, bannerActions);

  const layer = make("div", "ep-consent-layer");
  layer.hidden = true;
  const backdrop = make("div", "ep-consent-backdrop");
  backdrop.dataset.consentClose = "";
  const dialog = make("section", "ep-consent-dialog");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "ep-consent-title");
  dialog.setAttribute("aria-describedby", "ep-consent-intro");
  const heading = make("header", "ep-consent-heading");
  const headingCopy = make("div");
  headingCopy.append(make("p", "ep-consent-eyebrow", ui.manage));
  const title = make("h2", "", ui.title);
  title.id = "ep-consent-title";
  headingCopy.append(title);
  const close = make("button", "ep-consent-close", ui.close);
  close.type = "button";
  close.dataset.consentClose = "";
  heading.append(headingCopy, close);
  const intro = make("p", "ep-consent-intro", ui.intro);
  intro.id = "ep-consent-intro";
  const gpcNote = make("p", "ep-consent-gpc", ui.gpc);
  gpcNote.setAttribute("role", "status");
  gpcNote.hidden = bannerGpc.hidden;
  const categories = make("div", "ep-consent-categories");
  const required = make("div", "ep-consent-category ep-consent-required");
  const requiredCopy = make("div", "ep-consent-category-copy");
  requiredCopy.append(make("strong", "", ui.essential), make("small", "", ui.essentialInfo));
  const requiredServices = disclosures.filter((service) => service.category === "essential");
  if (requiredServices.length) appendServiceList(requiredCopy, requiredServices);
  required.append(requiredCopy, make("span", "ep-consent-required-badge", ui.alwaysOn));
  categories.append(required);

  const checkboxes = new Map();
  const servicesByCategory = new Map(optionalCategories.map((category) => [category, disclosures.filter((service) => service.category === category)]));
  const configuredCategories = new Set(optionalCategories.filter((category) => servicesByCategory.get(category)?.length));
  for (const category of optionalCategories) {
    const configured = servicesByCategory.get(category) || [];
    if (!configured.length) continue;
    const row = make("label", "ep-consent-category");
    const copy = make("span", "ep-consent-category-copy");
    copy.append(make("strong", "", ui[category]), make("small", "", ui[`${category}Info`]));
    appendServiceList(copy, configured);
    const input = make("input", "ep-consent-toggle");
    input.type = "checkbox";
    input.dataset.category = category;
    input.setAttribute("aria-label", ui[category]);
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
  const reject = make("button", "ep-consent-button", ui.rejectAll);
  reject.type = "button";
  reject.dataset.consentAction = "reject";
  const save = make("button", "ep-consent-button", ui.save);
  save.type = "button";
  save.dataset.consentAction = "save";
  const accept = make("button", "ep-consent-button", ui.acceptAll);
  accept.type = "button";
  accept.dataset.consentAction = "accept";
  panelActions.append(reject, save, accept);
  dialog.append(heading, intro, gpcNote, categories, saveStatus, panelActions);
  layer.append(backdrop, dialog);
  root.append(banner, layer);
  document.body.append(root);

  const footerNav = document.querySelector(".ep-footer nav");
  const footer = footerNav || document.querySelector(".ep-footer-inner") || document.querySelector(".ep-footer");
  const existingPrivacyButtons = footer ? [...footer.querySelectorAll("[data-privacy-settings], [data-consent-open]")] : [];
  const privacyButton = existingPrivacyButtons.shift() || make("button", "ep-consent-manage", ui.manage);
  for (const duplicate of existingPrivacyButtons) duplicate.remove();
  privacyButton.classList.add("ep-consent-manage");
  privacyButton.textContent = ui.manage;
  privacyButton.setAttribute("aria-label", ui.manage);
  privacyButton.dataset.consentOpen = "";
  if (privacyButton.localName === "button") privacyButton.type = "button";
  if (!privacyButton.isConnected) {
    if (footer) footer.append(privacyButton);
    else {
    privacyButton.classList.add("ep-consent-launcher");
    document.body.append(privacyButton);
    }
  }

  const gpcActive = navigator.globalPrivacyControl === true;
  const emptyCategories = () => Object.fromEntries(optionalCategories.map((category) => [category, false]));
  const allConfiguredCategories = () => ({ ...emptyCategories(), ...Object.fromEntries([...configuredCategories].map((category) => [category, true])) });
  let record = null;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (stored && stored.schemaVersion === 1 && Number(stored.policyVersion) === Number(config.version || 1) && String(stored.policyHash || "") === String(config.policyHash || "") && Number(stored.expiresAt) > Date.now()) record = stored;
  } catch {}
  let choice = { ...emptyCategories(), ...(record?.categories && typeof record.categories === "object" ? record.categories : {}) };
  if (record?.categories?.marketing !== undefined && record?.categories?.targetedAds === undefined) choice.targetedAds = Boolean(record.categories.marketing);
  for (const category of optionalCategories) choice[category] = Boolean(choice[category]);
  let decisionMade = record?.decision === "saved";
  for (const [category, input] of checkboxes) {
    input.checked = choice[category];
    if (gpcActive && forcedOffByGpc.has(category)) input.disabled = true;
  }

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
      }
    }
  }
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
      gpc: { saleShareOptOut: gpcActive, targetedAdsOptOut: gpcActive, lastSeenAt: gpcActive ? now : null }
    };
  }
  function persist(decision = "saved") {
    decisionMade = decision === "saved";
    record = makeRecord(decision);
    let persisted = true;
    try { localStorage.setItem(storageKey, JSON.stringify(record)); } catch { persisted = false; }
    updateServices();
    const effective = effectiveCategories();
    const eventDetail = { ...record, categories: effective, effectiveCategories: effective, preferences: { ...record.categories } };
    window.dispatchEvent(new CustomEvent("edgepress:consentchange", { detail: eventDetail }));
    window.dispatchEvent(new CustomEvent("edgepress:consentsaved", { detail: eventDetail }));
    if (!persisted) {
      saveStatus.textContent = ui.error;
      saveStatus.hidden = false;
      if (!layer.hidden) return false;
      banner.hidden = false;
      if (!bannerCopy.querySelector(".ep-consent-banner-error")) bannerCopy.append(make("p", "ep-consent-banner-error", ui.error));
      return false;
    } else {
      saveStatus.hidden = true;
    }
    banner.hidden = decisionMade || config.showBanner === false;
    closePanel();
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
    opener = event?.currentTarget || document.activeElement;
    saveStatus.hidden = true;
    layer.hidden = false;
    banner.hidden = true;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inertState = [...document.body.children].filter((node) => node !== root && node !== privacyButton).map((node) => [node, node.inert]);
    for (const [node] of inertState) node.inert = true;
    reject.focus();
  }
  function closePanel() {
    if (layer.hidden) return;
    layer.hidden = true;
    document.body.style.overflow = previousOverflow;
    for (const [node, wasInert] of inertState) node.inert = wasInert;
    inertState = [];
    banner.hidden = decisionMade || config.showBanner === false;
    const target = opener && !opener.closest?.("[hidden]") ? opener : privacyButton;
    target?.focus?.();
  }
  function acceptAll() {
    choice = allConfiguredCategories();
    for (const [category, input] of checkboxes) input.checked = choice[category];
    persist("saved");
  }
  function rejectAll() {
    choice = emptyCategories();
    for (const input of checkboxes.values()) input.checked = false;
    persist("saved");
  }
  function saveChoice() {
    for (const [category, input] of checkboxes) if (!input.disabled) choice[category] = input.checked;
    persist("saved");
  }
  for (const [category, input] of checkboxes) {
    input.addEventListener("change", () => { choice[category] = input.checked; });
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
  privacyButton.addEventListener("click", (event) => {
    if (privacyButton.localName === "a") event.preventDefault();
    openPanel(event);
  });
  window.addEventListener("edgepress:privacy-settings", () => openPanel({ currentTarget: privacyButton }));
  document.addEventListener("keydown", (event) => {
    if (layer.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); closePanel(); return; }
    if (event.key === "Tab") {
      const nodes = focusables();
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });

  applyGpcToStoredRecord();
  updateServices();
  banner.hidden = decisionMade || config.showBanner === false;
  window.EdgePressConsent = {
    open: () => openPanel({ currentTarget: privacyButton }),
    getConsent: effectiveCategories,
    getRecord: () => record ? JSON.parse(JSON.stringify(record)) : null,
    reject: rejectAll,
    accept: acceptAll
  };
})();
