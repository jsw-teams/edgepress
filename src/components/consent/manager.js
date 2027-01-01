(()=>{
  window.EdgePress.register("consent", "body", (body, scope) => {
    const config = scope.config("consent");
    if (!config) return;
    const { element, identify, listen, announce } = scope;
    const categories = ["preferences", "analytics", "targetedAds", "saleShare"];
    const restricted = new Set(["targetedAds", "saleShare"]);
    const items = new Map(config.disclosures.map(item => [item.id, item]));
    for (const service of config.services) items.set(service.id, { ...items.get(service.id), ...service });
    if (!items.has("edgepress-consent-storage") && (config.showBanner || !config.noticeOnly)) {
      items.set("edgepress-consent-storage", {
        id: "edgepress-consent-storage", title: config.preferenceStorageTitle, category: "essential",
        provider: config.firstParty, purpose: config.preferenceStoragePurpose, storage: config.storageMethods.browser
      });
    }
    const groups = new Map();
    for (const entry of items.values()) {
      if (!groups.has(entry.category)) groups.set(entry.category, []);
      groups.get(entry.category).push(entry);
    }
    const key = "edgepress-consent:" + config.siteId;
    const optKey = key + ":sale-share-opt-out";
    const dismissKey = key + ":dismissed";
    const geoCacheKey = "ep-consent-geo-country";
    const appearanceKeys = ["ep-font-scale", "ep-theme-mode"];
    const saverKey = "edgepress-data-saver:" + config.siteId;
    const scripts = new Map();
    const EU_COUNTRIES = new Set("AT,BE,BG,HR,CY,CZ,DK,EE,FI,FR,DE,GR,HU,IE,IT,LV,LT,LU,MT,NL,PL,PT,RO,SK,SI,ES,SE,IS,LI,NO".split(","));
    const ASEAN_COUNTRIES = new Set(["SG", "MY", "TH", "ID", "PH", "VN", "BN", "KH", "LA", "MM"]);
    const LATAM_COUNTRIES = new Set(["BR", "AR", "CO", "CL", "MX", "PE", "UY", "EC"]);
    const KNOWN_ISO2 = new Set([
      ...EU_COUNTRIES, ...ASEAN_COUNTRIES, ...LATAM_COUNTRIES,
      "GB", "UK", "CH", "US", "CN", "HK", "TW", "MO", "JP", "KR", "CA", "AU", "NZ", "IN",
      "AE", "SA", "IL", "TR", "ZA", "NG", "EG", "RU", "UA", "PK", "BD", "LK", "NP", "KZ"
    ]);
    const CF_COLO_COUNTRY = {
      HKG: "HK", TPE: "TW", KHH: "TW", MFM: "MO",
      PEK: "CN", PVG: "CN", SHA: "CN", CAN: "CN", SZX: "CN", CTU: "CN", HGH: "CN", NKG: "CN", WUH: "CN", TSN: "CN",
      NRT: "JP", HND: "JP", KIX: "JP", FUK: "JP", OKA: "JP",
      ICN: "KR", GMP: "KR", PUS: "KR",
      SIN: "SG", KUL: "MY", BKK: "TH", CGK: "ID", MNL: "PH", SGN: "VN", HAN: "VN",
      LHR: "GB", MAN: "GB", EDI: "GB", ZRH: "CH", GVA: "CH",
      FRA: "DE", MUC: "DE", DUS: "DE", AMS: "NL", CDG: "FR", MRS: "FR", MAD: "ES", BCN: "ES", MXP: "IT", FCO: "IT",
      WAW: "PL", ARN: "SE", HEL: "FI", CPH: "DK", DUB: "IE", VIE: "AT", BRU: "BE", PRG: "CZ", LIS: "PT", ATH: "GR", OSL: "NO",
      SYD: "AU", MEL: "AU", BNE: "AU", PER: "AU", AKL: "NZ",
      BOM: "IN", DEL: "IN", BLR: "IN", MAA: "IN", HYD: "IN",
      YYZ: "CA", YVR: "CA", YUL: "CA", YYC: "CA",
      GRU: "BR", GIG: "BR", EZE: "AR", BOG: "CO", SCL: "CL", MEX: "MX",
      SJC: "US", LAX: "US", SEA: "US", DEN: "US", DFW: "US", ORD: "US", IAD: "US", EWR: "US", JFK: "US", ATL: "US", MIA: "US", BOS: "US", PHX: "US", HNL: "US"
    };
    function mapCountryToJurisdiction(code) {
      const cc = String(code || "").trim().toUpperCase();
      if (!cc) return null;
      if (EU_COUNTRIES.has(cc)) return "EU";
      if (cc === "GB" || cc === "UK") return "UK";
      if (cc === "CH") return "CH";
      if (cc === "US") return "US";
      if (cc === "CN") return "CN";
      if (cc === "HK") return "HK";
      if (cc === "TW") return "TW";
      if (cc === "MO") return "MO";
      if (cc === "JP") return "JP";
      if (cc === "KR") return "KR";
      if (ASEAN_COUNTRIES.has(cc)) return "SG";
      if (LATAM_COUNTRIES.has(cc)) return "BR";
      if (cc === "CA") return "CA";
      if (cc === "AU" || cc === "NZ") return "AU";
      if (cc === "IN") return "IN";
      return "GLOBAL";
    }
    function inferCountryFromClient() {
      const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();
      if (/^Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Beijing)/i.test(tz)) return "CN";
      if (/^Asia\/Hong_Kong/i.test(tz)) return "HK";
      if (/^Asia\/Taipei/i.test(tz)) return "TW";
      if (/^Asia\/Macau/i.test(tz)) return "MO";
      if (/^Asia\/Tokyo/i.test(tz)) return "JP";
      if (/^Asia\/Seoul/i.test(tz)) return "KR";
      if (/^Asia\/(Singapore|Kuala_Lumpur|Bangkok|Jakarta|Manila|Ho_Chi_Minh)/i.test(tz)) return "SG";
      if (/^Asia\/(Kolkata|Calcutta)/i.test(tz)) return "IN";
      if (/^Europe\/London/i.test(tz)) return "GB";
      if (/^Europe\/Zurich/i.test(tz)) return "CH";
      if (/^Europe\//i.test(tz)) return "DE";
      if (/^America\/(Sao_Paulo|Buenos_Aires|Bogota|Santiago|Mexico_City|Lima)/i.test(tz)) return "BR";
      if (/^America\/(Toronto|Vancouver|Montreal|Halifax|Edmonton|Winnipeg)/i.test(tz)) return "CA";
      if (/^America\//i.test(tz) || /^Pacific\/Honolulu/i.test(tz)) return "US";
      if (/^(Australia|Pacific\/Auckland)/i.test(tz)) return "AU";
      const navLang = String(navigator.language || document.documentElement.lang || "").toUpperCase();
      const regionMatch = navLang.match(/[-_]([A-Z]{2})\b/);
      if (regionMatch && KNOWN_ISO2.has(regionMatch[1])) return regionMatch[1];
      return "";
    }
    function countryFromHeaders(headers) {
      if (!headers) return "";
      for (const name of ["x-esa-country", "x-geo-country", "cf-ipcountry", "x-vercel-ip-country", "cloudfront-viewer-country", "x-country-code", "geoip-country-code", "ali-cdn-country"]) {
        const val = String(headers.get(name) || "").trim().toUpperCase();
        if (/^[A-Z]{2}$/.test(val) && val !== "XX" && val !== "T1") return val;
      }
      // Alibaba Cloud ESA edge PoP via header: take the LAST visitor-facing L1 hop (e.g. ens-cache12.cn7812 -> CN, ens-cache01.hk02 -> HK)
      const via = String(headers.get("via") || "");
      if (via) {
        const hops = via.split(",").map(s => s.trim()).filter(Boolean).reverse();
        for (const hop of hops) {
          const m = hop.match(/\.(?:l\d)?([a-z]{2})\d+(?:\[|$|\s)/i);
          if (m) {
            const cc = m[1].toUpperCase();
            if (KNOWN_ISO2.has(cc)) return cc;
          }
        }
      }
      const ray = String(headers.get("cf-ray") || "");
      const colo = ray.match(/-([A-Z]{3})$/i)?.[1]?.toUpperCase();
      if (colo && CF_COLO_COUNTRY[colo]) return CF_COLO_COUNTRY[colo];
      return "";
    }
    const jurisdictions = config.jurisdictions || {};
    let detectedCountry = document.documentElement.dataset.epCountry ||
      document.querySelector('meta[name="ep-geo-country"]')?.content || "";
    try { detectedCountry = detectedCountry || sessionStorage.getItem(geoCacheKey) || ""; } catch {}
    function currentJurisdiction() {
      const byCountry = mapCountryToJurisdiction(detectedCountry);
      if (byCountry && jurisdictions[byCountry]) return jurisdictions[byCountry];
      const byClient = mapCountryToJurisdiction(inferCountryFromClient());
      if (byClient && jurisdictions[byClient]) return jurisdictions[byClient];
      if (config.defaultJurisdiction && jurisdictions[config.defaultJurisdiction]) return jurisdictions[config.defaultJurisdiction];
      return jurisdictions.GLOBAL || Object.values(jurisdictions)[0] || { code: "GLOBAL", name: "International", law: "Global Privacy", note: "" };
    }
    let geoProbed = false;
    async function detectGeoFromEdge() {
      if (detectedCountry || geoProbed) return;
      if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname)) return;
      geoProbed = true;
      const applyCountry = (cc) => {
        if (!/^[A-Z]{2}$/.test(cc) || cc === "XX" || cc === "T1") return false;
        detectedCountry = cc;
        try { sessionStorage.setItem(geoCacheKey, cc); } catch {}
        refreshPanel?.();
        return true;
      };
      if (config.geoEndpoint) {
        try {
          const res = await fetch(config.geoEndpoint, { credentials: "same-origin", cache: "no-store" });
          if (res.ok) {
            const fromHeader = countryFromHeaders(res.headers);
            const text = await res.text();
            let cc = "";
            if (text.trim().startsWith("{")) {
              const parsed = JSON.parse(text);
              cc = String(parsed.country || parsed.countryCode || parsed.loc || "").trim().toUpperCase();
            } else {
              cc = (text.match(/^loc=([A-Z]{2})\b/m)?.[1] || "").toUpperCase();
            }
            if (applyCountry(cc || fromHeader)) return;
          }
        } catch {}
      }
      // Fallback: lightweight same-origin HEAD probe to read Alibaba Cloud ESA / edge CDN headers
      try {
        const res = await fetch(location.pathname || "/", { method: "HEAD", credentials: "same-origin", cache: "no-store" });
        const cc = countryFromHeaders(res.headers);
        if (applyCountry(cc)) return;
      } catch {}
    }
    let gpc = navigator.globalPrivacyControl === true;
    let record, blocked, deadline, active, refreshPanel;
    const read = name => {
      try { return localStorage.getItem(name); } catch { return null; }
    };
    function readRecord() {
      try {
        const data = JSON.parse(read(key));
        if (data?.schemaVersion !== 1 || data.policyVersion !== config.version || data.policyHash !== config.policyHash ||
            data.decision !== "saved" || !data.categories || !Number.isFinite(data.expiresAt) || data.expiresAt <= Date.now() ||
            !Number.isFinite(data.decisionAt) || data.decisionAt > Date.now() || data.expiresAt - data.decisionAt > config.expiryDays * 86400000) return null;
        return data;
      } catch { return null; }
    }
    function choices(input) {
      const values = { essential: true };
      for (const name of categories) {
        values[name] = groups.has(name) && !(blocked && restricted.has(name)) && input?.[name] === true;
      }
      return values;
    }
    const effective = () => choices(record?.expiresAt > Date.now() ? record.categories : null);
    const canRememberAppearance = () => config.rememberAppearance ? effective().preferences : config.requiredSettings;
    const state = () => ({ gpc, optedOut: Boolean(blocked), decision: record?.expiresAt > Date.now() ? "saved" : "unanswered", categories: effective() });
    function services(values) {
      let revoke = false;
      for (const service of config.services) {
        const current = scripts.get(service.id);
        if (current && !values[service.category]) {
          current.remove();
          scripts.delete(service.id);
          revoke = true;
        } else if (!current && values[service.category]) {
          const url = new URL(service.src);
          if (url.protocol !== "https:" || url.username || url.password || !categories.includes(service.category)) continue;
          const script = element("script");
          script.src = url.href;
          script.async = true;
          script.referrerPolicy = "no-referrer";
          if (service.type === "module") script.type = "module";
          if (service.integrity) {
            script.integrity = service.integrity;
            script.crossOrigin = "anonymous";
          }
          script.dataset.epConsentService = service.id;
          scripts.set(service.id, script);
          document.head.append(script);
        }
      }
      return revoke;
    }

    function cookieIcon() {
      const wrap = element("span", "ep-consent-icon");
      wrap.setAttribute("aria-hidden", "true");
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.75");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", "M12 3a9 9 0 1 0 9 9 3.2 3.2 0 0 1-3.1-3.1A3.2 3.2 0 0 1 14.8 5.8 3.2 3.2 0 0 1 12 3Z");
      svg.append(path);
      for (const [cx, cy, r] of [[8.5, 10.5, 1], [10.5, 15.5, 1.1], [15, 14, 1]]) {
        const dot = document.createElementNS(ns, "circle");
        dot.setAttribute("cx", String(cx));
        dot.setAttribute("cy", String(cy));
        dot.setAttribute("r", String(r));
        dot.setAttribute("fill", "currentColor");
        dot.setAttribute("stroke", "none");
        svg.append(dot);
      }
      wrap.append(svg);
      return wrap;
    }

    const footer = document.querySelector(".ep-footer nav, .ep-footer-inner nav") ||
      document.querySelector(".ep-footer-inner, .ep-footer") || body;
    const existing = footer.querySelector(footer === body ? "[data-consent-open]" : "[data-consent-open], [data-privacy-settings]");
    const privacy = existing || element("button", "ep-consent-manage");
    if (!existing) {
      privacy.dataset.consentOpen = "";
      privacy.setAttribute("aria-label", config.manage);
      privacy.title = config.manage;
      privacy.append(cookieIcon());
      footer.append(privacy);
      scope.cleanup(() => privacy.remove());
    }
    privacy.setAttribute("aria-haspopup", "dialog");
    const optOut = element("button", "ep-consent-manage ep-consent-opt-out", config.optOutLabel);
    if (config.showOptOut) {
      privacy.after(optOut);
      scope.cleanup(() => optOut.remove());
      listen(optOut, "click", () => {
        blocked = true;
        try { localStorage.setItem(optKey, "1"); } catch { announce(config.error); }
        if (record) save(effective());
        else reflect();
        announce(config.optOutSaved);
      });
    }
    function action(name, label) {
      const button = element("button", "ep-consent-btn", label);
      button.dataset.consentAction = name;
      return button;
    }
    function toggle(name, label) {
      const line = element("div", "ep-consent-choice");
      const text = element("span", "ep-consent-choice-label", label);
      const textId = identify(text, "ep-consent-label");
      const control = element("button", "ep-consent-switch");
      control.setAttribute("role", "switch");
      control.setAttribute("aria-checked", "false");
      control.setAttribute("aria-labelledby", textId);
      control.dataset.category = name;
      listen(control, "click", () => {
        if (control.disabled) return;
        const next = control.getAttribute("aria-checked") !== "true";
        control.setAttribute("aria-checked", String(next));
      });
      line.append(text, control);
      return { line, control };
    }

    let banner, dismissed = false, requested = config.prompt !== 'appearance';
    try { if (sessionStorage.getItem(dismissKey) === "1") dismissed = true; } catch {}
    function policyLink() {
      const anchor = element("a", "ep-consent-policy", config.policyLabel);
      anchor.href = config.policyUrl;
      return anchor;
    }
    function notice(open) {
      if (!banner) return;
      if (open && requested && !dismissed && !active) {
        banner.hidden = false;
        if (banner.showPopover && !banner.matches(":popover-open")) banner.showPopover();
      } else {
        if (banner.hidePopover && banner.matches(":popover-open")) banner.hidePopover();
        banner.hidden = true;
      }
    }
    function dismiss() {
      dismissed = true;
      try { sessionStorage.setItem(dismissKey, "1"); } catch {}
      notice(false);
    }
    const policyPage = config.policyUrl && new URL(config.policyUrl, location.href).href.split(/[?#]/)[0] === location.origin + location.pathname;
    if (config.showBanner && !policyPage && config.prompt !== "appearance") {
      banner = element("section", "ep-consent-banner");
      banner.hidden = true;
      if (banner.showPopover) banner.popover = "manual";
      banner.setAttribute("role","dialog");
      banner.setAttribute("aria-modal","false");
      const title = element("strong", "", config.title);
      const badge = element("span", "ep-consent-standard-tag", currentJurisdiction().law);
      const heading = element("div","ep-consent-heading");
      const close = action("dismiss", "");
      const mark = element("span", "", "×");
      mark.setAttribute("aria-hidden","true");
      close.append(mark);
      close.setAttribute("aria-label", config.closeNotice);
      heading.append(title, badge, close);
      const message = element("p", "", config.banner);
      banner.setAttribute("aria-labelledby", identify(title));
      banner.setAttribute("aria-describedby", identify(message));
      banner.append(heading, message);
      const purposes = [];
      for (const category of categories) {
        if (!groups.has(category) || (gpc && restricted.has(category))) continue;
        if (category === "preferences" && groups.get(category).every(item => item.id === "canvas-appearance")) continue;
        purposes.push(config[category]);
      }
      if (purposes.length) banner.append(element("p", "ep-consent-purposes", purposes.join(" / ")));
      if (gpc && config.showOptOut) banner.append(element("p", "ep-consent-gpc", config.gpcLabel));
      const note = element("p", "ep-consent-term", config.retention);
      if (config.policyUrl) note.append(" ",policyLink());
      const actions = element("div", "ep-consent-actions");
      const about = action("customize", config.noticeOnly ? config.details : config.customize);
      about.setAttribute("aria-haspopup", "dialog");
      if (!config.noticeOnly) actions.append(action("reject", config.rejectAll));
      actions.append(action("accept", config.noticeOnly ? config.done : config.acceptAll), about);
      banner.append(note,actions);
      body.append(banner);
      listen(close, "click", dismiss);
      listen(actions, "click", event => {
        const button = event.target.closest("button");
        if (button === about) open(button);
        else if (button) save(all(button.dataset.consentAction === "accept"));
      });
      listen(document, "keydown", e => {
        if (e.key === "Escape" && !banner.hidden && !document.querySelector("dialog[open]")) dismiss();
      });
      listen(document, "focusin", event => {
        if (banner.hidden || banner.contains(event.target) || event.target.closest("dialog")) return;
        const rect = event.target.getBoundingClientRect();
        const mask = banner.getBoundingClientRect();
        if (rect.right > mask.left && rect.left < mask.right && rect.bottom > mask.top && rect.top < mask.bottom) dismiss();
      });
      scope.cleanup(() => banner.remove());
    }
    const all = value => Object.fromEntries(categories.map(name => [name, value]));
    const feedback = element("p", "ep-consent-feedback");
    feedback.setAttribute("role", "status");
    feedback.hidden = true;
    function warn() {
      const target = active?.root.querySelector(".ep-consent-status") || feedback;
      if (target === feedback && !target.isConnected) {
        const close = action("dismiss", config.close);
        listen(close, "click", () => { feedback.hidden = true; });
        body.append(feedback);
        feedback.append(element("span"), close);
      }
      target.hidden = false;
      (target.firstElementChild || target).textContent = config.error;
    }
    scope.cleanup(() => feedback.remove());

    function reflect() {
      const values = effective();
      const selectable = categories.some(key => groups.has(key) && !(blocked && restricted.has(key)));
      notice(!record && (config.noticeOnly || selectable));
      optOut.disabled = blocked;
      optOut.textContent = blocked ? config.optOutSaved : config.optOutLabel;
      if (!canRememberAppearance()) {
        for (const name of appearanceKeys) {
          try { localStorage.removeItem(name); } catch {}
        }
      }
      refreshPanel?.();
      deadline?.();
      if (record) deadline = scope.timeout(() => {
        if (record?.expiresAt <= Date.now()) restore();
        else reflect();
      }, Math.min(2147483647, Math.max(0, record.expiresAt - Date.now())));
      const revoked = services(values);
      scope.setState("consent", state());
      // Removing the script alone doesn't stop an already running third-party service.
      if (revoked) location.reload();
    }
    function changed(persisted) {
      const values = effective();
      const detail = { ...record, ...state(), effectiveCategories: values, preferences: values };
      window.dispatchEvent(new CustomEvent("edgepress:consentchange", { detail }));
      if (persisted) window.dispatchEvent(new CustomEvent("edgepress:consentsaved", { detail }));
    }
    function restore() {
      const had = Boolean(record);
      gpc = navigator.globalPrivacyControl === true;
      if (gpc && config.showOptOut && read(optKey) !== "1") {
        try { localStorage.setItem(optKey, "1"); } catch {}
      }
      blocked = gpc || read(optKey) === "1";
      record = readRecord();
      if (!record && read(key)) try { localStorage.removeItem(key); } catch {}
      reflect();
      if (had || record) changed(false);
    }
    function save(input) {
      const now = Date.now();
      record = {
        schemaVersion: 1, policyVersion: config.version, policyHash: config.policyHash,
        decision: "saved", categories: choices(input),
        decisionAt: now, createdAt: record?.createdAt || now, updatedAt: now,
        expiresAt: now + config.expiryDays * 86400000,
        gpc: { saleShareOptOut: blocked, targetedAdsOptOut: blocked, lastSeenAt: gpc ? now : null }
      };
      let persisted = true;
      try { localStorage.setItem(key, JSON.stringify(record)); }
      catch {
        persisted = false;
        try { localStorage.removeItem(key); } catch {}
      }
      reflect();
      if (persisted && record.categories.preferences) scope.emit("settings:remember");
      changed(persisted);
      if (!persisted) { warn(); return; }
      feedback.hidden = true;
      active?.dispose();
      announce(config.saved);
    }
    function reset() {
      let failed = false;
      for (const name of [...appearanceKeys, key, "ep-language-choice", saverKey]) {
        try { localStorage.removeItem(name); } catch { failed = true; }
      }
      try { sessionStorage.removeItem(saverKey); sessionStorage.removeItem("ep-language-choice"); } catch { failed = true; }
      record = null;
      dismissed = true;
      scope.emit("settings:reset");
      reflect();
      changed(false);
      if (failed) { warn(); return; }
      active?.dispose();
      announce(config.resetDone);
    }
    function open(opener = privacy) {
      if (active) return;
      notice(false);
      detectGeoFromEdge();
      const panel = element("dialog", "ep-dialog ep-consent-dialog");
      const header = element("header", "ep-consent-heading");
      const titleGroup = element("div", "ep-consent-title-group");
      const title = element("h2", "", config.localTitle);
      title.tabIndex = -1;
      const standardTag = element("span", "ep-consent-standard-tag");
      titleGroup.append(title, standardTag);
      const close = action("close", config.close);
      header.append(titleGroup, close);
      panel.setAttribute("aria-labelledby", identify(title));
      const content = element("div", "ep-consent-content");
      content.tabIndex = 0;
      content.setAttribute("role", "region");
      content.setAttribute("aria-label", config.title);

      // Level 1: Auto-detected Visitor-First Compliance Overview (zero debug fields, zero manual jurisdiction switcher)
      const overview = element("section", "ep-consent-overview");
      const summary = element("p", "ep-consent-intro", config.intro);
      const regionNote = element("p", "ep-consent-region-note");
      const gpcNotice = element("p", "ep-consent-gpc-note", config.gpcLabel);
      gpcNotice.hidden = true;
      const meta = element("dl", "ep-consent-meta");
      const addMeta = (term, valueNode) => {
        const pair = element("div", "ep-consent-meta-item");
        pair.append(element("dt", "", term));
        const dd = element("dd");
        if (typeof valueNode === "string") dd.textContent = valueNode;
        else dd.append(valueNode);
        pair.append(dd);
        meta.append(pair);
        return dd;
      };
      const expiresValue = element("span", "ep-consent-expiry");
      addMeta(config.retentionLabel || "Retention", expiresValue);
      if (config.policyUrl) addMeta(config.policyHeading || "Policy", policyLink());
      overview.append(summary, regionNote, gpcNotice, meta);
      content.append(overview);

      // Level 2: Hierarchical Purpose Categories (Essential baseline first, then optional groups)
      const groupsWrap = element("div", "ep-consent-groups");
      const toggles = new Map();
      const orderedCategories = ["essential", ...categories];
      for (const category of orderedCategories) {
        const entries = groups.get(category);
        if (!entries) continue;
        const section = element("section", "ep-consent-category");
        section.dataset.consentCategory = category;
        const simple = category === "preferences" && entries.every(item => item.id === "canvas-appearance");
        const head = element("div", "ep-consent-cat-head");
        const heading = element("h3");
        if (category !== "essential") {
          const { line, control } = toggle(category, simple ? config.appearanceLabel : config[category]);
          toggles.set(category, control);
          heading.append(line);
        } else {
          const line = element("div", "ep-consent-choice");
          line.append(
            element("span", "ep-consent-choice-label", config.essential),
            element("span", "ep-consent-always-on", config.alwaysOn || "Always on")
          );
          heading.append(line);
        }
        head.append(heading);
        const catInfo = config[category + "Info"];
        if (catInfo) head.append(element("p", "ep-consent-cat-desc", catInfo));
        section.append(head);

        // Level 3: Collapsible visitor-friendly disclosure of storage, provider & purpose
        const layer = element("details", "ep-consent-layer");
        const layerSummary = element("summary", "ep-consent-layer-summary", `${config.detailsToggle || config.storageLabel} (${entries.length})`);
        layer.append(layerSummary);
        const itemsList = element("div", "ep-consent-items");
        for (const entry of entries) {
          const item = element("div", "ep-consent-disclosure");
          if (!simple && entry.title) item.append(element("strong", "ep-consent-item-title", entry.title));
          const dl = element("dl", "ep-consent-item-dl");
          const addRow = (k, v) => {
            if (!v) return null;
            const row = element("div", "ep-consent-item-row");
            const dd = element("dd", "", v);
            row.append(element("dt", "", k), dd);
            dl.append(row);
            return dd;
          };
          const provider = entry.provider === config.siteId || entry.provider === location.hostname ? config.firstParty : entry.provider;
          addRow(config.purposeLabel || "Purpose", entry.purpose);
          addRow(config.providerLabel || "Provider", provider);
          addRow(config.storageLabel || "Storage", entry.storage);
          item.append(dl);
          itemsList.append(item);
        }
        layer.append(itemsList);
        section.append(layer);
        groupsWrap.append(section);
      }
      content.append(groupsWrap);

      const status = element("p", "ep-consent-status");
      status.setAttribute("role", "status");
      status.hidden = true;
      const buttons = element("div", "ep-consent-actions");
      const clear = action("reset", config.reset);
      buttons.append(clear);
      if (config.noticeOnly) buttons.append(action("accept", config.done));
      else {
        const primaryGroup = element("div", "ep-consent-primary-actions");
        primaryGroup.append(
          action("reject", config.rejectAll),
          action("accept", config.acceptAll),
          action("save", config.save)
        );
        buttons.append(primaryGroup);
      }
      panel.append(header, content, status, buttons);
      refreshPanel = () => {
        const values = effective();
        const region = currentJurisdiction();
        standardTag.textContent = region.law;
        regionNote.textContent = region.note || "";
        regionNote.hidden = !region.note;
        gpcNotice.hidden = !gpc;
        for (const [name, control] of toggles) {
          control.disabled = blocked && restricted.has(name);
          control.setAttribute("aria-checked", String(Boolean(values[name])));
        }
        expiresValue.textContent = record ? config.expiresLabel + " " + new Date(record.expiresAt).toLocaleDateString(document.documentElement.lang || undefined) : config.retention;
      };
      refreshPanel();
      active = scope.dialog(panel, { opener, focus: title, close: () => {
        active = refreshPanel = null;
        if (!scope.signal.aborted && !record && banner?.contains(opener)) {
          notice(true);
          opener.focus({ preventScroll:true });
        }
      } });
      active.listen(close, "click", active.dispose);
      active.listen(buttons, "click", event => {
        const button = event.target.closest("button");
        if (!button) return;
        switch (button.dataset.consentAction) {
          case "reset":
            if (button.dataset.confirm) reset();
            else {
              button.textContent = config.resetConfirm;
              button.dataset.confirm = "true";
              active.listen(button, "blur", () => { delete button.dataset.confirm; button.textContent = config.reset; }, { once: true });
            }
            break;
          case "save": save(Object.fromEntries([...toggles].map(([name, control]) => [name, control.getAttribute("aria-checked") === "true"]))); break;
          case "reject": save(all(false)); break;
          case "accept": save(all(true)); break;
        }
      });
    }

    listen(document, "click", event => {
      const trigger = event.target.closest?.("[data-privacy-settings], [data-consent-open]");
      if (!trigger || trigger.disabled) return;
      event.preventDefault();
      open(trigger);
    });
    listen(window, "edgepress:privacy-settings", () => open());
    listen(window, "storage", e => { if (e.key == null || e.key === key || e.key === optKey) restore(); });
    listen(window, "pageshow", e => { if (e.persisted) restore(); });
    listen(document, "visibilitychange", () => {
      if (!document.hidden && ((navigator.globalPrivacyControl === true) !== gpc || record?.expiresAt <= Date.now())) restore();
    });
    window.EdgePressConsent = Object.freeze({ open: () => open(), close: () => active?.dispose(), getState: state, getJurisdiction: currentJurisdiction, canRememberAppearance });
    detectGeoFromEdge();
    restore();
    return () => {
      delete window.EdgePressConsent;
      for (const script of scripts.values()) script.remove();
    };
  });
})();
