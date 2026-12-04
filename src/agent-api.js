import { randomUUID } from "node:crypto";
import { getMarkdownNodes, moveMarkdownNode, replaceMarkdownNode } from "./editor/markdown.js";

export const AGENT_OPERATION_TYPES = Object.freeze([
  "markdown.append", "markdown.insert", "markdown.update", "markdown.delete", "markdown.move", "markdown.replace",
  "frontmatter.set", "element.insert", "element.update", "element.delete", "element.move",
  "notion.block.insert", "notion.block.update", "notion.block.delete", "notion.block.move"
]);

export const AGENT_API_CAPABILITIES = Object.freeze({
  version: 1,
  transport: "EdgePress Studio loopback HTTP API or edgepress agent CLI",
  workflow: ["read-context", "apply-operations", "validate-or-preview", "commit"],
  revisionRequired: true,
  operations: AGENT_OPERATION_TYPES,
  limits: { operationsPerRequest: 100, operationJsonBytes: 8 * 1024 * 1024 },
  notes: [
    "Operations are structured data; page content and Markdown are never executed as JavaScript.",
    "Trusted site extensions remain project-author code and must be explicitly configured.",
    "A successful preview does not write the source document; commit must be explicit."
  ]
});

const clone = (value) => value === undefined ? undefined : structuredClone(value);
const isRecord = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));
const fail = (message, code = "invalid_operation") => { throw Object.assign(new Error(message), { code, status: 400 }); };
const id = () => randomUUID();

function allIds(list, out = new Set()) {
  for (const node of list || []) {
    if (node?.id) out.add(node.id);
    if (Array.isArray(node?.children)) allIds(node.children, out);
    if (typeof node?.type === "string" && isRecord(node[node.type]) && Array.isArray(node[node.type].children)) allIds(node[node.type].children, out);
  }
  return out;
}

function findTree(idValue, list, kind, owner = null) {
  for (let index = 0; index < (list || []).length; index++) {
    const node = list[index];
    if (node?.id === idValue) return { node, parent: list, index, owner, kind };
    const direct = Array.isArray(node?.children) ? node.children : [];
    const nested = typeof node?.type === "string" && Array.isArray(node[node.type]?.children) ? node[node.type].children : [];
    const child = findTree(idValue, direct.length ? direct : nested, kind, node);
    if (child) return child;
  }
  return null;
}

function findAny(idValue, document) {
  const element = findTree(idValue, document.blocks?.elements || [], "element");
  if (element) return element;
  const notion = findTree(idValue, document.blocks?.notion?.blocks || [], "notion");
  if (notion) return notion;
  const markdown = getMarkdownNodes(document.raw).find((node) => node.id === idValue);
  return markdown ? { node: markdown, kind: "markdown" } : null;
}

function roots(document, kind) {
  if (kind === "notion") {
    document.blocks ||= { version: 1, elements: [] };
    document.blocks.notion ||= { version: 1, format: "notion-document", blocks: [] };
    document.blocks.notion.blocks ||= [];
    return document.blocks.notion.blocks;
  }
  document.blocks ||= { version: 1, design: { breakpoints: { mobile: 640, tablet: 960 } }, elements: [] };
  document.blocks.elements ||= [];
  return document.blocks.elements;
}

function insertRelative(list, node, targetIndex, placement = "after") {
  const index = targetIndex + (placement === "after" ? 1 : 0);
  list.splice(Math.max(0, Math.min(list.length, index)), 0, node);
}

function mergeRecord(current, patch) {
  if (!isRecord(patch)) fail("patch must be a JSON object");
  const output = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (["id", "children"].includes(key)) fail(`The ${key} field cannot be changed by element.update`);
    if (isRecord(value) && isRecord(output[key])) output[key] = { ...output[key], ...clone(value) };
    else output[key] = clone(value);
  }
  return output;
}

function setFrontmatter(raw, key, value) {
  if (!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(key)) fail("frontmatter key is invalid");
  const serialized = JSON.stringify(value);
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!match) return `---\n${key}: ${serialized}\n---\n\n${raw}`;
  const lines = match[1].split(/\r?\n/);
  const index = lines.findIndex((line) => new RegExp(`^\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:`).test(line));
  if (index >= 0) {
    lines[index] = `${key}: ${serialized}`;
    for (let next = index + 1; next < lines.length && /^\s/.test(lines[next]); next++) lines[next] = "";
  } else lines.push(`${key}: ${serialized}`);
  return `---\n${lines.filter((line) => line !== "").join("\n")}\n---${match[0].slice(match[0].lastIndexOf("---") + 3)}${raw.slice(match[0].length)}`;
}

function moveTreeNode(document, operation, kind) {
  const source = findTree(operation.id, roots(document, kind), kind);
  const target = findTree(operation.targetId, roots(document, kind), kind);
  if (!source || !target) fail(`${kind} move target was not found`, "target_not_found");
  if (source === target || source.node.id === target.node.id) return;
  let parent = target.owner;
  while (parent) { if (parent.id === source.node.id) fail("A node cannot be moved into its own descendant"); parent = findTree(parent.id, roots(document, kind), kind)?.owner; }
  source.parent.splice(source.index, 1);
  const freshTarget = findTree(operation.targetId, roots(document, kind), kind);
  if (operation.placement === "inside") {
    if (kind === "element") {
      freshTarget.node.children ||= [];
      freshTarget.node.children.push(source.node);
    } else {
      const type = freshTarget.node.type || Object.keys(freshTarget.node).find((key) => isRecord(freshTarget.node[key]) && Array.isArray(freshTarget.node[key].children));
      if (!type) fail("The Notion target block does not expose a children array");
      freshTarget.node[type] ||= {};
      freshTarget.node[type].children ||= [];
      freshTarget.node[type].children.push(source.node);
    }
  } else insertRelative(freshTarget.parent, source.node, freshTarget.index, operation.placement === "before" ? "before" : "after");
}

