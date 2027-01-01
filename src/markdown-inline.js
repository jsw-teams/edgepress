import { MarkdownNode, markdownError } from "./markdown-node.js";
import { componentEnd, parseComponent } from "./markdown-tag.js";

const escaped = /\\([!-/:-@[-`{-~])/g;
const punctuation = /[\p{P}\p{S}]/u;
const space = /\s/u;
const entities = new Map(Object.entries({
  amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:"\u00a0",copy:"©",reg:"®",hellip:"…",ndash:"–",mdash:"—",laquo:"«",raquo:"»"
}));
function decodeEntity(raw,code) {
  if (code[0] !== "#") return entities.get(code) ?? raw;
  const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2),16) : Number(code.slice(1));
  return !value || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff) ? "\ufffd" : String.fromCodePoint(value);
}
const entity = /&(#(?:[xX][\da-fA-F]{1,6}|\d{1,7})|[A-Za-z][a-zA-Z\d]{1,31});/g;
const unescape = value => value.replace(entity,decodeEntity).replace(escaped,"$1");
const refKey = raw => raw.trim().replace(/\s+/g, " ").toUpperCase().toLowerCase();
function target(source, start, end = ")") {
  let i = start, depth = 0;
  while (i < source.length && space.test(source[i])) i++;
  const angle = source[i] === "<";
  if (angle) i++;
  const from = i;
  for (; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") { i++; continue; }
    if (angle) {
      if (c === ">") break;
      if (c === "<" || c === "\n") return;
    } else {
      if (space.test(c) || c === ")" && !depth) break;
      if (c === "(" && ++depth > 32) return;
      if (c === ")") depth--;
    }
  }
  if (depth || (angle && source[i] !== ">")) return;
  const href = unescape(source.slice(from,i)).replaceAll(" ", "%20");
  if (angle) i++;
  const last = i;
  while (i < source.length && space.test(source[i])) i++;
  let title;
  if (last !== i && /["'(]/.test(source[i])) {
    const stop = source[i] === "(" ? ")" : source[i];
    const first = ++i;
    while (i < source.length && source[i] !== stop) {
      if (source[i] === "\\") i++;
      i++;
    }
    if (source[i] !== stop) return;
    title = unescape(source.slice(first,i++));
    while (i < source.length && space.test(source[i])) i++;
  }
  if (end ? source[i] !== end : i !== source.length) return;
  return { attrs:title ? {href,title} : {href}, next:i+end.length };
}

export function referenceDefinition(line) {
  const match = /^ {0,3}\[((?:\\.|[^\[\]\\]){1,999})\]:[ \t]*/.exec(line);
  if (!match || match[1].startsWith("^") || !match[1].trim()) return;
  const dest = target(line,match[0].length,"");
  if (dest?.attrs.href) return [refKey(match[1]),dest.attrs];
}

// Index equal-length backtick runs once. An unmatched opener never causes
// a scan of the rest of the paragraph for every subsequent backtick.
export function codePairs(source) {
  const next = new Map(), following = new Map();
  const runs = Array.from(source.matchAll(/`+/g)).reverse();
  for (const run of runs) {
    const count = run[0].length;
    if (following.has(count)) next.set(run.index,following.get(count));
    if (source[run.index-1] === "\\" && following.has(count-1)) next.set(run.index+1,following.get(count-1));
    following.set(count,run.index);
  }
  return next;
}

function flank(source, offset, length, marker) {
  const char = index => index < 0 || index >= source.length ? " " : String.fromCodePoint(source.codePointAt(index));
  const before = char(offset - (/[\udc00-\udfff]/.test(source[offset-1]) ? 2 : 1));
  const after = char(offset+length);
  const left = !space.test(after) && (!punctuation.test(after) || space.test(before) || punctuation.test(before));
  const right = !space.test(before) && (!punctuation.test(before) || space.test(after) || punctuation.test(after));
  return {
    marker, length, count:length,
    open:left && (marker !== "_" || !right || punctuation.test(before)),
    close:right && (marker !== "_" || !left || punctuation.test(after))
  };
}

// A delimiter sits in the output until a compatible closer appears. The
// length buckets bound the lookup cost even when many runs are unmatched.
function emphasis(parts, make, text) {
  const buckets = new Map(), stack = [], result = [];
  const literal = p => p.marker ? text(p.marker.repeat(p.count)) : p;
  function pop() {
    const item = stack.pop();
    buckets.get(item.key).pop();
  }
  function match(end) {
    let best;
    for (const list of buckets.values()) {
      const start = list.at(-1);
      if (!start || start.marker !== end.marker) continue;
      if (start.marker !== "~" && (start.close || end.open) && start.length % 3 && (start.length + end.length) % 3 === 0) continue;
      if (!best || best.index < start.index) best = start;
    }
    return best;
  }
  for (const part of parts) {
    if (!part.marker) { result.push(part); continue; }
    const min = part.marker === "~" ? 2 : 1;
    while (part.close && part.count >= min) {
      const start = match(part);
      if (!start) break;
      while (stack.at(-1) !== start) pop();
      const used = Math.min(start.count,part.count,2);
      const type = part.marker === "~" ? "del" : used === 2 ? "strong" : "em";
      const children = result.splice(start.index+1).map(literal);
      start.count -= used;
      part.count -= used;
      if (start.count < min) {
        pop();
        if (!start.count) result.pop();
      }
      result.push(make(type,{},children));
    }
    if (part.count && part.open && part.count >= min) {
      const key = part.key = part.marker + (part.length%3) + Number(part.close);
      part.index = result.length;
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(part);
      stack.push(part);
    }
    if (part.count) result.push(part);
  }
  return result.map(literal);
}

