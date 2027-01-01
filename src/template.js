import { assertSafeUrl, escapeHtml, isSafeObjectKey } from "./html.js";

const pathPattern = /^(?:\.\.\/)*(?:\.|[@A-Za-z0-9_-]+(?:\.[@A-Za-z0-9_-]+)*)$/;

function reference(value, line) {
  if (!pathPattern.test(value)) throw new TemplateSyntaxError("Invalid template path " + value, line);
  let levels = 0;
  while (value.startsWith("../")) { levels++; value = value.slice(3); }
  const path = value === "." ? [] : value.split(".");
  if (!path.every(isSafeObjectKey)) throw new TemplateSyntaxError("Unsafe template path " + value, line);
  return scope => {
    let at = scope;
    for (let index = 0; at && index < levels; index++) at = at.parent;
    if (!at) return;
    let current = at.value;
    for (const part of path) {
      if (current == null || !Object.hasOwn(Object(current), part)) return;
      current = current[part];
    }
    return current;
  };
}

class TemplateSyntaxError extends SyntaxError {
  constructor(message, line) { super(message + " at template line " + line); }
}

function argument(token, line) {
  if (token.startsWith("'") && token.endsWith("'")) {
    const value = token.slice(1, -1).replace(/\\(['\\])/g, "$1");
    return () => value;
  }
  if (token.startsWith('"') || /^(?:true|false|null)$/.test(token)) {
    try {
      const value = JSON.parse(token);
      return () => value;
    } catch { throw new TemplateSyntaxError("Invalid quoted argument", line); }
  }
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(token)) return () => Number(token);
  return reference(token, line);
}

function expression(source, line) {
  if (source.startsWith("url:")) {
    const read = reference(source.slice(4), line);
    return scope => {
      const value = read(scope);
      if (typeof value !== "string" || !value.trim() || /[\\\0-\x1f]/.test(value)) {
        throw new TemplateSyntaxError("Missing or invalid URL " + source, line);
      }
      assertSafeUrl("template", "href", value);
      return value;
    };
  }
  const slot = /^slot:([A-Za-z0-9_-]+)$/.exec(source);
  if (slot) return (_, env) => Object.hasOwn(env.slots, slot[1]) ? env.slots[slot[1]] : "";
  const call = /^helper:([A-Za-z][A-Za-z0-9_-]*)(?:\s+(.+))?$/.exec(source);
  if (!call) return reference(source, line);
  const [, name, parameters = ""] = call;
  const args = (parameters.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s]+/g) || [])
    .map(token => argument(token, line));
  return (scope, env) => {
    const helper = Object.hasOwn(env.helpers, name) && env.helpers[name];
    if (typeof helper !== "function") throw new Error("Theme helper is not registered: " + name);
    const value = helper(...args.map(read => read(scope)), { context: scope.value, escapeHtml });
    if (typeof value?.then === "function") throw new Error("Theme helper must be synchronous: " + name);
    return value;
  };
}

// Only the authored template is tokenized. Inserted Markdown, slot fragments,
// helper results and loop values are terminal output, never new instructions.
export function compileTemplate(source) {
  const template = String(source);
  const tokens = /\{\{\{([^{}]*)\}\}\}|\{\{([^{}]*)\}\}/g;
  const nodes = [];
  const stack = [];
  let current = nodes;
  let cursor = 0;
  let line = 1;
  for (const match of template.matchAll(tokens)) {
    const literal = template.slice(cursor, match.index);
    if (literal) current.push(literal);
    line += literal.split("\n").length - 1;
    const start = line;
    cursor = match.index + match[0].length;
    line += match[0].split("\n").length - 1;
    const text = (match[1] ?? match[2]).trim();
    if (text.startsWith("!")) continue;
    const open = /^#(if|unless|each|with)\s+(.+)$/.exec(text);
    if (open) {
      if (stack.length >= 64) throw new TemplateSyntaxError("Template nesting exceeds 64 blocks", line);
      const node = { kind: open[1], read: reference(open[2], line), body: [], alternate: [], start };
      current.push(node);
      stack.push({ node, parent: current });
      current = node.body;
    } else if (text === "else") {
      const frame = stack.at(-1);
      if (!frame || current === frame.node.alternate) throw new TemplateSyntaxError("Unexpected else", start);
      current = frame.node.alternate;
    } else if (text.startsWith("/")) {
      const frame = stack.pop();
      if (!frame || frame.node.kind !== text.slice(1)) throw new TemplateSyntaxError("Mismatched closing " + text, start);
      current = frame.parent;
    } else {
      current.push({ read: expression(text, start), raw: match[1] !== undefined || text.startsWith("slot:") });
    }
  }
  if (stack.length) {
    const { node } = stack.at(-1);
    throw new TemplateSyntaxError("Unclosed theme template " + node.kind + " block", node.start);
  }
  if (cursor < template.length) current.push(template.slice(cursor));
  return (context, slots = {}, helpers = {}) => {
    const env = { slots, helpers };
    const output = [];
    function render(list, scope) {
      for (const node of list) {
        if (typeof node === "string") { output.push(node); continue; }
        const val = node.read(scope, env);
        if (!node.kind) {
          if (val != null) output.push(node.raw ? String(val) : escapeHtml(val));
          continue;
        }
        const truth = Array.isArray(val) ? val.length > 0 : Boolean(val);
        if (node.kind === "each" || node.kind === "with") {
          const items = node.kind === "each" ? (Array.isArray(val) ? val : []) : truth ? [val] : [];
          if (!items.length) render(node.alternate, scope);
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const value = { ...scope.value, ...(item && typeof item === "object" ? item : {}), this: item,
              "@index": i, "@number": i+1, "@first": i === 0, "@last": i === items.length - 1, "@root": context };
            render(node.body, { value, parent: scope });
          }
        } else {
          render((node.kind === "if" ? truth : !truth) ? node.body : node.alternate, scope);
        }
      }
    }
    render(nodes, { value: context, parent: null });
    return output.join("");
  };
}

export function renderTemplate(template, context, slots, helpers) {
  return compileTemplate(template)(context, slots, helpers);
}
