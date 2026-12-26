const copy = {
  en: { title: "Open this website?", body: "This link opens in a new tab.", destination: "Destination", stay: "Stay here", open: "Open website" },
  "zh-cn": { title: "打开这个网站？", body: "链接将在新标签页打开。", destination: "目标网站", stay: "留在本站", open: "打开网站" },
  "zh-sg": { title: "打开这个网站？", body: "链接将在新标签页打开。", destination: "目标网站", stay: "留在本站", open: "打开网站" },
  "zh-tw": { title: "開啟這個網站？", body: "連結將在新分頁開啟。", destination: "目標網站", stay: "留在本站", open: "開啟網站" }
};

const language = document.documentElement.lang.toLowerCase();
const text = copy[language] || (language.startsWith("zh") ? copy["zh-cn"] : copy.en);
const element = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
};

const layer = element("div", "external-confirm-layer");
layer.hidden = true;
const panel = element("section", "external-confirm-panel");
panel.setAttribute("role", "dialog");
panel.setAttribute("aria-modal", "true");
panel.setAttribute("aria-labelledby", "external-confirm-title");
panel.setAttribute("aria-describedby", "external-confirm-description");
const title = element("h2", "external-confirm-title", text.title);
title.id = "external-confirm-title";
const description = element("p", "external-confirm-description", text.body);
description.id = "external-confirm-description";
const destinationLabel = element("span", "external-confirm-destination-label", text.destination);
const destination = element("strong", "external-confirm-destination");
const controls = element("div", "external-confirm-controls");
const stay = element("button", "external-confirm-button external-confirm-button--stay", text.stay);
stay.type = "button";
const open = element("button", "external-confirm-button external-confirm-button--open", text.open);
open.type = "button";
controls.append(stay, open);
panel.append(title, description, destinationLabel, destination, controls);
layer.append(panel);
document.body.append(layer);

let sourceLink;
let pendingDestination;
let inertState = [];

function close(restoreFocus = true) {
  layer.hidden = true;
  for (const [node, wasInert] of inertState) node.inert = wasInert;
  inertState = [];
  if (restoreFocus && sourceLink?.isConnected) sourceLink.focus();
  sourceLink = null;
  pendingDestination = undefined;
}

function show(link, url) {
  sourceLink = link;
  destination.textContent = url.hostname;
  pendingDestination = url.href;
  inertState = [...document.body.children]
    .filter((node) => node !== layer)
    .map((node) => [node, node.inert]);
  for (const [node] of inertState) node.inert = true;
  layer.hidden = false;
  stay.focus();
}

stay.addEventListener("click", () => close());
open.addEventListener("click", () => {
  if (!pendingDestination) return;
  window.open(pendingDestination, "_blank", "noopener,noreferrer");
  close(false);
});
layer.addEventListener("click", (event) => {
  if (event.target === layer) close();
});
document.addEventListener("keydown", (event) => {
  if (layer.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [stay, open];
  const index = focusable.indexOf(document.activeElement);
  if (event.shiftKey && index <= 0) {
    event.preventDefault();
    open.focus();
  } else if (!event.shiftKey && index === focusable.length - 1) {
    event.preventDefault();
    stay.focus();
  }
});

document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest("a[href]");
  if (!link || link.hasAttribute("download")) return;
  let url;
  try { url = new URL(link.href, window.location.href); } catch { return; }
  if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;
  if (settings.trustedOrigins?.includes(url.origin)) return;
  if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
      settings.trustedDomains?.some(pattern => {
        const value = pattern.trim().toLowerCase();
        const wildcard = value.startsWith("*.");
        const domain = wildcard ? value.slice(2) : value;
        if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) return false;
        return url.hostname === domain || (wildcard && url.hostname.endsWith("." + domain));
      })) return;
  event.preventDefault();
  show(link, url);
});
