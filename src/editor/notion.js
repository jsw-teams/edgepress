const NOTION_BLOCK_TYPES = new Set([
  "paragraph", "heading_1", "heading_2", "heading_3", "heading_4",
  "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle",
  "template", "synced_block", "child_page", "child_database", "equation", "code",
  "callout", "divider", "breadcrumb", "table_of_contents", "tab", "column_list",
  "column", "link_to_page", "table", "table_row", "meeting_notes", "embed",
  "bookmark", "image", "video", "pdf", "file", "audio", "link_preview",
  "unsupported", "transcription"
]);

export function isNotionBlockRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (Object.hasOwn(value, "object")) return value.object === "block";
  if (typeof value.type === "string" && NOTION_BLOCK_TYPES.has(value.type)) return true;
  return [...NOTION_BLOCK_TYPES].some((type) => Object.hasOwn(value, type));
}

export function notionBlocksFromImport(value) {
  if (Array.isArray(value)) return value.filter(isNotionBlockRecord);
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value.blocks)) return value.blocks.filter(isNotionBlockRecord);
  if (Array.isArray(value.results)) return value.results.filter(isNotionBlockRecord);
  if (Array.isArray(value.records)) return value.records.filter(isNotionBlockRecord);
  if (isNotionBlockRecord(value)) return [value];
  if (value.object === "page" && Array.isArray(value.children)) return value.children.filter(isNotionBlockRecord);
  return [];
}

export function notionObjectRecords(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value.records)) return value.records;
  if (Array.isArray(value.results)) return value.results;
  return [value];
}

function synchronizeBlockRecords(records, blocks, emptyMeansBlockList = false) {
  const source = Array.isArray(records) ? records : [];
  const edited = Array.isArray(blocks) ? blocks : [];
  const blockSlots = source.flatMap((item, index) => isNotionBlockRecord(item) ? [index] : []);
  if (!blockSlots.length) return source.length || !emptyMeansBlockList ? source : edited;
  if (source.every(isNotionBlockRecord)) return edited;

  const output = [];
  let editedIndex = 0;
  const lastBlockSlot = blockSlots.at(-1);
  for (let index = 0; index < source.length; index++) {
    const item = source[index];
    if (!isNotionBlockRecord(item)) output.push(item);
    else if (editedIndex < edited.length) output.push(edited[editedIndex++]);
    if (index === lastBlockSlot && editedIndex < edited.length) output.push(...edited.slice(editedIndex));
  }
  return output;
}

export function synchronizeNotionSourceObject(value, blocks) {
  blocks = Array.isArray(blocks) ? blocks : [];
  if (Array.isArray(value)) return synchronizeBlockRecords(value, blocks, true);
  if (!value || typeof value !== "object") return value;
  const source = structuredClone(value);
  if (source.object === "block") {
    if (blocks.length === 1) Object.assign(source, structuredClone(blocks[0]));
    else return { object: "list", type: "block", results: structuredClone(blocks), has_more: false, next_cursor: null };
  } else if (source.object === "page" && Array.isArray(source.children)) {
    source.children = structuredClone(blocks);
  } else if (Array.isArray(source.results)) {
    source.results = synchronizeBlockRecords(source.results, blocks, source.type === "block");
  } else if (Array.isArray(source.records)) {
    source.records = synchronizeBlockRecords(source.records, blocks, true);
  } else if (Array.isArray(source.blocks)) {
    source.blocks = synchronizeBlockRecords(source.blocks, blocks, true);
  }
  return source;
}
