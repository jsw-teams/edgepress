(() => {
  const host = document.querySelector("[data-edgepress-consent]");
  if (!host) return;
  const strings = {
    en: { title:"Privacy choices", intro:"Essential storage keeps this site working. Optional services stay off until you choose.", essential:"Essential", preferences:"Preferences", analytics:"Analytics", marketing:"Marketing", required:"Always on", accept:"Accept all", reject:"Reject optional", customize:"Customize", save:"Save choices", close:"Close", banner:"This site uses essential storage and optional services only with your permission.", saved:"Your privacy choices have been saved.", none:"No optional services are currently configured." },
    "zh-CN": { title:"隐私与 Cookie 选择", intro:"必要存储用于保障网站运行。可选服务会在你选择前保持关闭。", essential:"必要存储", preferences:"偏好设置", analytics:"统计分析", marketing:"营销服务", required:"始终启用", accept:"全部接受", reject:"拒绝可选项", customize:"自定义选择", save:"保存选择", close:"关闭", banner:"本站仅使用必要存储；可选服务会在获得许可后启用。", saved:"隐私选择已保存。", none:"目前没有配置可选服务。" },
    "zh-TW": { title:"隱私與 Cookie 選項", intro:"必要儲存用於維持網站運作。可選服務會在你選擇前保持關閉。", essential:"必要儲存", preferences:"偏好設定", analytics:"統計分析", marketing:"行銷服務", required:"一律啟用", accept:"全部接受", reject:"拒絕可選項目", customize:"自訂選擇", save:"儲存選項", close:"關閉", banner:"本站僅使用必要儲存；可選服務會在取得許可後啟用。", saved:"隱私選項已儲存。", none:"目前沒有設定可選服務。" },
    ja: { title:"プライバシー設定", intro:"必須ストレージはサイトの動作に必要です。任意サービスは選択されるまで無効です。", essential:"必須", preferences:"設定", analytics:"分析", marketing:"マーケティング", required:"常に有効", accept:"すべて許可", reject:"任意項目を拒否", customize:"設定を選ぶ", save:"設定を保存", close:"閉じる", banner:"任意サービスは同意を得た場合にのみ有効になります。", saved:"設定を保存しました。", none:"任意サービスは設定されていません。" }
  };
  const localeTag = document.documentElement.lang || "en";
  const exact = strings[localeTag] || strings[localeTag.toLowerCase()];
  const ui = exact || (localeTag.toLowerCase().startsWith("zh-tw") || localeTag.toLowerCase().includes("hant") || localeTag.toLowerCase().startsWith("hak") ? strings["zh-TW"] : localeTag.toLowerCase().startsWith("zh") ? strings["zh-CN"] : localeTag.toLowerCase().startsWith("ja") ? strings.ja : strings.en);
  let config = {};
  try {
    const encoded = host.dataset.config || "e30=";
    config = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))));
  } catch { config = {}; }
  const services = Array.isArray(config.services) ? config.services.filter((service) => service && /^[a-zA-Z0-9_-]{1,64}$/.test(service.id || "")) : [];
  const key = `edgepress-consent:${String(config.siteId || location.hostname)}`;
  let saved = null;
  let opener = null;
  try { saved = JSON.parse(localStorage.getItem(key) || "null"); } catch {}
  if (!saved || saved.version !== Number(config.version || 1) || Number(saved.expiresAt) < Date.now()) saved = null;
  const allCategories = ["preferences", "analytics", "marketing"];
  let choice = saved?.categories && typeof saved.categories === "object" ? { ...saved.categories } : Object.fromEntries(allCategories.map((category) => [category, false]));
  const loaded = new Map();
  const layer = document.createElement("div");
  layer.className = "ep-consent-layer";
  layer.hidden = true;
  layer.innerHTML = `<div class="ep-consent-backdrop" data-consent-close></div><section class="ep-consent-dialog" role="dialog" aria-modal="true" aria-labelledby="ep-consent-title" aria-describedby="ep-consent-intro"><header><h2 id="ep-consent-title"></h2><button type="button" class="ep-consent-close" data-consent-close></button></header><p id="ep-consent-intro"></p><div class="ep-consent-categories"></div><p class="ep-consent-none" hidden></p><footer><button type="button" data-consent-action="reject"></button><button type="button" class="ep-consent-save" data-consent-action="save"></button></footer></section></div>`;
  host.append(layer);
  const banner = document.createElement("aside");
  banner.className = "ep-consent-banner";
  banner.hidden = true;
  banner.setAttribute("aria-label", ui.title);
  banner.innerHTML = `<p></p><div><button type="button" data-consent-action="reject"></button><button type="button" data-consent-action="customize"></button><button type="button" class="ep-consent-accept" data-consent-action="accept"></button></div>`;
  host.append(banner);
  const categoriesBox = layer.querySelector(".ep-consent-categories");
  const titleNode = layer.querySelector("#ep-consent-title");
  titleNode.textContent = ui.title;
  layer.querySelector("#ep-consent-intro").textContent = config.message || ui.intro;
  layer.querySelector(".ep-consent-close").textContent = ui.close;
  layer.querySelector('[data-consent-action="reject"]').textContent = ui.reject;
  layer.querySelector('[data-consent-action="save"]').textContent = ui.save;
  banner.querySelector("p").textContent = config.banner || ui.banner;
  banner.querySelector('[data-consent-action="reject"]').textContent = ui.reject;
  banner.querySelector('[data-consent-action="customize"]').textContent = ui.customize;
  banner.querySelector('[data-consent-action="accept"]').textContent = ui.accept;

  function addCategory(name, required = false) {
    const label = document.createElement("label");
    label.className = "ep-consent-category";
    const copy = document.createElement("span");
    const heading = document.createElement("strong");
    heading.textContent = ui[name] || name;
    const description = document.createElement("small");
    description.textContent = required ? ui.required : services.filter((service) => (service.category || "preferences") === name).map((service) => service.description || service.title || service.id).join(" · ");
    copy.append(heading, description);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = required || Boolean(choice[name]);
    input.disabled = required;
    input.dataset.category = name;
    input.setAttribute("aria-label", ui[name] || name);
    label.append(copy, input);
    categoriesBox.append(label);
  }
  addCategory("essential", true);
  for (const category of allCategories) addCategory(category);
  layer.querySelector(".ep-consent-none").textContent = ui.none;
  layer.querySelector(".ep-consent-none").hidden = services.length > 0;

  function loadAllowedServices() {
    for (const service of services) {
      const category = service.category || "preferences";
      if (!allCategories.includes(category) || !choice[category] || loaded.has(service.id)) continue;
      if (!/^https:\/\//i.test(String(service.src || ""))) continue;
      const script = document.createElement("script");
      script.src = service.src;
      script.async = true;
      if (service.type === "module") script.type = "module";
      if (service.integrity) { script.integrity = String(service.integrity); script.crossOrigin = "anonymous"; }
      script.dataset.epConsentService = service.id;
      document.head.append(script);
      loaded.set(service.id, script);
    }
  }
  function persist() {
    const record = { version: Number(config.version || 1), categories: { ...choice, essential: true }, savedAt: Date.now(), expiresAt: Date.now() + Math.max(1, Number(config.expiryDays) || 180) * 86400000 };
    try { localStorage.setItem(key, JSON.stringify(record)); } catch {}
    saved = record;
    loadAllowedServices();
    for (const service of services) {
      if (choice[service.category || "preferences"]) continue;
      loaded.get(service.id)?.remove();
      loaded.delete(service.id);
    }
    window.dispatchEvent(new CustomEvent("edgepress:consentchange", { detail: record }));
    layer.hidden = true;
    banner.hidden = true;
    opener?.focus?.();
    host.dispatchEvent(new CustomEvent("edgepress:consentsaved", { bubbles: true }));
  }
  function open() { opener = document.activeElement; layer.hidden = false; banner.hidden = true; layer.querySelector("[data-consent-action=save]").focus(); }
  function closePanel() { layer.hidden = true; banner.hidden = Boolean(saved) || config.showBanner === false; opener?.focus?.(); }
  function reject() { choice = Object.fromEntries(allCategories.map((category) => [category, false])); persist(); }
  function accept() { choice = Object.fromEntries(allCategories.map((category) => [category, true])); persist(); }
  function saveChoice() { for (const input of categoriesBox.querySelectorAll("input[data-category]")) if (!input.disabled) choice[input.dataset.category] = input.checked; persist(); }
  layer.addEventListener("click", (event) => {
    const action = event.target.closest("[data-consent-action]")?.dataset.consentAction;
    if (action === "accept") accept(); else if (action === "reject") reject(); else if (action === "save") saveChoice();
    else if (event.target.closest("[data-consent-close]")) closePanel();
  });
  banner.addEventListener("click", (event) => {
    const action = event.target.closest("[data-consent-action]")?.dataset.consentAction;
    if (action === "accept") accept(); else if (action === "reject") reject(); else if (action === "customize") open();
  });
  document.querySelectorAll("[data-privacy-settings]").forEach((button) => button.addEventListener("click", open));
  window.addEventListener("edgepress:privacy-settings", open);
  document.addEventListener("keydown", (event) => {
    if (layer.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); closePanel(); return; }
    if (event.key === "Tab") {
      const focusable = [...layer.querySelectorAll("button:not([disabled]),input:not([disabled]),a[href]")].filter((node) => !node.closest("[hidden]"));
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  if (saved) loadAllowedServices();
  else if (config.showBanner !== false) banner.hidden = false;
  window.EdgePressConsent = { open, getConsent: () => ({ ...choice, essential: true }), reject, accept };
})();
