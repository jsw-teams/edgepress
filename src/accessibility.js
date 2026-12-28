const NAMED_COLORS = { black: [0, 0, 0, 1], white: [255, 255, 255, 1] };

function parseColor(input) {
  const value = String(input || "").trim().toLowerCase();
  if (NAMED_COLORS[value]) return NAMED_COLORS[value];
  if (/^#[\da-f]{3,8}$/i.test(value)) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      return [0, 1, 2].map((index) => parseInt(hex[index] + hex[index], 16)).concat(hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1);
    }
    if (hex.length === 6 || hex.length === 8) {
      return [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16)).concat(hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1);
    }
    return null;
  }
  const functionColor = value.match(/^(rgba?|hsla?)\((.*)\)$/);
  if (!functionColor) return null;
  const type = functionColor[1];
  const parts = functionColor[2].replace(/\s*\/\s*/, ",").split(/[\s,]+/).filter(Boolean);
  const alphaValue = type.endsWith("a") || parts.length === 4 ? parts.pop() : "1";
  const alpha = alphaValue.endsWith("%") ? Number.parseFloat(alphaValue) / 100 : Number.parseFloat(alphaValue);
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1 || parts.length !== 3) return null;
  if (type.startsWith("rgb")) {
    const channels = parts.map((part) => part.endsWith("%") ? Number.parseFloat(part) * 2.55 : Number.parseFloat(part));
    return channels.every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255) ? [...channels, alpha] : null;
  }
  const h = ((Number.parseFloat(parts[0]) % 360) + 360) % 360 / 360;
  const s = Number.parseFloat(parts[1].replace("%", "")) / (parts[1].endsWith("%") ? 100 : 1);
  const l = Number.parseFloat(parts[2].replace("%", "")) / (parts[2].endsWith("%") ? 100 : 1);
  if (![h, s, l].every(Number.isFinite) || s < 0 || s > 1 || l < 0 || l > 1) return null;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs((h * 6) % 2 - 1));
  const m = l - chroma / 2;
  const rgb = h < 1 / 6 ? [chroma, x, 0] : h < 2 / 6 ? [x, chroma, 0] : h < 3 / 6 ? [0, chroma, x] : h < 4 / 6 ? [0, x, chroma] : h < 5 / 6 ? [x, 0, chroma] : [chroma, 0, x];
  return [...rgb.map((channel) => (channel + m) * 255), alpha];
}

function composite(foreground, background) {
  const alpha = foreground[3];
  return [0, 1, 2].map((index) => foreground[index] * alpha + background[index] * (1 - alpha)).concat(1);
}

