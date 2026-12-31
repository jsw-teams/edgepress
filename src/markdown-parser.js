import { parseSafeJson } from "./html.js";

const tagSyntax = /^\s*\{%\s*(\/)?([a-z][a-z0-9-]*)((?:(?!%\})[\s\S])*)%\}\s*$/i;
const fenceSyntax = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const alertSyntax = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const footnoteDefSyntax = /^ {0,3}\[\^([A-Za-z0-9_-]{1,64})\]:\s*(.*)$/;

export class MarkdownNode {
  constructor(type, attributes = {}, children = [], location = {}) {
    this.type = type;
    this.attributes = attributes;
    this.children = children;
    this.location = location;
  }

  transformAttributes(config) {
    if (this.type !== "tag") return { ...this.attributes };
    const definition = config.tags[this.tag];
    if (!definition) throw markdownError(this, `Unknown component "${this.tag}".`);
    const schema = definition.attributes || {};
    for (const key of Object.keys(this.attributes)) {
      if (!Object.hasOwn(schema, key)) throw markdownError(this, `Unknown attribute "${key}" on component "${this.tag}".`);
    }
    const result = {};
    for (const [key, rule] of Object.entries(schema)) {
      let value = this.attributes[key];
      if (value === undefined && Object.hasOwn(rule, "default")) value = rule.default;
      if (value === undefined) {
        if (rule.required) throw markdownError(this, `Component "${this.tag}" requires attribute "${key}".`);
        continue;
      }
      const expected = rule.type === Number ? "number" : rule.type === Boolean ? "boolean" : rule.type === Array ? "array" : rule.type === Object ? "object" : "string";
      const matchesType = expected === "array" ? Array.isArray(value) : expected === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === expected;
      if (!matchesType) throw markdownError(this, `Attribute "${key}" on component "${this.tag}" must be ${expected}.`);
      if (Array.isArray(rule.matches) && !rule.matches.includes(value)) throw markdownError(this, `Invalid value for "${key}" on component "${this.tag}".`);
      if (rule.matches instanceof RegExp && !rule.matches.test(String(value))) throw markdownError(this, `Invalid value for "${key}" on component "${this.tag}".`);
      if (typeof rule.validate === "function") {
        const findings = rule.validate(value);
        if (findings?.length) throw markdownError(this, findings[0].message || `Invalid value for "${key}".`);
      }
      result[key] = value;
    }
    return result;
  }

  transformChildren(config) {
    return this.children.map((child) => child?.transform ? child.transform(config) : child);
  }

  transform(config) {
    if (this.type === "tag") {
      const definition = config.tags[this.tag];
      if (!definition) throw markdownError(this, `Unknown component "${this.tag}".`);
      if (!this.selfClosing && definition.selfClosing) throw markdownError(this, `Component "${this.tag}" must be self-closing.`);
      return definition.transform(this, config);
    }
    const definition = config.nodes[this.type];
    if (!definition) return this.transformChildren(config);
    return definition.transform(this, config);
  }
}

function markdownError(node, message) {
  return new Error(`${node.location?.file ? `${node.location.file}:` : "Markdown"}${node.location?.line ? ` line ${node.location.line}` : ""}: ${message}`);
}

export function makeTag(name, attributes = {}, children = []) {
  return { $$mdtype: "Tag", name, attributes, children };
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
  const attributes = {};
  let cursor = 0;
  while (cursor < source.length) {
    while (/\s/.test(source[cursor] || "")) cursor++;
    if (cursor >= source.length) break;
    const keyMatch = /^[A-Za-z][A-Za-z0-9_-]*/.exec(source.slice(cursor));
    if (!keyMatch) throw markdownError({ location }, "Invalid component attribute syntax.");
    const key = keyMatch[0];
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
        if (char === quote) break;
      }
      if (source[cursor - 1] !== quote) throw markdownError({ location }, `Unclosed value for "${key}".`);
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
    attributes[key] = parseValue(raw);
  }
  return attributes;
}

