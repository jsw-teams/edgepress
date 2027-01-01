import { escapeHtml, isSafeObjectKey, parseSafeJson } from "./html.js";
import { renderMarkdown } from "./markdown.js";

export { escapeHtml, renderMarkdown };

export async function mapPool(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency || 8, items.length || 1));
  const results = new Array(items.length);
  let cursor = 0;
  let failure;

  async function run() {
    while (!failure) {
      const idx = cursor++;
      if (idx >= items.length) break;
      try { results[idx] = await worker(items[idx], idx); }
      catch (error) { failure ||= { error }; }
    }
  }

  await Promise.all(Array.from({ length: limit }, run));
  // Finish in-flight writes before a failed build disposes its staging directory.
  if (failure) throw failure.error;
  return results;
}

function safeObjectKey(key) {
  return isSafeObjectKey(key);
}

export function parseFrontmatter(raw) {
  const text = String(raw ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) {
    return { data: {}, body: text };
  }
  const closing = /^---[ \t]*(?:\n|$)/m.exec(text.slice(4));
  if (!closing) return { data: {}, body: text };
  const end = 4 + closing.index;
  const yamlBlock = text.slice(4, end);
  const body = text.slice(end + closing[0].length);
  return { data: parseYaml(yamlBlock), body };
}

function stripYamlComment(line) {
  let quote = "";
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quote === '"' && char === "\\") { index++; continue; }
    if (quote === "'" && char === "'" && line[index + 1] === "'") { index++; continue; }
    if (quote && char === quote) { quote = ""; continue; }
    if (!quote && (char === '"' || char === "'")) { quote = char; continue; }
    if (!quote && char === "#" && (index === 0 || /\s/.test(line[index - 1]))) return line.slice(0, index).trimEnd();
  }
  return line.trimEnd();
}

function splitYamlFlow(source) {
  const values = [];
  let start = 0;
  let quote = "";
  let depth = 0;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quote === '"' && char === "\\") { index++; continue; }
    if (quote === "'" && char === "'" && source[index + 1] === "'") { index++; continue; }
    if (quote && char === quote) { quote = ""; continue; }
    if (!quote && (char === '"' || char === "'")) { quote = char; continue; }
    if (!quote && (char === "[" || char === "{")) depth++;
    if (!quote && (char === "]" || char === "}")) depth--;
    if (!quote && depth === 0 && char === ",") { values.push(source.slice(start, index).trim()); start = index + 1; }
  }
  if (source.slice(start).trim()) values.push(source.slice(start).trim());
  return values;
}

function parseYamlScalar(source, lineNumber) {
  const value = String(source).trim();
  if (!value) return "";
  if (/^[&*!]|^(?:<<\s*:|\|$|>$)/.test(value)) throw new Error(`Unsupported YAML feature on line ${lineNumber}`);
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return parseSafeJson(value, `YAML line ${lineNumber}`); } catch { throw new Error(`Invalid quoted YAML string on line ${lineNumber}`); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value.startsWith("[") && value.endsWith("]")) return splitYamlFlow(value.slice(1, -1)).map((item) => parseYamlScalar(item, lineNumber));
  if (value.startsWith("{") && value.endsWith("}")) {
    try { return parseSafeJson(value, `YAML line ${lineNumber}`); } catch {
      const object = {};
      for (const entry of splitYamlFlow(value.slice(1, -1))) {
        const pair = /^([^:]+):\s*(.*)$/.exec(entry);
        if (!pair) throw new Error(`Invalid YAML flow object on line ${lineNumber}`);
        const key = String(parseYamlScalar(pair[1], lineNumber));
        if (!safeObjectKey(key)) throw new Error(`Unsafe YAML key on line ${lineNumber}`);
        if (Object.hasOwn(object, key)) throw new Error("Duplicate YAML key " + key + " on line " + lineNumber);
        object[key] = parseYamlScalar(pair[2], lineNumber);
      }
      return object;
    }
  }
  if (/^(?:true|false)$/i.test(value)) return value.toLowerCase() === "true";
  if (/^(?:null|~)$/i.test(value)) return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

