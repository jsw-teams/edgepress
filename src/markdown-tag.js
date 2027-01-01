import { isSafeObjectKey, parseSafeJson } from "./html.js";
import { MarkdownNode, markdownError } from "./markdown-node.js";

// A terminator inside a quoted string is data, including in JSON arrays.
export function componentEnd(line,start) {
  let quote = "";
  for (let i=start+2;i<line.length;i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) {
        if (quote === "'" && line[i+1] === "'") i++;
        else quote = "";
      }
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "%" && line[i+1] === "}") return i+2;
    else if (c === "\n" || c === "{" && line[i+1] === "%") break;
  }
  return -1;
}

function parseValue(value) {
  const source = String(value);
  if ((source.startsWith("[") && source.endsWith("]")) || (source.startsWith("{") && source.endsWith("}"))) {
    try { return parseSafeJson(source, "Markdown component attributes"); } catch { throw new Error("Array and object component attributes must use safe JSON syntax."); }
  }
  if (source.startsWith('"') && source.endsWith('"')) {
    try { return parseSafeJson(source, "Markdown component attributes"); } catch { throw new Error("Invalid quoted component attribute."); }
  }
  if (source.startsWith("'") && source.endsWith("'")) return source.slice(1, -1).replace(/''/g, "'");
  if (/^(?:true|false)$/i.test(source)) return source.toLowerCase() === "true";
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(source)) return Number(source);
  return source;
}

function parseAttributes(source, location) {
  const attributes = Object.create(null);
  let cursor = 0;
  while (cursor < source.length) {
    while (/\s/.test(source[cursor] || "")) cursor++;
    if (cursor >= source.length) break;
    const keyMatch = /^[A-Za-z][A-Za-z0-9_-]*/.exec(source.slice(cursor));
    if (!keyMatch) throw markdownError({ location }, "Invalid component attribute syntax.");
    const key = keyMatch[0];
    if (!isSafeObjectKey(key)) throw markdownError({ location }, `Invalid attribute key "${key}".`);
    cursor += key.length;
    while (/\s/.test(source[cursor] || "")) cursor++;
    if (source[cursor] !== "=") throw markdownError({ location }, `Attribute "${key}" needs a value.`);
    cursor++;
    while (/\s/.test(source[cursor] || "")) cursor++;
    const quote = source[cursor];
    let raw;
    if (quote === '"' || quote === "'") {
      const start = cursor++;
      let escaped = false;
      while (cursor < source.length) {
        const char = source[cursor++];
        if (escaped) { escaped = false; continue; }
        if (char === "\\" && quote === '"') { escaped = true; continue; }
        if (quote === "'" && char === quote && source[cursor] === quote) { cursor++; continue; }
        if (char === quote) break;
      }
      if (cursor === start+1 || source[cursor - 1] !== quote) throw markdownError({ location }, `Unclosed value for "${key}".`);
      raw = source.slice(start, cursor);
    } else if (quote === "[" || quote === "{") {
      const open = quote, close = quote === "[" ? "]" : "}";
      const start = cursor++;
      let depth = 1, inStr = false, esc = false;
      while (cursor < source.length && depth > 0) {
        const ch = source[cursor++];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === "\\") esc = true;
          else if (ch === '"') inStr = false;
        } else {
          if (ch === '"') inStr = true;
          else if (ch === open) depth++;
          else if (ch === close) depth--;
        }
      }
      if (depth !== 0) throw markdownError({ location }, `Unclosed structured value for "${key}".`);
      raw = source.slice(start, cursor);
    } else {
      const valueMatch = /^[^\s]+/.exec(source.slice(cursor));
      if (!valueMatch) throw markdownError({ location }, `Attribute "${key}" needs a value.`);
      raw = valueMatch[0];
      cursor += raw.length;
    }
    if (Object.hasOwn(attributes, key)) throw markdownError({ location }, `Duplicate attribute "${key}".`);
    if (cursor < source.length && !/\s/.test(source[cursor])) throw markdownError({ location }, "Component attributes must be separated by whitespace.");
    try { attributes[key] = parseValue(raw); }
    catch (error) { throw markdownError({ location }, error.message); }
  }
  return attributes;
}

export function parseComponent(line, lineNumber, file) {
  line = line.trim();
  if (!line.startsWith("{%") || componentEnd(line,0) !== line.length) return null;
  const match = /^\{%\s*(\/)?([a-z][a-z0-9-]*)([\s\S]*)%\}$/i.exec(line);
  if (!match) return null;
  const [, closingMark, name, rawTail] = match;
  const location = { line: lineNumber, file };
  if (closingMark && rawTail.trim()) throw markdownError({location}, "Closing components cannot have attributes.");
  if (closingMark) return { closing: name, location };
  let tail = rawTail.trim();
  const selfClosing = /\/$/.test(tail);
  if (selfClosing) tail = tail.slice(0, -1).trimEnd();
  const node = new MarkdownNode("tag", parseAttributes(tail, location), [], location);
  node.tag = name;
  node.selfClosing = selfClosing;
  return { node, location };
}
