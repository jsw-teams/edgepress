const ELEMENTS_MARKER = "<!-- edgepress:elements -->";
const NOTION_MARKER = "<!-- edgepress:notion -->";

function frontmatterBody(raw) {
  const match = String(raw || "").match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
  return { text: String(raw || ""), bodyStart: match ? match[0].length : 0 };
}

function lineOffsets(lines) {
  const offsets = [];
  let position = 0;
  for (const line of lines) {
    offsets.push(position);
    position += line.length + 1;
  }
  return offsets;
}

function blockEnd(lines, offsets, index) {
  return (offsets[index] ?? 0) + (lines[index] || "").length;
}

function blockLabel(kind, source) {
  const first = source.split("\n")[0].trim();
  if (kind === "heading") return first.replace(/^#{1,4}\s+/, "").replace(/[*`]/g, "").slice(0, 90);
  if (kind === "list") return first.replace(/^\s*(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, "").replace(/[*`]/g, "").slice(0, 90);
  if (kind === "code") return first.replace(/^```/, "代码").slice(0, 90);
  if (kind === "quote") return first.replace(/^>\s?/, "").replace(/[*`]/g, "").slice(0, 90);
  if (kind === "table") return first.replace(/\|/g, " ").trim().slice(0, 90);
  if (kind === "directive") return first.replace(/^:::\s*/, "布局：").slice(0, 90);
  if (kind === "divider") return "分隔线";
  return first.replace(/[*`]/g, "").slice(0, 90) || "Markdown 内容";
}

function parseSegment(source, rawOffset, segmentIndex, output) {
  const lines = source.split("\n");
  const offsets = lineOffsets(lines);
  let index = 0;
  const push = (start, after, kind) => {
    const startOffset = offsets[start] ?? source.length;
    const endOffset = after > start ? blockEnd(lines, offsets, after - 1) : startOffset;
    const text = source.slice(startOffset, endOffset);
    output.push({
      id: `md-${segmentIndex}-${start}`,
      segmentIndex,
      type: "markdown",
      kind,
      label: blockLabel(kind, text),
      source: text,
      start: rawOffset + startOffset,
      end: rawOffset + endOffset
    });
  };
  const isBlockStart = (line, next = "") => line.trim().startsWith("```") || /^(#{1,4})\s+/.test(line) || line.trim().startsWith("> ") || /^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line) || /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line) || (line.includes("|") && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(next));

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    const start = index;
    if (/^:::\s*(?:hero|cards|steps|split|callout)(?:\s+#[A-Za-z][A-Za-z0-9_-]{0,63})?\s*$/.test(line.trim())) {
      index++;
      let inFence = false;
      while (index < lines.length) {
        const candidate = lines[index].trim();
        if (candidate.startsWith("```")) { inFence = !inFence; index++; continue; }
        if (!inFence && /^:::\s*$/.test(candidate)) { index++; break; }
        index++;
      }
      push(start, index, "directive");
      continue;
    }
    if (line.trim().startsWith("```")) {
      index++;
      while (index < lines.length && !lines[index].trim().startsWith("```")) index++;
      if (index < lines.length) index++;
      push(start, index, "code");
      continue;
    }
    if (/^(#{1,4})\s+/.test(line)) { index++; push(start, index, "heading"); continue; }
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) { index++; push(start, index, "divider"); continue; }
    if (line.trim().startsWith("> ")) {
      while (index < lines.length && lines[index].trim().startsWith("> ")) index++;
      push(start, index, "quote");
      continue;
    }
    if (line.includes("|") && index + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[index + 1])) {
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) index++;
      push(start, index, "table");
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const matcher = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
      while (index < lines.length && matcher.test(lines[index])) index++;
      push(start, index, "list");
      continue;
    }
    index++;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index], lines[index + 1] || "")) index++;
    push(start, index, "paragraph");
  }
}

export function getMarkdownNodes(raw) {
  const { text, bodyStart } = frontmatterBody(raw);
  const body = text.slice(bodyStart);
  const nodes = [];
  let rawOffset = bodyStart;
  const parts = body.split(/(<!-- edgepress:elements -->|<!-- edgepress:notion -->)/g);
  let segmentIndex = 0;
  for (const part of parts) {
    if (part === ELEMENTS_MARKER || part === NOTION_MARKER) {
      rawOffset += part.length;
      segmentIndex++;
      continue;
    }
    if (part) parseSegment(part, rawOffset, segmentIndex, nodes);
    rawOffset += part.length;
  }
  return nodes;
}

export function moveMarkdownNode(raw, node, target, placement = "before") {
  const text = String(raw || "");
  if (!node || !target || node.id === target.id || node.segmentIndex !== target.segmentIndex) return { raw: text, start: node?.start ?? -1 };
  const siblings = getMarkdownNodes(text).filter((item) => item.segmentIndex === node.segmentIndex).sort((a, b) => a.start - b.start);
  const sourceIndex = siblings.findIndex((item) => item.id === node.id);
  const targetIndex = siblings.findIndex((item) => item.id === target.id);
  if (sourceIndex < 0 || targetIndex < 0) return { raw: text, start: node.start };
  const ordered = [...siblings];
  const [source] = ordered.splice(sourceIndex, 1);
  const adjustedTarget = ordered.findIndex((item) => item.id === target.id);
  const destination = adjustedTarget + (placement === "after" ? 1 : 0);
  ordered.splice(destination, 0, source);
  if (ordered.every((item, index) => item.id === siblings[index].id)) return { raw: text, start: node.start };

  const start = siblings[0].start;
  const end = siblings.at(-1).end;
  const gaps = siblings.slice(0, -1).map((item, index) => text.slice(item.end, siblings[index + 1].start));
  let cursor = start;
  let sourceStart = -1;
  let replacement = "";
  for (let index = 0; index < ordered.length; index++) {
    const item = ordered[index];
    if (item.id === node.id) sourceStart = cursor;
    replacement += item.source;
    cursor += item.source.length;
    if (index < gaps.length) {
      replacement += gaps[index];
      cursor += gaps[index].length;
    }
  }
  return { raw: text.slice(0, start) + replacement + text.slice(end), start: sourceStart };
}

export function replaceMarkdownNode(raw, node, replacement) {
  const text = String(raw || "");
  if (!Number.isInteger(node?.start) || !Number.isInteger(node?.end) || node.start < 0 || node.end < node.start || node.end > text.length) return text;
  return text.slice(0, node.start) + String(replacement ?? "") + text.slice(node.end);
}

export function duplicateMarkdownNode(raw, node) {
  const text = String(raw || "");
  if (!Number.isInteger(node?.start) || !Number.isInteger(node?.end) || node.start < 0 || node.end < node.start || node.end > text.length) return text;
  return text.slice(0, node.end) + "\n\n" + node.source + text.slice(node.end);
}
