(() => {
  const nodes = new Set();
  const data = Object.create(null);
  const SAFE_NAME = /^[A-Za-z0-9_-]{1,80}$/;
  const SAFE_STYLE = /^(?:--[A-Za-z0-9_-]+|[A-Za-z][A-Za-z0-9-]*)$/;
  const SAFE_URL = /^(?:https?:\/\/|mailto:|tel:|\/|\.\/|\.\.\/|#)/i;

  function pathParts(path) {
    const parts = String(path || "").split(".");
    return parts.length && parts.length <= 12 && parts.every((part) => SAFE_NAME.test(part) && !["__proto__", "constructor", "prototype"].includes(part)) ? parts : [];
  }

  function read(path) {
    const parts = pathParts(path);
    if (!parts.length) return undefined;
    let value = data;
    for (const part of parts) {
      if (value === null || typeof value !== "object" || !Object.hasOwn(value, part)) return undefined;
      value = value[part];
    }
    return value;
  }

  function write(path, value) {
    const parts = pathParts(path);
    if (!parts.length) throw new TypeError("Invalid EdgePress data path");
    let parent = data;
    for (const part of parts.slice(0, -1)) {
      if (!parent[part] || typeof parent[part] !== "object" || Array.isArray(parent[part])) parent[part] = Object.create(null);
      parent = parent[part];
    }
    parent[parts.at(-1)] = value;
  }

  function readBindings(node) {
    try {
      const value = JSON.parse(node.getAttribute("data-ep-bindings") || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }

  function format(value, binding) {
    if (value === null || value === undefined) return "";
    let result = value;
    const mode = binding?.format;
    if (mode === "number") result = Number(value).toLocaleString(document.documentElement.lang || undefined);
    else if (mode === "integer") result = Math.round(Number(value)).toLocaleString(document.documentElement.lang || undefined);
    else if (mode === "percent") result = `${Math.round(Number(value) * (Number(binding.scale) || 100))}%`;
    else if (mode === "uppercase") result = String(value).toLocaleUpperCase(document.documentElement.lang || undefined);
    else if (mode === "lowercase") result = String(value).toLocaleLowerCase(document.documentElement.lang || undefined);
    return `${binding?.prefix || ""}${String(result)}${binding?.suffix || ""}`;
  }

  function apply(node) {
    const bindings = readBindings(node);
    for (const [target, input] of Object.entries(bindings)) {
      const binding = typeof input === "string" ? { path: input } : input;
      if (!binding || typeof binding.path !== "string") continue;
      const value = read(binding.path);
      if (value === undefined) continue;
      const rendered = format(value, binding);
      if (target === "text") node.textContent = rendered;
      else if (target === "value" && "value" in node) node.value = rendered;
      else if (target === "checked" && "checked" in node) node.checked = Boolean(value);
      else if (target === "hidden") node.hidden = Boolean(value);
      else if (target.startsWith("attr:")) {
        const name = target.slice(5).toLowerCase();
        if (!/^(?:aria-[a-z-]+|data-[a-z0-9_-]+|title|alt|placeholder|href|src)$/.test(name)) continue;
        if (["href", "src"].includes(name) && rendered && !SAFE_URL.test(rendered)) continue;
        node.setAttribute(name, rendered);
      } else if (target.startsWith("style:")) {
        const name = target.slice(6);
        if (SAFE_STYLE.test(name) && !/(?:url\s*\(|expression\s*\(|javascript:|[<>;{}])/i.test(rendered)) node.style.setProperty(name, rendered);
      }
    }
  }

  function discover(root = document) {
    if (root instanceof Element && root.hasAttribute("data-ep-bindings")) nodes.add(root);
    root.querySelectorAll?.("[data-ep-bindings]").forEach((node) => nodes.add(node));
    for (const node of nodes) apply(node);
  }

  function set(path, value) {
    write(path, value);
    for (const node of nodes) apply(node);
    document.dispatchEvent(new CustomEvent("ep:datachange", { detail: { path: String(path), value } }));
  }

  window.EdgePressData = Object.freeze({ get: read, set, update(values) {
    if (!values || typeof values !== "object" || Array.isArray(values)) throw new TypeError("Data updates must be an object");
    for (const [key, value] of Object.entries(values)) set(key, value);
  } });

  discover();
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) discover(node);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("pagehide", () => { observer.disconnect(); nodes.clear(); }, { once: true });
})();
