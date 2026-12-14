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

export function renderHtmlTree(node) {
  if (node == null || typeof node === "boolean") return "";
  if (node?.[rawHtmlMarker]) return node.html;
  if (typeof node === "string" || typeof node === "number") return escapeHtml(node);
  if (Array.isArray(node)) return node.map(renderHtmlTree).join("");
  if (node.$$mdtype !== "Tag") return "";

  const name = String(node.name || "");
  if (!safeTagName.test(name)) return renderHtmlTree(node.children);
  const attributes = [];
  for (const [key, raw] of Object.entries(node.attributes || {})) {
    if (raw == null) continue;
    if (!safeAttributeName.test(key) || /^on/i.test(key)) throw new Error(`Unsafe HTML attribute: ${key}`);
    const value = String(raw);
    if (/^(?:href|src|action|formaction|poster|xlink:href)$/i.test(key) && /^\s*javascript\s*:/i.test(value)) {
      throw new Error(`Unsafe URL in HTML attribute: ${key}`);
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
