window.EdgePress.register("externalLinks", "body", (root, scope) => {
  const { element, identify } = scope;
  const [heading, info, cancel, proceed] = scope.messages({
    en: ["Visit another site?", "Opens in a new tab", "Stay here", "Open site"],
    "zh-CN": ["前往外部网站？", "将在新标签页中打开", "留在本站", "继续访问"],
    "zh-TW": ["前往外部網站？", "將在新分頁開啟", "留在本站", "繼續造訪"],
    ja: ["外部サイトへ移動しますか？", "新しいタブで開きます", "キャンセル", "サイトを開く"]
  });
  const trusted = new Set(settings.trustedOrigins || []);
  const domains = (settings.trustedDomains || []).map(item => item.trim().toLowerCase());
  function allowed(url) {
    if (url.username || url.password) return false;
    if (url.origin === location.origin || trusted.has(url.origin)) return true;
    if (url.protocol !== "https:" || url.port) return false;
    return domains.some(pattern => {
      const wildcard = pattern.startsWith("*.");
      const domain = wildcard ? pattern.slice(2) : pattern;
      if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) return false;
      return url.hostname === domain || (wildcard && url.hostname.endsWith("." + domain));
    });
  }
  scope.listen(document, "click", e => {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    const link = e.target.closest?.("a[href]");
    if (!link || link.hasAttribute("download") || link.closest(".external-confirm-panel")) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (!/^https?:$/.test(url.protocol) || allowed(url)) return;
    e.preventDefault();
    const panel = element("dialog", "ep-dialog external-confirm-panel");
    const title = element("h2", "external-confirm-title", heading);
    const description = element("p", "external-confirm-description", info);
    const destination = element("bdi", "external-confirm-destination", url.origin);
    destination.dir = "ltr";
    panel.setAttribute("aria-labelledby", identify(title));
    panel.setAttribute("aria-describedby", identify(description) + " " + identify(destination));
    const controls = element("div", "external-confirm-controls");
    const stay = element("button", "external-confirm-button external-confirm-button--stay", cancel);
    const open = element("a", "external-confirm-button external-confirm-button--open", proceed);
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    open.href = url.href;
    controls.append(stay, open);
    panel.append(title, description, destination, controls);
    const modal = scope.dialog(panel, { opener: link, focus: stay });
    modal.listen(stay, "click", modal.dispose);
    modal.listen(open, "click", () => setTimeout(modal.dispose, 0));
  });
});
