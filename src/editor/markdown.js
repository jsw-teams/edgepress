const ELEMENTS_MARKER = "<!-- edgepress:elements -->";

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
  if (kind === "list") return first.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").replace(/[*`]/g, "").slice(0, 90);
  if (kind === "code") return first.replace(/^```/, "代码").slice(0, 90);
  if (kind === "quote") return first.replace(/^>\s?/, "").replace(/[*`]/g, "").slice(0, 90);
  if (kind === "table") return first.replace(/\|/g, " ").trim().slice(0, 90);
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
  let segmentIndex = 0;
  for (const segment of body.split(ELEMENTS_MARKER)) {
    if (segment) {
      parseSegment(segment, rawOffset, segmentIndex, nodes);
      segmentIndex++;
    }
    rawOffset += segment.length + ELEMENTS_MARKER.length;
  }
  return nodes;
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
