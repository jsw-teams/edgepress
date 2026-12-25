const copy = {
  en: { eyebrow: "EXTERNAL SITE", title: "Open this website?", body: "You are leaving this page. The destination opens in a new tab and is managed by its own operator.", destination: "Destination", stay: "Stay here", open: "Open website" },
  "zh-cn": { eyebrow: "外部网站", title: "打开这个网站？", body: "你将离开当前页面。目标网站会在新标签页打开，并由其运营方管理。", destination: "目标网站", stay: "留在本站", open: "打开网站" },
  "zh-sg": { eyebrow: "外部网站", title: "打开这个网站？", body: "你将离开当前页面。目标网站会在新标签页打开，并由其运营方管理。", destination: "目标网站", stay: "留在本站", open: "打开网站" },
  "zh-tw": { eyebrow: "外部網站", title: "開啟這個網站？", body: "你即將離開目前頁面。目標網站會在新分頁開啟，並由其營運方管理。", destination: "目標網站", stay: "留在本站", open: "開啟網站" }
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
const eyebrow = element("p", "external-confirm-eyebrow", text.eyebrow);
const title = element("h2", "external-confirm-title", text.title);
title.id = "external-confirm-title";
const description = element("p", "external-confirm-description", text.body);
description.id = "external-confirm-description";
const destinationLabel = element("span", "external-confirm-destination-label", text.destination);
const destination = element("strong", "external-confirm-destination");
const controls = element("div", "external-confirm-controls");
const stay = element("button", "external-confirm-button external-confirm-button--stay", text.stay);
stay.type = "button";
const open = element("a", "external-confirm-button external-confirm-button--open", text.open);
open.target = "_blank";
open.rel = "noopener noreferrer";
controls.append(stay, open);
panel.append(eyebrow, title, description, destinationLabel, destination, controls);
layer.append(panel);
document.body.append(layer);

let sourceLink;
let inertState = [];

function close(restoreFocus = true) {
  layer.hidden = true;
  for (const [node, wasInert] of inertState) node.inert = wasInert;
  inertState = [];
  if (restoreFocus && sourceLink?.isConnected) sourceLink.focus();
  sourceLink = null;
}

function show(link, url) {
  sourceLink = link;
  destination.textContent = url.hostname;
  open.href = url.href;
  inertState = [...document.body.children]
    .filter((node) => node !== layer)
    .map((node) => [node, node.inert]);
  for (const [node] of inertState) node.inert = true;
  layer.hidden = false;
  stay.focus();
}

stay.addEventListener("click", () => close());
open.addEventListener("click", () => close(false));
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
  if (!link || link === open || link.hasAttribute("download")) return;
  let url;
  try { url = new URL(link.href, window.location.href); } catch { return; }
  if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;
  if (settings.trustedOrigins?.includes(url.origin)) return;
  event.preventDefault();
  show(link, url);
});
