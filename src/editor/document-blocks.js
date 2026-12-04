const ESCAPE_MARKDOWN = /([\\`*_{}\[\]()#+\-!|>~])/g;

function markdownInline(node) {
  if (node.nodeType === Node.TEXT_NODE) return String(node.nodeValue || "").replace(ESCAPE_MARKDOWN, "\\$1");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const tag = node.tagName.toLowerCase();
  const content = [...node.childNodes].map(markdownInline).join("");
  if (tag === "br") return "  \n";
  if (tag === "img") {
    const src = String(node.getAttribute("src") || "").trim();
    if (!src || !/^(?:https?:|\/|\.\.?\/|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(src)) return "";
    const alt = String(node.getAttribute("alt") || "").replaceAll("]", "\\]");
    return `![${alt}](${src.replaceAll(")", "%29")})`;
  }
  if (tag === "strong" || tag === "b") return `**${content}**`;
  if (tag === "em" || tag === "i") return `*${content}*`;
  if (tag === "del" || tag === "s" || tag === "strike") return `~~${content}~~`;
  if (tag === "code") return `\`${content.replaceAll("`", "\\`")}\``;
  if (tag === "a") {
    const href = String(node.getAttribute("href") || "").trim();
    return href && /^(?:https?:|mailto:|tel:|\/|#)/i.test(href) ? `[${content.replaceAll("]", "\\]")}](${href.replaceAll(")", "%29")})` : content;
  }
  if (tag === "li") return content;
  if (["p", "div", "section"].includes(tag)) return content + "\n";
  return content;
}
function plainEditableText(root) {
  return String(root?.innerText ?? root?.textContent ?? "").replace(/\u00a0/g, " ");
}

export function markdownSourceFromEditable(root, kind, original) {
  if (kind === "divider") return original;
  if (kind === "table") return original;
  if (kind === "code") {
    const language = /^```([^\n]*)/.exec(original)?.[1] || "";
    const code = plainEditableText(root).replace(/\n+$/, "");
    return `\`\`\`${language}\n${code}\n\`\`\``;
  }
  if (kind === "list") {
    const items = root.matches("ul,ol") ? [...root.querySelectorAll(":scope > li")] : [root];
    const ordered = /^\s*\d+\.\s/.test(original);
    const task = /^\s*[-*+]\s+\[[ xX]\]/.test(original);
    return items.map((item, index) => {
      const value = markdownInline(item).trim();
      if (task) return `- [ ] ${value.replace(/^\[[ xX]\]\s*/, "")}`;
      return ordered ? `${index + 1}. ${value}` : `- ${value}`;
    }).join("\n");
  }
  const content = markdownInline(root).replace(/\n+$/, "");
  if (kind === "heading") {
    const prefix = /^#{1,6}\s+/.exec(original)?.[0] || "# ";
    return `${prefix}${content}`;
  }
  if (kind === "quote") return content.split("\n").map((line) => `> ${line}`).join("\n");
  return content;
}

function notionRunTemplate(existing) {
  return Array.isArray(existing) ? existing.find((run) => run?.type === "text" && run.text && typeof run.text === "object") : null;
}

export function notionRichTextFromEditable(root, existing) {
  const template = notionRunTemplate(existing) || { type: "text", text: { content: "", link: null }, annotations: {} };
  const runs = [];
  const push = (content, annotations, href) => {
    if (!content) return;
    const normalized = { ...annotations };
    const previous = runs.at(-1);
    if (previous && JSON.stringify(previous.annotations) === JSON.stringify(normalized) && (previous.text.link?.url || "") === (href || "")) {
      previous.text.content += content;
      previous.plain_text = previous.text.content;
      previous.href = href || null;
      return;
    }
    const link = href ? { url: href } : null;
    runs.push({ ...structuredClone(template), type: "text", text: { ...(template.text || {}), content, link }, plain_text: content, href: href || null, annotations: normalized });
  };
  const walk = (node, inherited = {}) => {
    if (node.nodeType === Node.TEXT_NODE) { push(node.nodeValue || "", inherited.annotations || {}, inherited.href || ""); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "br") { push("\n", inherited.annotations || {}, inherited.href || ""); return; }
    const annotations = { ...(inherited.annotations || {}) };
    if (tag === "strong" || tag === "b") annotations.bold = true;
    if (tag === "em" || tag === "i") annotations.italic = true;
    if (tag === "del" || tag === "s" || tag === "strike") annotations.strikethrough = true;
    if (tag === "u") annotations.underline = true;
    if (tag === "code") annotations.code = true;
    const colorClass = [...node.classList].find((name) => name.startsWith("ep-notion-color-"));
    if (colorClass) annotations.color = colorClass.slice("ep-notion-color-".length);
    const href = tag === "a" ? String(node.getAttribute("href") || inherited.href || "") : inherited.href || "";
    for (const child of node.childNodes) walk(child, { annotations, href });
  };
  walk(root);
  if (!runs.length) return [];
  return runs;
}

export function notionTextIsDirectlyEditable(block) {
  const type = block?.type || Object.keys(block || {}).find((key) => block?.[key] && typeof block[key] === "object");
  if (!["paragraph", "heading_1", "heading_2", "heading_3", "heading_4", "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle", "callout", "code"].includes(type)) return false;
  const data = block?.[type] || {};
  const richText = data.rich_text;
  return !Array.isArray(richText) || richText.every((run) => run?.type === "text" && run.text && typeof run.text.content === "string");
}