function parseComponent(line, lineNumber, file) {
  const match = tagSyntax.exec(line);
  if (!match) return null;
  const [, closingMark, name, rawTail] = match;
  const location = { line: lineNumber, file };
  if (closingMark) return { closing: name, location };
  let tail = rawTail.trim();
  const selfClosing = /\/$/.test(tail);
  if (selfClosing) tail = tail.slice(0, -1).trimEnd();
  const node = new MarkdownNode("tag", parseAttributes(tail, location), [], location);
  node.tag = name;
  node.selfClosing = selfClosing;
  return { node, location };
}

function parseInlineBlock(line, lineNumber, file) {
  const match = /^\s*\{%\s*([a-z][a-z0-9-]*)((?:(?!%\})[\s\S])*)%\}([\s\S]*)\{%\s*\/\1\s*%\}\s*$/i.exec(line);
  if (!match) return null;
  const component = parseComponent(`{% ${match[1]}${match[2]} %}`, lineNumber, file);
  if (!component?.node) return null;
  component.node.children = inlineNodes(match[3], lineNumber, file);
  return component.node;
}

// Match CommonMark multi-backtick code spans: `` code ` with ` ticks ``
function maskInlineCode(source, tokens, where) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    if (source[i] === "\\") {
      out += source.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (source[i] === "`") {
      let ticks = 0;
      while (source[i + ticks] === "`") ticks++;
      const openEnd = i + ticks;
      let j = openEnd;
      let found = -1;
      while (j < source.length) {
        if (source[j] === "`") {
          let closeTicks = 0;
          while (source[j + closeTicks] === "`") closeTicks++;
          if (closeTicks === ticks) { found = j; break; }
          j += closeTicks;
        } else j++;
      }
      if (found !== -1) {
        let content = source.slice(openEnd, found);
        if (content.length >= 2 && content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content)) {
          content = content.slice(1, -1);
        }
        const index = tokens.push(new MarkdownNode("inlineCode", { content }, [], where)) - 1;
        out += `\u0000EPINL${index}\u0000`;
        i = found + ticks;
        continue;
      }
      out += source.slice(i, openEnd);
      i = openEnd;
      continue;
    }
    out += source[i++];
  }
  return out;
}

