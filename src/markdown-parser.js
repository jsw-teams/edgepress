const tagSyntax = /^\s*\{%\s*(\/)?([a-z][a-z0-9-]*)((?:(?!%\})[\s\S])*)%\}\s*$/i;
const fenceSyntax = /^ {0,3}(`{3,}|~{3,})(.*)$/;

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
      if (this.selfClosing && !definition.selfClosing) throw markdownError(this, `Component "${this.tag}" must have a closing tag.`);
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
    try { return JSON.parse(source); } catch { throw new Error("Array and object component attributes must use JSON syntax."); }
  }
  if (source.startsWith('"') && source.endsWith('"')) {
    try { return JSON.parse(source); } catch { throw new Error("Invalid quoted component attribute."); }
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

function inlineNodes(source, lineNumber, file) {
  const tokens = [];
  let masked = String(source).replace(/`([^`]+)`/g, (_, content) => {
    const index = tokens.push(new MarkdownNode("inlineCode", { content }, [], { line: lineNumber, file })) - 1;
    return `\u0000EPINL${index}\u0000`;
  });
  masked = masked.replace(/\{%\s*([a-z][a-z0-9-]*)((?:(?!%\})[\s\S])*)%\}([\s\S]*?)\{%\s*\/\1\s*%\}/gi, (_, name, attributes, content) => {
    const component = parseComponent(`{% ${name}${attributes} %}`, lineNumber, file);
    if (!component?.node) return _;
    component.node.children = inlineNodes(content, lineNumber, file);
    const index = tokens.push(component.node) - 1;
    return `\u0000EPINL${index}\u0000`;
  });
  if (tokens.length) {
    const nodes = [];
    const marker = /\u0000EPINL(\d+)\u0000/g;
    let last = 0;
    for (const match of masked.matchAll(marker)) {
      if (match.index > last) nodes.push(...inlineNodes(masked.slice(last, match.index), lineNumber, file));
      nodes.push(tokens[Number(match[1])]);
      last = match.index + match[0].length;
    }
    if (last < masked.length) nodes.push(...inlineNodes(masked.slice(last), lineNumber, file));
    return nodes;
  }
  const pattern = /`([^`]+)`|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|\*\*([\s\S]+?)\*\*|~~([\s\S]+?)~~|\*([^*\n]+)\*|\{%\s*([a-z][a-z0-9-]*)([\s\S]*?)\/%\}/gi;
  const nodes = [];
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > last) nodes.push(new MarkdownNode("text", { content: source.slice(last, match.index) }, [], { line: lineNumber, file }));
    const where = { line: lineNumber, file };
    let node;
    if (match[1] !== undefined) node = new MarkdownNode("inlineCode", { content: match[1] }, [], where);
    else if (match[2] !== undefined) node = new MarkdownNode("image", { alt: match[2], src: match[3], ...(match[4] ? { title: match[4] } : {}) }, [], where);
    else if (match[5] !== undefined) node = new MarkdownNode("link", { href: match[6], ...(match[7] ? { title: match[7] } : {}) }, inlineNodes(match[5], lineNumber, file), where);
    else if (match[8] !== undefined) node = new MarkdownNode("strong", {}, inlineNodes(match[8], lineNumber, file), where);
    else if (match[9] !== undefined) node = new MarkdownNode("del", {}, inlineNodes(match[9], lineNumber, file), where);
    else if (match[10] !== undefined) node = new MarkdownNode("em", {}, inlineNodes(match[10], lineNumber, file), where);
    else {
      const custom = parseComponent(`{% ${match[11]}${match[12]}/%}`, lineNumber, file);
      if (!custom?.node || !custom.node.selfClosing) throw markdownError({ location: where }, "Inline components must be self-closing.");
      node = custom.node;
    }
    nodes.push(node);
    last = match.index + match[0].length;
  }
  if (last < source.length) nodes.push(new MarkdownNode("text", { content: source.slice(last) }, [], { line: lineNumber, file }));
  return nodes;
}

function splitCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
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
      nodes.push(new MarkdownNode("blockquote", {}, markdownBlocks(quote.join("\n"), firstLine + start, file), at(start)));
      continue;
    }
    const listStart = /^ {0,3}([-+*]|\d+[.)])\s+(.*)$/.exec(line);
    if (listStart) {
      const start = index;
      const ordered = /^\d/.test(listStart[1]);
      const items = [];
      while (index < lines.length) {
        const item = /^ {0,3}([-+*]|\d+[.)])\s+(.*)$/.exec(lines[index]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        items.push(new MarkdownNode("item", {}, inlineNodes(item[2], firstLine + index, file), at()));
        index++;
      }
      nodes.push(new MarkdownNode("list", { ordered }, items, at(start)));
      continue;
    }
    if (index + 1 < lines.length && line.includes("|") && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])) {
      const start = index;
      const headers = splitCells(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].trim() && lines[index].includes("|")) rows.push(splitCells(lines[index++]));
      const cells = (values, type) => new MarkdownNode("tr", {}, values.map((value) => new MarkdownNode(type, {}, inlineNodes(value, firstLine + start, file), at(start))), at(start));
      nodes.push(new MarkdownNode("table", {}, [cells(headers, "th"), ...rows.map((row) => cells(row, "td"))], at(start)));
      continue;
    }

    const start = index;
    const paragraph = [line.trim()];
    index++;
    while (index < lines.length && lines[index].trim() && !fenceSyntax.test(lines[index]) && !/^ {0,3}#{1,6}\s/.test(lines[index]) && !/^ {0,3}(?:[-+*]|\d+[.)])\s+/.test(lines[index]) && !/^\s*>/.test(lines[index]) && !/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[index])) paragraph.push(lines[index++].trim());
    const joined = paragraph.join(" ").replace(/ {2,}\\n/g, "\n");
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