function luminance(color) {
  const channels = color.slice(0, 3).map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const a = luminance(composite(first, second));
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function validateDesignTokens(tokens = {}, siteName = "site") {
  const value = (name, fallback) => tokens[name] ?? fallback;
  const surfaces = [
    ["--ep-color-canvas", value("--ep-color-canvas", "#ffffff")],
    ["--ep-color-surface", value("--ep-color-surface", "#ffffff")]
  ];
  const textTokens = [
    ["--ep-color-text", value("--ep-color-text", "#202420")],
    ["--ep-color-muted", value("--ep-color-muted", "#555555")],
    ["--ep-color-brand", value("--ep-color-brand", "#315f4a")],
    ["--ep-color-brand-hover", value("--ep-color-brand-hover", value("--ep-color-brand", "#315f4a"))],
    ["--ep-color-accent", value("--ep-color-accent", "#7a3f20")]
  ];
  const onBrand = value("--ep-color-on-brand", "#fffefa");
  const codeSurface = value("--ep-color-code-surface", "#1e2622");
  const codeHeader = value("--ep-color-code-header", codeSurface);
  const codeTextTokens = [
    ["--ep-color-code-text", value("--ep-color-code-text", "#ffffff")],
    ["--ep-color-code-muted", value("--ep-color-code-muted", "#d0d0d0")]
  ];
  const focus = value("--ep-color-focus", value("--ep-color-brand", "#315f4a"));
  const failures = [];
  const check = (foregroundName, foregroundValue, backgroundName, backgroundValue, minimum) => {
    const foreground = parseColor(foregroundValue);
    const background = parseColor(backgroundValue);
    if (!foreground || !background) {
      failures.push(`${foregroundName} and ${backgroundName} must use a solid hex, rgb(), or hsl() color so contrast can be checked`);
      return;
    }
    const ratio = contrast(foreground, background);
    if (ratio < minimum) failures.push(`${foregroundName} on ${backgroundName} is ${ratio.toFixed(2)}:1; requires ${minimum}:1`);
  };
  for (const [foregroundName, foregroundValue] of textTokens) {
    for (const [backgroundName, backgroundValue] of surfaces) check(foregroundName, foregroundValue, backgroundName, backgroundValue, 5);
  }
  check("--ep-color-on-brand", onBrand, "--ep-color-brand", value("--ep-color-brand", "#315f4a"), 4.5);
  check("--ep-color-on-brand", onBrand, "--ep-color-brand-hover", value("--ep-color-brand-hover", value("--ep-color-brand", "#315f4a")), 4.5);
  for (const [foregroundName, foregroundValue] of codeTextTokens) {
    check(foregroundName, foregroundValue, "--ep-color-code-surface", codeSurface, 4.5);
    check(foregroundName, foregroundValue, "--ep-color-code-header", codeHeader, 4.5);
  }
  for (const [backgroundName, backgroundValue] of surfaces) check("--ep-color-focus", focus, backgroundName, backgroundValue, 3);
  if (failures.length) throw new Error(`Accessibility color tokens failed for ${siteName}:\n- ${failures.join("\n- ")}`);
}

function attribute(attributes, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = attributes.match(new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function textContent(markup) {
  return String(markup || "")
    .replace(/<img\b([^>]*)>/gi, (_, attributes) => attribute(attributes, "alt") || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&(?:[a-z]+|#\d+|#x[\da-f]+);/gi, "x")
    .trim();
}

function hasAccessibleName(attributes, inner = "", source = "") {
  const label = attribute(attributes, "aria-label");
  if (label && label.trim()) return true;
  const labelledBy = attribute(attributes, "aria-labelledby");
  if (labelledBy) {
    const names = new Set(labelledBy.trim().split(/\s+/).filter(Boolean));
    for (const match of source.matchAll(/<([a-z][a-z0-9:-]*)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
      if (names.has(attribute(match[2], "id")) && textContent(match[3])) return true;
    }
  }
  return Boolean(textContent(inner));
}

function hasExplicitControlLabel(attributes, source, matchIndex, elementHtml, labelledIds) {
  if (hasAccessibleName(attributes, elementHtml, source)) return true;
  const id = attribute(attributes, "id");
  if (id && labelledIds.has(id)) return true;
  const before = source.slice(0, matchIndex);
  const openingLabel = before.lastIndexOf("<label");
  const closingLabel = before.lastIndexOf("</label>");
  if (openingLabel > closingLabel) {
    const tail = source.slice(matchIndex + elementHtml.length);
    if (tail.search(/<\/label\s*>/i) !== -1) return Boolean(textContent(source.slice(openingLabel, matchIndex)) || textContent(tail.slice(0, tail.search(/<\/label\s*>/i))));
  }
  return false;
}

export function assertAccessibleHtml(html, route = "/") {
  const source = String(html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
  const failures = [];
  const htmlAttributes = source.match(/<html\b([^>]*)>/i)?.[1] || "";
  if (!attribute(htmlAttributes, "lang")?.trim()) failures.push("<html> needs a non-empty lang attribute");
  const mainMatches = [...source.matchAll(/<main\b([^>]*)>/gi)];
  const mainCount = mainMatches.length;
  if (mainCount !== 1) failures.push(`expected one main landmark, found ${mainCount}`);
  const mainId = mainMatches.length === 1 ? attribute(mainMatches[0][1], "id") : "";
  if (!mainId) failures.push("the main landmark needs a stable id");
  const h1Count = [...source.matchAll(/<h1\b/gi)].length;
  if (h1Count < 1) failures.push("the page needs a page-level h1");
  const labelledIds = new Set([...source.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label\s*>/gi)]
    .filter((match) => textContent(match[2]))
    .map((match) => attribute(match[1], "for"))
    .filter(Boolean));

  for (const match of source.matchAll(/<img\b([^>]*)>/gi)) {
    if (attribute(match[1], "alt") === null) failures.push("an image is missing its alt attribute");
  }
  if (/<svg\b/i.test(source)) failures.push("inline SVG elements are not supported; use the Tabler icon font or a raster image asset");
  for (const tag of ["a", "button"]) {
    for (const match of source.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))) {
      if (!hasAccessibleName(match[1], match[2], source)) {
        const excerpt = source.slice(Math.max(0, match.index - 96), Math.min(source.length, match.index + match[0].length + 96)).replace(/\s+/g, " ").slice(0, 280);
        failures.push(`an unnamed <${tag}> control was found near: ${excerpt}`);
      }
    }
  }
  for (const match of source.matchAll(/<([a-z][a-z0-9:-]*)\b([^>]*)\brole\s*=\s*(["'])img\3([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    const attributes = `${match[2]} ${match[4]}`;
    if (!hasAccessibleName(attributes, match[5], source)) failures.push("an image role has no accessible name");
  }
  for (const match of source.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    const attributes = match[2];
    if (String(attribute(attributes, "type") || "").toLowerCase() === "hidden") continue;
    if (!hasExplicitControlLabel(attributes, source, match.index, match[0], labelledIds)) failures.push("a form control has no associated label or accessible name");
  }
  for (const match of source.matchAll(/<iframe\b([^>]*)>/gi)) {
    if (!attribute(match[1], "title")?.trim()) failures.push("an iframe needs a non-empty title");
  }
  for (const match of source.matchAll(/<iframe\b([^>]*)>/gi)) {
    if (!attribute(match[1], "title")?.trim() && !hasAccessibleName(match[1], "", source)) failures.push("an iframe is missing a title or accessible name");
  }
  for (const tag of ["video", "audio"]) {
    for (const match of source.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))) {
      const attributes = match[1];
      if (String(attribute(attributes, "aria-hidden") || "").toLowerCase() === "true") continue;
      if (!hasAccessibleName(attributes, match[2], source)) failures.push(`a <${tag}> is missing an accessible name`);
      if (!/\bcontrols(?:\s|=|$)/i.test(attributes)) failures.push(`a <${tag}> has no keyboard-operable controls`);
    }
  }
  for (const match of source.matchAll(/<nav\b([^>]*)>([\s\S]*?)<\/nav\s*>/gi)) {
    if (!hasAccessibleName(match[1], match[2], source)) failures.push("a navigation landmark has no accessible name");
  }
  for (const match of source.matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table\s*>/gi)) {
    const headers = [...match[2].matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th\s*>/gi)];
    if (!headers.length) failures.push("a data table has no header cells");
    for (const header of headers) {
      const scope = String(attribute(header[1], "scope") || "").toLowerCase();
      if (!["row", "col", "rowgroup", "colgroup"].includes(scope)) failures.push("a table header needs a valid scope attribute");
      if (!textContent(header[2])) failures.push("a table header cell has no text");
    }
  }
  for (const match of source.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details\s*>/gi)) {
    const summary = match[1].match(/<summary\b([^>]*)>([\s\S]*?)<\/summary\s*>/i);
    if (!summary || !hasAccessibleName(summary[1], summary[2], source)) failures.push("a disclosure control needs a named summary");
  }
  for (const match of source.matchAll(/<dialog\b([^>]*)>/gi)) {
    if (String(attribute(match[1], "open") || "").toLowerCase() === "false") continue;
    if (!hasAccessibleName(match[1], "", source)) failures.push("an open dialog needs an accessible name");
  }
  if (failures.length) throw new Error(`Accessibility check failed for ${route}:\n- ${[...new Set(failures)].join("\n- ")}`);
}
