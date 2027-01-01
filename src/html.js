const rawHtmlMarker = Symbol("edgepress.rawHtml");

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function rawHtml(html) {
  return { [rawHtmlMarker]: true, html: String(html ?? "") };
}

const voidElements = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const safeTagName = /^[a-z][a-z0-9-]*$/i;
const safeAttributeName = /^[a-z][a-z0-9_:.-]*$/i;
const unsafeObjectKeys = new Set(["__proto__", "prototype", "constructor"]);

export function isSafeObjectKey(key) {
  return !unsafeObjectKeys.has(String(key).toLowerCase());
}

export function assertSafeObjectKeys(value, label = "JSON") {
  if (!value || typeof value !== "object") return value;
  for (const [key, child] of Object.entries(value)) {
    if (!isSafeObjectKey(key)) throw new Error(`Unsafe object key in ${label}: ${key}`);
    assertSafeObjectKeys(child, label);
  }
  return value;
}

export function parseSafeJson(source, label = "JSON") {
  return assertSafeObjectKeys(JSON.parse(source), label);
}

export function assertSafeUrl(tag, attribute, value) {
  const compact = String(value).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (!compact) return;
  if (/^[\\/]{2}/.test(compact))
    throw new Error(`Unsafe protocol-relative URL in ${attribute}`);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact)?.[1]?.toLowerCase();
  if (!scheme) return;
  const allowed = attribute.toLowerCase() === "href"
    ? new Set(["http", "https", "mailto", "tel"])
    : new Set(["http", "https"]);
  if (!allowed.has(scheme)) throw new Error(`Unsafe URL protocol in ${tag}[${attribute}]`);
}

export function renderHtmlTree(node) {
  if (node == null || typeof node === "boolean") return "";
  if (node?.[rawHtmlMarker]) return node.html;
  if (typeof node === "string" || typeof node === "number") return escapeHtml(node);
  if (Array.isArray(node)) return node.map(renderHtmlTree).join("");
  if (node.$$mdtype !== "Tag") return "";

  const name = String(node.name || "");
  if (!safeTagName.test(name)) return renderHtmlTree(node.children);
  if (/^(?:script|style|base|meta|link|embed|object)$/i.test(name)) throw new Error("Unsafe HTML element: " + name);
  const attributes = [];
  for (const [key, raw] of Object.entries(node.attributes || {})) {
    if (raw == null) continue;
    if (!safeAttributeName.test(key) || /^(?:on|srcdoc$)/i.test(key)) throw new Error(`Unsafe HTML attribute: ${key}`);
    const value = String(raw);
    if (/^(?:href|src|action|formaction|poster|xlink:href|cite|data|manifest|longdesc|usemap)$/i.test(key)) {
      assertSafeUrl(name, key, value);
    } else if (/^(?:srcset|imagesrcset)$/i.test(key)) {
      for (const candidate of value.split(",")) {
        const url = candidate.trim().split(/\s+/, 1)[0];
        if (url) assertSafeUrl(name, "src", url);
      }
    }
    attributes.push(`${key.toLowerCase()}="${escapeHtml(value)}"`);
  }
  const opening = `<${name}${attributes.length ? ` ${attributes.join(" ")}` : ""}>`;
  if (voidElements.has(name.toLowerCase())) return opening;
  return `${opening}${renderHtmlTree(node.children || [])}</${name}>`;
}

export function htmlTag(name, attributes = {}, children = "") {
  if (!safeTagName.test(String(name)) || ["script", "style"].includes(String(name).toLowerCase())) {
    throw new Error(`Unsafe HTML element: ${name}`);
  }
  return renderHtmlTree({
    $$mdtype: "Tag",
    name,
    attributes,
    children: [rawHtml(children)]
  });
}