// Balanced link/image scanner supporting [![alt](img.png)](https://...)
function maskBalancedLinks(source, tokens, lineNumber, file) {
  let out = "";
  let i = 0;
  const where = { line: lineNumber, file };
  while (i < source.length) {
    const isImage = source[i] === "!" && source[i + 1] === "[";
    if (isImage || source[i] === "[") {
      // Skip footnote references [^id]
      if (!isImage && source[i + 1] === "^") { out += source[i++]; continue; }
      const labelStart = isImage ? i + 2 : i + 1;
      let depth = 1, j = labelStart;
      while (j < source.length && depth > 0) {
        if (source[j] === "\\") { j += 2; continue; }
        if (source[j] === "[") depth++;
        else if (source[j] === "]") depth--;
        if (depth > 0) j++;
      }
      if (depth === 0 && source[j + 1] === "(") {
        const destStart = j + 2;
        let k = destStart, pDepth = 1, inQuote = false;
        while (k < source.length && pDepth > 0) {
          if (source[k] === "\\") { k += 2; continue; }
          if (source[k] === '"') inQuote = !inQuote;
          if (!inQuote) {
            if (source[k] === "(") pDepth++;
            else if (source[k] === ")") pDepth--;
          }
          if (pDepth > 0) k++;
        }
        if (pDepth === 0) {
          const label = source.slice(labelStart, j);
          const rawDest = source.slice(destStart, k).trim();
          const destMatch = /^([^\s"]+)(?:\s+"([^"]*)")?$/.exec(rawDest);
          if (destMatch) {
            const [, url, title] = destMatch;
            const node = isImage
              ? new MarkdownNode("image", { alt: label.replace(/\\([\\`*_{}[\]()#+\-.!|])/g, "$1"), src: url, ...(title ? { title } : {}) }, [], where)
              : new MarkdownNode("link", { href: url, ...(title ? { title } : {}) }, expandWithNested(label, tokens, lineNumber, file), where);
            const index = tokens.push(node) - 1;
            out += `\u0000EPINL${index}\u0000`;
            i = k + 1;
            continue;
          }
        }
      }
    }
    out += source[i++];
  }
  return out;
}

function inlineNodes(source, lineNumber, file) {
  const str = String(source);
  const where = { line: lineNumber, file };
  const tokens = [];

  // 1. Mask inline code spans (supporting multi-backtick)
  let masked = maskInlineCode(str, tokens, where);

  // 2. Mask backslash-escaped ASCII punctuation
  masked = masked.replace(/\\([\\`*_{}[\]()#+\-.!|~])/g, (_, ch) => {
    const index = tokens.push(new MarkdownNode("text", { content: ch }, [], where)) - 1;
    return `\u0000EPINL${index}\u0000`;
  });

  // 3. Mask paired inline components {% tag %}...{% /tag %}
  masked = masked.replace(/\{%\s*([a-z][a-z0-9-]*)((?:(?!%\})[\s\S])*)%\}([\s\S]*?)\{%\s*\/\1\s*%\}/gi, (_, name, attributes, content) => {
    const component = parseComponent(`{% ${name}${attributes} %}`, lineNumber, file);
    if (!component?.node) return _;
    component.node.children = expandWithNested(content, tokens, lineNumber, file);
    const index = tokens.push(component.node) - 1;
    return `\u0000EPINL${index}\u0000`;
  });

  // 4. Mask balanced links and images (including [![img](src)](href))
  masked = maskBalancedLinks(masked, tokens, lineNumber, file);

  // 5. Mask explicit hard breaks represented by \u0000EPBR\u0000
  if (masked.includes("\u0000EPBR\u0000")) {
    masked = masked.replace(/\u0000EPBR\u0000/g, () => {
      const index = tokens.push(new MarkdownNode("hardBreak", {}, [], where)) - 1;
      return `\u0000EPINL${index}\u0000`;
    });
  }

  // 6. Process remaining inline formatting (strong, em, del, footnotes, self-closing components)
  const pattern = /\*\*([^\s*](?:[\s\S]*?[^\s*])?)\*\*|(?<![A-Za-z0-9_])__([^\s_](?:[\s\S]*?[^\s_])?)__(?![A-Za-z0-9_])|~~([\s\S]+?)~~|\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*|(?<![A-Za-z0-9_])_([^\s_\n](?:[^_\n]*?[^\s_\n])?)_(?![A-Za-z0-9_])|\[\^([A-Za-z0-9_-]{1,64})\]|\{%\s*([a-z][a-z0-9-]*)([\s\S]*?)\/%\}/gi;
  const expandMasked = (segment) => {
    const nodes = [];
    const marker = /\u0000EPINL(\d+)\u0000/g;
    let last = 0;
    for (const m of segment.matchAll(marker)) {
      if (m.index > last) nodes.push(new MarkdownNode("text", { content: segment.slice(last, m.index) }, [], where));
      nodes.push(tokens[Number(m[1])]);
      last = m.index + m[0].length;
    }
    if (last < segment.length) nodes.push(new MarkdownNode("text", { content: segment.slice(last) }, [], where));
    return nodes;
  };

  const nodes = [];
  let last = 0;
  for (const match of masked.matchAll(pattern)) {
    if (match.index > last) nodes.push(...expandMasked(masked.slice(last, match.index)));
    let node;
    if (match[1] !== undefined || match[2] !== undefined) {
      node = new MarkdownNode("strong", {}, expandWithNested(match[1] ?? match[2], tokens, lineNumber, file), where);
    } else if (match[3] !== undefined) {
      node = new MarkdownNode("del", {}, expandWithNested(match[3], tokens, lineNumber, file), where);
    } else if (match[4] !== undefined || match[5] !== undefined) {
      node = new MarkdownNode("em", {}, expandWithNested(match[4] ?? match[5], tokens, lineNumber, file), where);
    } else if (match[6] !== undefined) {
      node = new MarkdownNode("footnoteRef", { id: match[6] }, [], where);
    } else {
      const custom = parseComponent(`{% ${match[7]}${match[8]}/%}`, lineNumber, file);
      if (!custom?.node || !custom.node.selfClosing) throw markdownError({ location: where }, "Inline components must be self-closing.");
      node = custom.node;
    }
    nodes.push(node);
    last = match.index + match[0].length;
  }
  if (last < masked.length) nodes.push(...expandMasked(masked.slice(last)));
  return nodes;
}

function expandWithNested(fragment, tokens, lineNumber, file) {
  const where = { line: lineNumber, file };
  const result = [];
  const marker = /\u0000EPINL(\d+)\u0000/g;
  let last = 0;
  for (const m of fragment.matchAll(marker)) {
    if (m.index > last) result.push(...inlineNodes(fragment.slice(last, m.index), lineNumber, file));
    result.push(tokens[Number(m[1])]);
    last = m.index + m[0].length;
  }
  if (last < fragment.length) result.push(...inlineNodes(fragment.slice(last), lineNumber, file));
  return result.length ? result : [new MarkdownNode("text", { content: "" }, [], where)];
}

function splitCells(line) {
  // Respect escaped pipes \| inside cells
  const trimmed = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") { current += "|"; i++; }
    else if (trimmed[i] === "|") { cells.push(current.trim()); current = ""; }
    else current += trimmed[i];
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlignments(separatorLine) {
  return splitCells(separatorLine).map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return null;
  });
}

function parseListBlock(lines, startIndex, firstLine, file) {
  const startMatch = /^( *)([-+*]|\d+[.)])\s+(.*)$/.exec(lines[startIndex]);
  const baseIndent = startMatch[1].length;
  const ordered = /^\d/.test(startMatch[2]);
  const startNumber = ordered ? Number.parseInt(startMatch[2], 10) : 1;
  const items = [];
  let index = startIndex;

  while (index < lines.length) {
    const m = /^( *)([-+*]|\d+[.)])\s+(.*)$/.exec(lines[index]);
    if (!m || m[1].length !== baseIndent || (/^\d/.test(m[2]) !== ordered)) break;
    const itemLine = index;
    const itemIndent = m[1].length + m[2].length + 1;
    let firstText = m[3];
    let checked = null;
    const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(firstText);
    if (taskMatch) {
      checked = taskMatch[1].toLowerCase() === "x";
      firstText = taskMatch[2];
    }
    const subLines = [firstText];
    index++;
    while (index < lines.length) {
      const next = lines[index];
      if (!next.trim()) {
        // Peek ahead: if next non-empty line is indented at >= baseIndent + 2, continue item
        let peek = index + 1;
        while (peek < lines.length && !lines[peek].trim()) peek++;
        if (peek < lines.length && /^( +)/.exec(lines[peek])?.[1].length >= Math.min(itemIndent, baseIndent + 2)) {
          subLines.push("");
          index++;
          continue;
        }
        break;
      }
      const nextIndent = /^( *)/.exec(next)[1].length;
      const isSiblingItem = nextIndent === baseIndent && /^([-+*]|\d+[.)])\s+/.test(next.slice(nextIndent));
      if (isSiblingItem) break;
      if (nextIndent >= Math.min(itemIndent, baseIndent + 2)) {
        subLines.push(next.slice(Math.min(nextIndent, itemIndent)));
        index++;
        continue;
      }
      // Lazy continuation line inside simple list item
      if (nextIndent > baseIndent && !fenceSyntax.test(next) && !/^ {0,3}#{1,6}\s/.test(next) && !/^\s*>/.test(next)) {
        subLines.push(next.trim());
        index++;
        continue;
      }
      break;
    }

    const hasNestedStructure = subLines.length > 1 && subLines.some((l, idx) => idx > 0 && (/^\s*([-+*]|\d+[.)])\s+/.test(l) || !l.trim() || /^\s*>/.test(l) || fenceSyntax.test(l)));
    let children;
    if (hasNestedStructure) {
      const lead = [subLines[0]];
      let splitAt = 1;
      while (splitAt < subLines.length && subLines[splitAt].trim() && !/^\s*([-+*]|\d+[.)])\s+/.test(subLines[splitAt]) && !/^\s*>/.test(subLines[splitAt]) && !fenceSyntax.test(subLines[splitAt])) {
        lead.push(subLines[splitAt++].trim());
      }
      const leadInline = inlineNodes(lead.join(" "), firstLine + itemLine, file);
      const restBlocks = splitAt < subLines.length ? markdownBlocks(subLines.slice(splitAt).join("\n"), firstLine + itemLine + splitAt, file) : [];
      children = [...leadInline, ...restBlocks];
    } else {
      children = inlineNodes(subLines.join(" ").trim(), firstLine + itemLine, file);
    }
    const attrs = checked === null ? {} : { checked };
    items.push(new MarkdownNode("item", attrs, children, { line: firstLine + itemLine, file }));
  }

  const listAttrs = ordered && startNumber !== 1 ? { ordered, start: startNumber } : { ordered };
  return { node: new MarkdownNode("list", listAttrs, items, { line: firstLine + startIndex, file }), next: index };
}

function markdownBlocks(source, firstLine = 1, file = "") {
  const lines = source.split("\n");
  const nodes = [];
  let index = 0;
  const at = (offset = index) => ({ line: firstLine + offset, file });
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }

    const fence = fenceSyntax.exec(line);
    if (fence) {
      const marker = fence[1][0];
      const width = fence[1].length;
      const start = index++;
      const content = [];
      while (index < lines.length && !new RegExp(`^ {0,3}${marker === "`" ? "`" : "~"}{${width},}\\s*$`).test(lines[index])) content.push(lines[index++]);
      if (index >= lines.length) throw markdownError({ location: at(start) }, `Unclosed code fence on line ${firstLine + start}.`);
      index++;
      nodes.push(new MarkdownNode("fence", { content: content.join("\n"), language: fence[2].trim().split(/\s+/)[0] || "text" }, [], at(start)));
      continue;
    }

    const footnoteDef = footnoteDefSyntax.exec(line);
    if (footnoteDef) {
      const start = index;
      const id = footnoteDef[1];
      const bodyLines = [footnoteDef[2]];
      index++;
      while (index < lines.length && (/^ {2,}/.test(lines[index]) || (!lines[index].trim() && index + 1 < lines.length && /^ {2,}/.test(lines[index + 1])))) {
        bodyLines.push(lines[index++].replace(/^ {2,4}/, ""));
      }
      nodes.push(new MarkdownNode("footnoteDef", { id }, inlineNodes(bodyLines.join(" ").trim(), firstLine + start, file), at(start)));
      continue;
    }

    const heading = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      nodes.push(new MarkdownNode("heading", { level: heading[1].length }, inlineNodes(heading[2], firstLine + index, file), at()));
      index++;
      continue;
    }
    if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      nodes.push(new MarkdownNode("hr", {}, [], at())); index++; continue;
    }
    if (/^\s*>/.test(line)) {
      const start = index;
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*> ?/, ""));
      const alertMatch = quote.length ? alertSyntax.exec(quote[0].trim()) : null;
      if (alertMatch) {
        const tone = alertMatch[1].toLowerCase();
        nodes.push(new MarkdownNode("callout", { tone }, markdownBlocks(quote.slice(1).join("\n"), firstLine + start + 1, file), at(start)));
      } else {
        nodes.push(new MarkdownNode("blockquote", {}, markdownBlocks(quote.join("\n"), firstLine + start, file), at(start)));
      }
      continue;
    }
    if (/^ {0,3}([-+*]|\d+[.)])\s+/.test(line)) {
      const parsed = parseListBlock(lines, index, firstLine, file);
      nodes.push(parsed.node);
      index = parsed.next;
      continue;
    }
    if (index + 1 < lines.length && line.includes("|") && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])) {
      const start = index;
      const headers = splitCells(line);
      const alignments = parseTableAlignments(lines[index + 1]);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].trim() && lines[index].includes("|")) rows.push(splitCells(lines[index++]));
      const cells = (values, type) => new MarkdownNode("tr", {}, values.map((value, col) => new MarkdownNode(type, alignments[col] ? { align: alignments[col] } : {}, inlineNodes(value, firstLine + start, file), at(start))), at(start));
      nodes.push(new MarkdownNode("table", {}, [cells(headers, "th"), ...rows.map((row) => cells(row, "td"))], at(start)));
      continue;
    }

    const start = index;
    const rawLines = [line];
    index++;
    while (index < lines.length && lines[index].trim() && !fenceSyntax.test(lines[index]) && !footnoteDefSyntax.test(lines[index]) && !/^ {0,3}#{1,6}\s/.test(lines[index]) && !/^ {0,3}(?:[-+*]|\d+[.)])\s+/.test(lines[index]) && !/^\s*>/.test(lines[index]) && !/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[index])) {
      rawLines.push(lines[index++]);
    }
    // Preserve explicit hard line breaks (trailing 2+ spaces or trailing \)
    let joined = "";
    for (let i = 0; i < rawLines.length; i++) {
      const cur = rawLines[i];
      if (i < rawLines.length - 1 && (/(?: {2,}|\\)$/.test(cur))) {
        joined += cur.replace(/(?: {2,}|\\)$/, "").trimStart() + "\u0000EPBR\u0000";
      } else {
        joined += (i > 0 && !joined.endsWith("\u0000EPBR\u0000") ? " " : "") + cur.trim();
      }
    }
    nodes.push(new MarkdownNode("paragraph", {}, inlineNodes(joined, firstLine + start, file), at(start)));
  }
  return nodes;
}

