(() => {
  const languageOf = (input) => {
    const value = String(input || "").trim().toLowerCase().replace(/_/g, "-");
    return /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/.test(value) && value !== "x-default" ? value : "";
  };
  const localeClass = (tag) => {
    const parts = tag.split("-");
    if (parts.includes("hant")) return "hant";
    if (parts.includes("hans")) return "hans";
    if (parts.some((part) => ["tw", "hk", "mo"].includes(part))) return "hant";
    return "hans";
  };
  const available = new Map();
  for (const link of document.querySelectorAll('link[rel="alternate"][hreflang], a.ep-language-switch-link[hreflang]')) {
    const language = languageOf(link.getAttribute("hreflang"));
    if (!language) continue;
    try {
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin && !available.has(language)) available.set(language, url);
    } catch {}
  }

  function availableLanguage(input) {
    const tag = languageOf(input);
    if (!tag) return "";
    if (available.has(tag)) return tag;
    const [base, ...parts] = tag.split("-");
    if (base === "zh") {
      const kind = localeClass(tag);
      const region = parts.find((part) => ["tw", "hk", "mo", "cn", "sg", "my"].includes(part));
      const defaults = kind === "hant"
        ? ["zh-tw", "zh-hk", "zh-mo", "zh-hant"]
        : ["zh-cn", "zh-sg", "zh-my", "zh-hans"];
      const nearby = region && localeClass("zh-" + region) === kind ? ["zh-" + region] : [];
      return [...nearby, ...defaults, ...[...available.keys()].filter((lang) => lang.startsWith("zh-") && localeClass(lang) === kind), "zh"]
        .find((lang) => available.has(lang)) || "";
    }
    if (available.has(base)) return base;
    return [...available.keys()].find((lang) => lang.startsWith(base + "-")) || "";
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest?.("a.ep-language-switch-link[hreflang]");
    if (!link) return;
    const chosen = languageOf(link.hreflang);
    if (!available.has(chosen)) return;
    try { sessionStorage.setItem("ep-language-choice", chosen); } catch {}
  });

  const current = new URL(window.location.href);
  if (current.pathname !== "/" && current.pathname !== "/index.html") return;
  let manual = "";
  try { manual = availableLanguage(sessionStorage.getItem("ep-language-choice")); } catch {}
  const detected = document.documentElement.dataset.epDetectLanguage !== "false" && [...(navigator.languages || []), navigator.language].map(availableLanguage).find(Boolean);
  const target = available.get(manual || detected);
  if (!target || target.pathname === current.pathname ||
      (target.pathname === "/" && current.pathname === "/index.html") ||
      (target.pathname === "/index.html" && current.pathname === "/")) return;
  const redirect = new URL(target.href);
  if (current.search) redirect.search = current.search;
  if (current.hash) redirect.hash = current.hash;
  window.location.replace(redirect.pathname + redirect.search + redirect.hash);
})();
