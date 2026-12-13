(() => {
  const normalize = (value) => {
    const tag = String(value || "").toLowerCase();
    if (tag === "zh-tw" || tag.startsWith("zh-tw-") || tag.includes("hant")) return "zh-tw";
    if (tag === "zh-sg" || tag.startsWith("zh-sg-") || tag.startsWith("zh-cn") || tag.includes("hans") || tag === "zh") return "zh-sg";
    if (tag === "en" || tag.startsWith("en-")) return "en";
    return tag;
  };
  const routeMap = new Map();
  for (const link of document.querySelectorAll('link[rel="alternate"][hreflang], a.ep-language-switch-link[hreflang]')) {
    const language = normalize(link.getAttribute("hreflang"));
    try {
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin) routeMap.set(language, url.pathname + url.search + url.hash);
    } catch {}
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a.ep-language-switch-link[hreflang]");
    if (!link) return;
    try { localStorage.setItem("ep-language-choice", normalize(link.hreflang)); } catch {}
  });

  if (window.location.pathname !== "/" && window.location.pathname !== "/index.html") return;
  let preference = "";
  try { preference = normalize(localStorage.getItem("ep-language-choice")); } catch {}
  const preferred = preference && routeMap.has(preference)
    ? preference
    : (navigator.languages || [navigator.language]).map(normalize).find((language) => routeMap.has(language));
  const target = preferred && routeMap.get(preferred);
  if (target && target !== window.location.pathname + window.location.search + window.location.hash) {
    if (!preference) { try { localStorage.setItem("ep-language-choice", preferred); } catch {} }
    window.location.replace(target);
  }
})();
