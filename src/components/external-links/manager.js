window.EdgePress.register("externalLinks", "body", (root, scope) => {
  const { element, identify } = scope;
  const [heading, info, urlLabel, cancel, proceed] = scope.messages({
    en: ["Leaving this site", "You are about to open an external address in a new tab.", "Destination URL", "Stay here", "Continue"],
    "zh-CN": ["即将离开本站", "你正在打开站外链接，请确认目标网址安全后再继续访问。", "目标网址", "留在本站", "继续访问"],
    "zh-TW": ["即將離開本站", "你正在開啟站外連結，請確認目標網址安全後再繼續造訪。", "目標網址", "留在本站", "繼續造訪"],
    ja: ["外部サイトへ移動します", "新しいタブで外部 URL を開きます。移動先を確認してください。", "移動先 URL", "キャンセル", "移動する"]
  });
  const normalizeHost = (host) => String(host || "").trim().toLowerCase().replace(/\.$/, "");
  const currentHost = normalizeHost(location.hostname);
  const trustedOrigins = new Set(settings.trustedOrigins || []);
  const selfHosts = new Set([currentHost, ...(settings.siteHosts || []).map(normalizeHost)].filter(Boolean));
  if (currentHost.startsWith("www.")) selfHosts.add(currentHost.slice(4));
  else if (currentHost.split(".").length === 2) selfHosts.add("www." + currentHost);
  const domains = (settings.trustedDomains || []).map(item => String(item || "").trim().toLowerCase().replace(/\.$/, ""));

  function matchesDomain(hostname, pattern) {
    if (!pattern) return false;
    const wildcard = pattern.startsWith("*.") || pattern.startsWith(".");
    const domain = pattern.startsWith("*.") ? pattern.slice(2) : pattern.startsWith(".") ? pattern.slice(1) : pattern;
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) return false;
    return hostname === domain || (wildcard && hostname.endsWith("." + domain));
  }

  function allowed(url) {
    if (url.username || url.password) return false;
    const targetHost = normalizeHost(url.hostname);
    if (url.origin === location.origin || selfHosts.has(targetHost) || trustedOrigins.has(url.origin)) return true;
    if (url.protocol !== "https:" || url.port) return false;
    return domains.some(pattern => matchesDomain(targetHost, pattern));
  }

  scope.listen(document, "click", e => {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    const link = e.target.closest?.("a[href]");
    if (!link || link.hasAttribute("download") || link.closest(".external-confirm-panel")) return;
    const rawHref = link.getAttribute("href") || "";
    if (!rawHref || rawHref.startsWith("#") || /^(?:mailto:|tel:|javascript:)/i.test(rawHref)) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (!/^https?:$/.test(url.protocol) || allowed(url)) return;
    e.preventDefault();
    const panel = element("dialog", "ep-dialog external-confirm-panel");
    const title = element("h2", "external-confirm-title", heading);
    const description = element("p", "external-confirm-description", info);
    const box = element("div", "external-confirm-url-box");
    const label = element("span", "external-confirm-url-label", urlLabel);
    const destination = element("bdi", "external-confirm-destination", url.href);
    destination.dir = "ltr";
    box.append(label, destination);
    panel.setAttribute("aria-labelledby", identify(title));
    panel.setAttribute("aria-describedby", identify(description) + " " + identify(destination));
    const controls = element("div", "external-confirm-controls");
    const stay = element("button", "external-confirm-button external-confirm-button--stay", cancel);
    const open = element("a", "external-confirm-button external-confirm-button--open", proceed);
    if (settings.newTab !== false) open.target = "_blank";
    open.rel = "noopener noreferrer";
    open.href = url.href;
    controls.append(stay, open);
    panel.append(title, description, box, controls);
    const modal = scope.dialog(panel, { opener: link, focus: stay });
    modal.listen(stay, "click", modal.dispose);
    modal.listen(open, "click", () => setTimeout(modal.dispose, 0));
  });
});