const urlAuto = /<((?:https?:\/\/|mailto:)[^\s<>\x00-\x1f]+|[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+)>/iy;
const footnote = /\[\^([A-Za-z0-9_-]{1,64})\]/y;
const refSuffix = /\[((?:\\.|[^\[\]\\]){0,999})\]/y;
const chars = /[\\`*_~!<\[\]{\n]| {2,}/g;
function at(pattern,source,index) {
  pattern.lastIndex = index;
  return pattern.exec(source);
}
export function inlineNodes(source, lineNumber, file, refs) {
  const where = { line:lineNumber,file };
  const parts = [], brackets = [], depths = new WeakMap();
  const ticks = source.includes("`") ? codePairs(source) : null;
  let atLine = lineNumber;
  function build(node,children) {
    let depth = 0;
    for (const child of children) depth = Math.max(depth,depths.get(child)||0);
    if (depth >= 64) throw markdownError(node,"Inline nesting exceeds 64 levels.");
    if (children.length) depths.set(node,depth+1);
    node.children = children;
    return node;
  }
  const make = (type, attrs, children = []) => build(new MarkdownNode(type,attrs,[],where),children);
  const text = content => make("text",{content});
  const plain = nodes => nodes.map(node=>node.attributes.content ?? node.attributes.alt ?? node.attributes.label ??
    (node.type === "hardBreak" ? " " : plain(node.children))).join("");
  let generation = 0;
  function destination(from,end) {
    const next = end+1;
    if (source[next] === "(") {
      const dest = target(source,next+1);
      if (dest) return dest;
    }
    if (!refs?.size || end-from > 999) return;
    const suffix = source[next] === "[" && at(refSuffix,source,next);
    const key = suffix?.[1] || source.slice(from,end);
    const attrs = refs.get(refKey(key));
    if (attrs) return {attrs,next:next+(suffix ? suffix[0].length : 0)};
  }
  let i = 0, start = 0;
  const flush = () => {
    if (start < i) parts.push(text(source.slice(start,i).replace(entity,decodeEntity)));
  };
  const add = (node,next) => {
    flush();
    parts.push(node);
    start = i = next;
  };
  while (i < source.length) {
    chars.lastIndex = i;
    const found = chars.exec(source);
    if (!found) break;
    i = found.index;
    const c = source[i], next = source[i+1];
    if (c === "\\") {
      if (next && /[!-/:-@[-`{-~]/.test(next)) { add(text(next),i+2); continue; }
      if (next === "\n") { atLine++; add(make("hardBreak",{}),i+2); continue; }
    }
    if (c === "\n" || c === " ") {
      if (c === " " && source[chars.lastIndex] !== "\n") { i=chars.lastIndex; continue; }
      atLine++;
      if (c === "\n") add(text(" "),i+1);
      else add(make("hardBreak",{}),i+found[0].length+1);
      continue;
    }
    if (c === "`" || c === "*" || c === "_" || c === "~") {
      let j = i+1;
      while (source[j] === c) j++;
      if (c === "`") {
        const end = ticks.get(i);
        if (end !== undefined) {
          let content = source.slice(j,end).replace(/\n/g," ");
          if (content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content)) content = content.slice(1,-1);
          add(make("inlineCode",{content}),end+(j-i));
        } else i = j;
      } else if (c === "~" && j-i !== 2) i = j;
      else add(flank(source,i,j-i,c),j);
      continue;
    }
    if (c === "<") {
      const match = at(urlAuto,source,i);
      if (match) {
        const label = match[1];
        const href = label.includes(":") ? label : "mailto:"+label;
        generation++;
        add(make("link",{href},[text(label)]),i+match[0].length);
        continue;
      }
    }
    if (c === "{" && next === "%") {
      const end = componentEnd(source,i);
      if (end > i) {
        const part = parseComponent(source.slice(i,end),atLine,file);
        if (part?.node?.selfClosing) {
          if (part.node.tag === "button") generation++;
          add(part.node,end);
          continue;
        }
        if (part?.node) {
          flush();
          brackets.push({tag:part.node.tag,node:part.node,index:parts.length});
          parts.push(text(source.slice(i,end)));
          start = i = end;
          continue;
        }
        if (part?.closing && part.closing === brackets.at(-1)?.tag) {
          flush();
          const open = brackets.pop();
          const children = emphasis(parts.splice(open.index+1),make,text);
          parts[open.index] = build(open.node,children);
          start = i = end;
          continue;
        }
      }
    }
    if (c === "[" && next === "^") {
      const note = at(footnote,source,i);
      if (note) {
        generation++;
        add(make("footnoteRef",{id:note[1]}),i+note[0].length);
        continue;
      }
    }
    if (c === "[" || c === "!" && next === "[") {
      flush();
      const length = c === "[" ? 1 : 2;
      brackets.push({image:length === 2,index:parts.length,from:i+length,generation});
      parts.push(text(source.slice(i,i+length)));
      start = i = i+length;
      continue;
    }
    if (c === "]" && brackets.length && !brackets.at(-1).tag) {
      const open = brackets.pop();
      const dest = (open.image || open.generation === generation) && destination(open.from,i);
      if (dest) {
        flush();
        const children = emphasis(parts.splice(open.index+1),make,text);
        if (open.image) {
          const {href:src,...attrs} = dest.attrs;
          parts[open.index] = make("image",{src,...attrs,alt:plain(children)});
        } else {
          generation++;
          parts[open.index] = make("link",dest.attrs,children);
        }
        start = i = dest.next;
        continue;
      }
    }
    i++;
  }
  i = source.length;
  flush();
  return emphasis(parts,make,text);
}