function parseScope(lines, start, file, expectedClose = "") {
  const nodes = [];
  let buffer = [];
  let bufferStart = start;
  let index = start;
  let fenceMarker = "";
  let fenceWidth = 0;
  const flush = () => {
    if (buffer.length) nodes.push(...markdownBlocks(buffer.join("\n"), bufferStart + 1, file));
    buffer = [];
    bufferStart = index;
  };
  while (index < lines.length) {
    const line = lines[index];
    const fence = fenceSyntax.exec(line);
    if (fenceMarker) {
      buffer.push(line);
      if (fence && fence[1][0] === fenceMarker && fence[1].length >= fenceWidth && !fence[2].trim()) { fenceMarker = ""; fenceWidth = 0; }
      index++;
      continue;
    }
    if (fence) {
      if (!buffer.length) bufferStart = index;
      buffer.push(line); fenceMarker = fence[1][0]; fenceWidth = fence[1].length; index++; continue;
    }
    const inlineBlock = parseInlineBlock(line, index + 1, file);
    if (inlineBlock) {
      flush();
      nodes.push(inlineBlock);
      index++;
      bufferStart = index;
      continue;
    }
    const component = parseComponent(line, index + 1, file);
    if (!component) {
      if (!buffer.length) bufferStart = index;
      buffer.push(line); index++; continue;
    }
    if (component.closing) {
      if (!expectedClose) throw markdownError({ location: component.location }, `Unexpected closing component "${component.closing}".`);
      if (component.closing !== expectedClose) throw markdownError({ location: component.location }, `Expected closing component "${expectedClose}", got "${component.closing}".`);
      flush();
      return { nodes, next: index + 1 };
    }
    flush();
    if (component.node.selfClosing) {
      nodes.push(component.node);
      index++;
      bufferStart = index;
      continue;
    }
    const nested = parseScope(lines, index + 1, file, component.node.tag);
    component.node.children = nested.nodes;
    nodes.push(component.node);
    index = nested.next;
    bufferStart = index;
  }
  flush();
  if (expectedClose) throw markdownError({ location: { line: start + 1, file } }, `Component "${expectedClose}" has no closing tag.`);
  return { nodes, next: index };
}

export function parseMarkdown(source, file = "") {
  const lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
  return parseScope(lines, 0, file).nodes;
}