/** Parse the safe YAML subset used by frontmatter, block properties and content/data. */
export function parseYaml(source) {
  const rows = String(source || "").replace(/\r\n?/g, "\n").split("\n").map((raw, index) => {
    if (/\t/.test(raw.match(/^\s*/)?.[0] || "")) throw new Error(`Tabs are not allowed for YAML indentation on line ${index + 1}`);
    const clean = stripYamlComment(raw);
    return { indent: clean.match(/^ */)[0].length, text: clean.trim(), line: index + 1 };
  }).filter((row) => row.text);
  if (!rows.length) return {};
  const pairFrom = (text, line) => {
    const match = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*:\s*(.*)$/.exec(text);
    if (!match) throw new Error(`Invalid YAML mapping on line ${line}`);
    if (!safeObjectKey(match[1])) throw new Error(`Unsafe YAML key on line ${line}`);
    return [match[1], match[2]];
  };
  const parseNode = (start, indent) => {
    const sequence = /^-(?:\s|$)/.test(rows[start]?.text || "");
    const value = sequence ? [] : {};
    let index = start;
    const assign = (target, key, rawValue, row, nextIndex) => {
      let parsed;
      if (rawValue) parsed = parseYamlScalar(rawValue, row.line);
      else if (nextIndex < rows.length && rows[nextIndex].indent > row.indent) {
        [parsed, nextIndex] = parseNode(nextIndex, rows[nextIndex].indent);
      } else parsed = null;
      if (Object.hasOwn(target, key)) throw new Error(`Duplicate YAML key "${key}" on line ${row.line}`);
      target[key] = parsed;
      return nextIndex;
    };
    while (index < rows.length && rows[index].indent === indent) {
      const row = rows[index];
      if (sequence) {
        if (!/^-(?:\s|$)/.test(row.text)) break;
        const itemText = row.text.replace(/^-\s*/, "");
        index++;
        if (!itemText) {
          if (index >= rows.length || rows[index].indent <= indent) { value.push(null); continue; }
          const [item, nextIndex] = parseNode(index, rows[index].indent);
          value.push(item); index = nextIndex; continue;
        }
        if (/^[A-Za-z_][A-Za-z0-9_.-]*\s*:(?:\s|$)/.test(itemText)) {
          const item = {};
          const [key, rawValue] = pairFrom(itemText, row.line);
          index = assign(item, key, rawValue, row, index);
          if (index < rows.length && rows[index].indent > indent) {
            const [continuation, nextIndex] = parseNode(index, rows[index].indent);
            if (!continuation || typeof continuation !== "object" || Array.isArray(continuation)) throw new Error(`Invalid YAML sequence item on line ${row.line}`);
            for (const [extraKey, extraValue] of Object.entries(continuation)) {
              if (Object.hasOwn(item, extraKey)) throw new Error(`Duplicate YAML key "${extraKey}" on line ${row.line}`);
              item[extraKey] = extraValue;
            }
            index = nextIndex;
          }
          value.push(item);
        } else {
          value.push(parseYamlScalar(itemText, row.line));
          if (index < rows.length && rows[index].indent > indent) throw new Error(`Invalid YAML continuation on line ${rows[index].line}`);
        }
      } else {
        if (/^-\s/.test(row.text)) break;
        const [key, rawValue] = pairFrom(row.text, row.line);
        index++;
        index = assign(value, key, rawValue, row, index);
      }
    }
    return [value, index];
  };
  if (rows[0].indent !== 0) throw new Error(`YAML root must start at column one (line ${rows[0].line})`);
  const [data, end] = parseNode(0, 0);
  if (end !== rows.length || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`YAML root must be a mapping near line ${rows[end]?.line || rows.at(-1).line}`);
  }
  return data;
}

export function minifyCss(css) {
  const source = String(css || "");
  let output = "";
  let pendingSpace = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === "'" || char === '"') {
      if (pendingSpace && output && !/[{;,>~:]$/.test(output)) output += " ";
      pendingSpace = false;
      output += char;
      const quote = char;
      for (index++; index < source.length; index++) {
        const quoted = source[index];
        output += quoted;
        if (quoted === "\\" && index + 1 < source.length) output += source[++index];
        else if (quoted === quote) break;
      }
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      const commentEnd = end < 0 ? source.length : end + 2;
      const comment = source.slice(index, commentEnd);
      if (comment.startsWith("/*!")) {
        if (pendingSpace && output && !/[{;,>~:]$/.test(output)) output += " ";
        output += comment;
        pendingSpace = false;
      } else pendingSpace = true;
      index = commentEnd - 1;
      continue;
    }
    if (/\s/.test(char)) {
      pendingSpace = true;
      continue;
    }
    if (/[{};,>~]/.test(char)) {
      if (char === "}") output = output.replace(/;\s*$/, "");
      output = output.replace(/\s+$/, "") + char;
      pendingSpace = false;
      continue;
    }
    if (pendingSpace && output && !/[{;,>~:]$/.test(output)) output += " ";
    pendingSpace = false;
    output += char;
  }
  return output.trim();
}