/** Apply bounded, declarative edits to the same Markdown + sidecar model Studio uses. */
export function applyAgentOperations(document, operations) {
  if (!isRecord(document) || typeof document.raw !== "string") fail("document context is invalid");
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > AGENT_API_CAPABILITIES.limits.operationsPerRequest) fail("operations must contain between 1 and 100 entries");
  const output = { raw: document.raw, blocks: clone(document.blocks) };
  for (let index = 0; index < operations.length; index++) {
    const operation = operations[index];
    if (!isRecord(operation) || !AGENT_OPERATION_TYPES.includes(operation.type)) fail(`operation ${index} has an unsupported type`);
    if (operation.type === "markdown.replace") {
      if (typeof operation.markdown !== "string") fail("markdown.replace requires markdown text");
      output.raw = operation.markdown;
      continue;
    }
    if (operation.type === "markdown.append") {
      if (typeof operation.markdown !== "string") fail("markdown.append requires markdown text");
      output.raw = `${output.raw.replace(/\s*$/, "")}\n\n${operation.markdown.replace(/^\s+|\s+$/g, "")}\n`;
      continue;
    }
    if (operation.type === "frontmatter.set") {
      if (typeof operation.key !== "string") fail("frontmatter.set requires a key");
      output.raw = setFrontmatter(output.raw, operation.key, operation.value);
      continue;
    }
    if (operation.type.startsWith("markdown.")) {
      const node = getMarkdownNodes(output.raw).find((item) => item.id === operation.id);
      if (!node) fail(`Markdown node ${operation.id} was not found`, "target_not_found");
      if (operation.type === "markdown.update") {
        if (typeof operation.markdown !== "string") fail("markdown.update requires markdown text");
        output.raw = replaceMarkdownNode(output.raw, node, operation.markdown);
      } else if (operation.type === "markdown.delete") output.raw = replaceMarkdownNode(output.raw, node, "");
      else if (operation.type === "markdown.insert") {
        if (typeof operation.markdown !== "string") fail("markdown.insert requires markdown text");
        const target = getMarkdownNodes(output.raw).find((item) => item.id === operation.targetId);
        if (operation.targetId && !target) fail("Markdown insertion target was not found", "target_not_found");
        const position = target ? (operation.placement === "after" ? target.end : target.start) : node.end;
        output.raw = output.raw.slice(0, position) + `\n\n${operation.markdown}\n\n` + output.raw.slice(position);
      } else if (operation.type === "markdown.move") {
        const target = getMarkdownNodes(output.raw).find((item) => item.id === operation.targetId);
        if (!target) fail("Markdown move target was not found", "target_not_found");
        output.raw = moveMarkdownNode(output.raw, node, target, operation.placement === "after" ? "after" : "before").raw;
      }
      continue;
    }
    if (operation.type === "element.insert") {
      if (!isRecord(operation.element) || typeof operation.element.type !== "string") fail("element.insert requires an element object with a type");
      const list = roots(output, "element");
      const element = clone(operation.element);
      element.id ||= id(); element.children = Array.isArray(element.children) ? element.children : [];
      if (allIds(list).has(element.id)) fail("element id already exists");
      if (operation.parentId) {
        const parent = findTree(operation.parentId, list, "element");
        if (!parent) fail("Element parent was not found", "target_not_found");
        parent.node.children ||= []; parent.node.children.push(element);
      } else list.push(element);
      continue;
    }
    if (operation.type === "element.update") {
      const found = findTree(operation.id, roots(output, "element"), "element");
      if (!found) fail("Element was not found", "target_not_found");
      found.node.props = mergeRecord(found.node.props || {}, operation.props || {});
      if (operation.fields) found.node = Object.assign(found.node, mergeRecord(found.node, operation.fields));
      continue;
    }
    if (operation.type === "element.delete") {
      const found = findTree(operation.id, roots(output, "element"), "element");
      if (!found) fail("Element was not found", "target_not_found");
      found.parent.splice(found.index, 1); continue;
    }
    if (operation.type === "element.move") { moveTreeNode(output, operation, "element"); continue; }
    if (operation.type.startsWith("notion.block.")) {
      const list = roots(output, "notion");
      if (operation.type === "notion.block.insert") {
        if (!isRecord(operation.block) || typeof operation.block.type !== "string") fail("notion.block.insert requires a typed block object");
        const block = clone(operation.block); block.id ||= id();
        if (allIds(list).has(block.id)) fail("Notion block id already exists");
        if (operation.parentId) {
          const parent = findTree(operation.parentId, list, "notion");
          if (!parent) fail("Notion block parent was not found", "target_not_found");
          const type = parent.node.type;
          if (!type || !isRecord(parent.node[type])) fail("Notion block parent shape is invalid");
          parent.node[type].children ||= []; parent.node[type].children.push(block);
        } else list.push(block);
      } else if (operation.type === "notion.block.update") {
        const found = findTree(operation.id, list, "notion");
        if (!found) fail("Notion block was not found", "target_not_found");
        if (!isRecord(operation.block)) fail("notion.block.update requires a complete block object");
        const replacement = clone(operation.block); replacement.id ||= found.node.id;
        found.parent[found.index] = replacement;
      } else if (operation.type === "notion.block.delete") {
        const found = findTree(operation.id, list, "notion");
        if (!found) fail("Notion block was not found", "target_not_found");
        found.parent.splice(found.index, 1);
      } else if (operation.type === "notion.block.move") moveTreeNode(output, operation, "notion");
    }
  }
  return output;
}
