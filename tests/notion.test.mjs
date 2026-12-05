import test from "node:test";
import assert from "node:assert/strict";
import {
  NOTION_BLOCK_TYPES,
  NOTION_BLOCK_WRITE_TYPES,
  NOTION_LEGACY_BLOCK_TYPES,
  NOTION_OBJECT_TYPES,
  normalizeNotionDocument,
  normalizeNotionObjectGraph,
  notionBlocksToMarkdown,
  notionObjectType,
  renderNotionBlocks
} from "../src/notion.js";
import { assertAccessibleHtml } from "../src/accessibility.js";
import { registerElementType, renderElementTree } from "../src/blocks.js";
import enEditor from "../src/editor/locales/en.js";
import zhCNEditor from "../src/editor/locales/zh-CN.js";
import zhTWEditor from "../src/editor/locales/zh-TW.js";
import jaEditor from "../src/editor/locales/ja.js";
import { isNotionBlockRecord, notionBlocksFromImport, notionObjectRecords, synchronizeNotionSourceObject } from "../src/editor/notion.js";

const richText = [{
  type: "text",
  text: { content: "Example text", link: null },
  plain_text: "Example text",
  href: null,
  annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" }
}];

function block(type, data = {}, extra = {}) {
  return { object: "block", id: `block-${type}`, type, [type]: data, ...extra };
}

test("Notion response and object types are represented without dropping unknown response fields", () => {
  assert.equal(NOTION_BLOCK_TYPES.length, 36);
  assert.ok(NOTION_BLOCK_TYPES.every((entry) => entry.type && typeof entry.apiCreatable === "boolean" && typeof entry.editorCreatable === "boolean"));
  assert.equal(NOTION_BLOCK_TYPES.find((entry) => entry.type === "unsupported").editorCreatable, false);
  assert.deepEqual(NOTION_LEGACY_BLOCK_TYPES.map((entry) => entry.type), ["transcription"]);
  assert.equal(NOTION_LEGACY_BLOCK_TYPES[0].editorCreatable, false);
  const meetingNotes = NOTION_BLOCK_TYPES.find((entry) => entry.type === "meeting_notes");
  assert.equal(meetingNotes.apiCreatable, true);
  assert.equal(meetingNotes.apiUpdatable, false);
  assert.match(meetingNotes.apiCreateOperation, /\/v1\/blocks\/meeting_notes/);
  assert.equal(meetingNotes.editorCreatable, false, "meeting notes are generated response blocks, not generic canvas insertions");
  const template = NOTION_BLOCK_TYPES.find((entry) => entry.type === "template");
  assert.equal(template.editorCreatable, true);
  assert.equal(template.apiCreatable, false);
  assert.match(template.apiCreateOperation, /not-supported/);
  assert.equal(NOTION_BLOCK_WRITE_TYPES.length, 30);
  assert.ok(NOTION_BLOCK_TYPES.filter((entry) => entry.editorCreatable).every((entry) => entry.apiCreatable || entry.type === "template"));
  for (const type of ["child_page", "child_database", "link_preview", "meeting_notes", "unsupported"]) {
    assert.equal(NOTION_BLOCK_TYPES.find((entry) => entry.type === type).editorCreatable, false);
  }
  assert.ok(NOTION_OBJECT_TYPES.includes("data_source"));
  assert.ok(NOTION_OBJECT_TYPES.includes("unfurl_attribute"));
  const source = {
    object: "list",
    results: [
      { object: "page", id: "page-1", icon: { type: "custom_emoji", custom_emoji: { id: "emoji-1" } }, future_page_field: { preserved: true } },
      { object: "block", id: "block-1", type: "paragraph", paragraph: { rich_text: richText, future_block_field: "keep me" } }
    ],
    has_more: false,
    future_envelope_field: [1, 2, 3]
  };
  const graph = normalizeNotionObjectGraph(source);
  assert.equal(notionObjectType(graph.records[0]), "page");
  assert.equal(graph.records[0].future_page_field.preserved, true);
  assert.equal(graph.records[1].paragraph.future_block_field, "keep me");
  assert.deepEqual(graph.raw, source);
  assert.deepEqual(graph.raw.future_envelope_field, [1, 2, 3]);
});

test("Notion object lists separate content blocks from page and other object records", () => {
  const page = { object: "page", id: "page-1", title: "A page", future_page_field: { keep: true } };
  const first = block("paragraph", { rich_text: richText }, { id: "block-1" });
  const second = block("paragraph", { rich_text: richText }, { id: "block-2" });
  const source = { object: "list", type: "page", results: [page], has_more: true, next_cursor: "cursor-1" };
  assert.deepEqual(notionBlocksFromImport(source), []);
  assert.deepEqual(notionObjectRecords(source), [page]);
  assert.equal(isNotionBlockRecord(page), false);
  assert.equal(isNotionBlockRecord(first), true);

  const mixed = { object: "list", type: "block", results: [first, page, second], has_more: true, next_cursor: "cursor-2", future_envelope_field: "keep" };
  assert.deepEqual(notionBlocksFromImport(mixed), [first, second]);
  const editedSecond = { ...second, paragraph: { rich_text: [{ ...richText[0], text: { content: "edited" }, plain_text: "edited" }], future_block_field: true } };
  const added = block("quote", { rich_text: richText }, { id: "block-3" });
  const exported = synchronizeNotionSourceObject(mixed, [editedSecond, added]);
  assert.equal(exported.has_more, true);
  assert.equal(exported.next_cursor, "cursor-2");
  assert.equal(exported.future_envelope_field, "keep");
  assert.deepEqual(exported.results, [editedSecond, page, added]);
  assert.deepEqual(exported.results[1].future_page_field, { keep: true });
  assert.equal(mixed.results[0].paragraph.rich_text[0].plain_text, "Example text");

  const deleted = synchronizeNotionSourceObject(mixed, [editedSecond]);
  assert.deepEqual(deleted.results, [editedSecond, page]);
  const singleDeleted = synchronizeNotionSourceObject(first, []);
  assert.deepEqual(singleDeleted.results, []);
  const emptied = synchronizeNotionSourceObject({ object: "list", type: "block", results: [], has_more: false }, []);
  assert.deepEqual(emptied.results, []);
});

test("Notion blocks retain source data through normalization, Markdown view, and JSON sidecar export", () => {
  const source = {
    object: "list",
    results: [block("paragraph", { rich_text: richText, future_property: { keep: true } }, { id: "source-id" })],
    has_more: false,
    next_cursor: null
  };
  const document = normalizeNotionDocument(source);
  assert.equal(document.blocks[0].id, "source-id");
  assert.deepEqual(document.blocks[0].paragraph.future_property, { keep: true });
  assert.equal(document.has_more, false);
  assert.equal(document.next_cursor, null);
  assert.match(notionBlocksToMarkdown(document.blocks), /Example text/);
  assert.deepEqual(document.blocks[0], source.results[0]);
});

test("Notion Markdown export uses supported block tags, groups tabs and lists, and escapes source markup", () => {
  const unsafeText = "<" + "svg onload=alert(1)>";
  const blocks = [
    block("paragraph", { rich_text: [{ type: "text", text: { content: unsafeText }, plain_text: unsafeText }] }),
    block("bulleted_list_item", { rich_text: richText }, { children: [block("paragraph", { rich_text: richText })] }),
    block("tab", { title: "First", icon: { emoji: "📄" } }),
    block("tab", { title: "Second" }),
    block("meeting_notes", { title: "Review", attendees: [{ id: "user-1" }], notes: richText, summary: "Decisions" })
  ];
  const markdown = notionBlocksToMarkdown(blocks);
  assert.match(markdown, /&lt;svg onload=alert/);
  assert.doesNotMatch(markdown, /<svg\b/i);
  assert.match(markdown, /<ul><li>Example text\nExample text<\/li><\/ul>/);
  assert.match(markdown, /<tabs>[\s\S]*<tab icon="📄">First<\/tab>[\s\S]*<tab>Second<\/tab>[\s\S]*<\/tabs>/);
  assert.match(markdown, /<meeting-notes attendees="user:\/\/user-1">Review<meeting-notes-section-notes>Example text<\/meeting-notes-section-notes><meeting-notes-section-summary>Decisions<\/meeting-notes-section-summary><\/meeting-notes>/);
});

test("Notion rich-text annotation colors are localized and rendered with safe links", () => {
  const colorKeys = Object.keys(enEditor.notionColors).sort();
  assert.equal(colorKeys.length, 19);
  for (const locale of [zhCNEditor, zhTWEditor, jaEditor]) {
    assert.deepEqual(Object.keys(locale.notionColors).sort(), colorKeys);
    for (const key of ["notionBold", "notionItalic", "notionStrikethrough", "notionUnderline", "notionCode", "notionColor", "notionLinkUrl"]) {
      assert.ok(locale[key], `missing ${key} locale`);
    }
  }
  const source = block("paragraph", { rich_text: [{
    type: "text",
    text: { content: "formatted", link: { url: "https://example.test/read" } },
    annotations: { bold: true, italic: true, color: "blue_background" },
    plain_text: "formatted",
    href: "https://example.test/read"
  }] });
  const html = renderNotionBlocks([source], { language: "en" });
  assert.match(html, /<a href="https:\/\/example\.test\/read"[^>]*><span class="ep-notion-color-blue_background"><em><strong>formatted<\/strong><\/em><\/span><\/a>/);
  const unsafe = block("paragraph", { rich_text: [{
    type: "text", text: { content: "unsafe", link: { url: "javascript:alert(1)" } },
    plain_text: "unsafe", href: "javascript:alert(1)"
  }] });
  assert.doesNotMatch(renderNotionBlocks([unsafe]), /javascript:/i);
});

test("Notion meeting notes use current API attendee IDs and safe view links", () => {
  const source = block("meeting_notes", {
    title: [{ plain_text: "Recorded review" }],
    calendar_event: { attendees: ["user-1", "user-2"] },
    children: { summary_block_id: "summary-1", notes_block_id: "notes-1" }
  }, { url: "https://www.notion.so/workspace/meeting-1" });
  const markdown = notionBlocksToMarkdown([source]);
  assert.match(markdown.trim(), /^<meeting-notes attendees="user:\/\/user-1,user:\/\/user-2" view-url="https:\/\/www\.notion\.so\/workspace\/meeting-1">Recorded review<\/meeting-notes>$/);
  assert.doesNotMatch(notionBlocksToMarkdown([block("meeting_notes", { title: "Unsafe", view_url: "javascript:alert(1)" })]), /javascript:/i);
});

test("Notion tab blocks follow the current paragraph-child shape and keep editor markers out of production HTML", () => {
  const tabItem = block("paragraph", { rich_text: richText, icon: { type: "emoji", emoji: "📘" } }, {
    id: "tab-label-1",
    children: [block("paragraph", { rich_text: [{ ...richText[0], plain_text: "Tab content" }] }, { id: "tab-content-1" })]
  });
  const source = block("tab", {}, { id: "tab-container-1", children: [tabItem] });
  const markdown = notionBlocksToMarkdown([source]);
  assert.match(markdown, /<tabs>\s*<tab icon="📘">Example text\s+Tab content<\/tab>\s*<\/tabs>/);

  const productionHtml = renderNotionBlocks([source], { language: "en" });
  assert.match(productionHtml, /<fieldset[^>]*class="ep-notion-tabs"/);
  assert.match(productionHtml, /type="radio"[^>]*aria-controls="ep-notion-tabs-tab-container-1-1-panel-1"/);
  assert.match(productionHtml, /<label[^>]*id="ep-notion-tabs-tab-container-1-1-label-1"[^>]*for="ep-notion-tabs-tab-container-1-1-input-1"/);
  assert.match(productionHtml, /role="region" aria-labelledby="ep-notion-tabs-tab-container-1-1-label-1"/);
  assert.doesNotMatch(productionHtml, /data-ep-id=/);
  const editorHtml = renderNotionBlocks([source], { language: "en", editorPreview: true });
  assert.match(editorHtml, /data-ep-id="tab-container-1"/);
  assert.match(editorHtml, /data-ep-id="tab-label-1"/);
  const page = `<html lang="en"><body><a href="#main-content">Skip</a><main id="main-content"><h1>Tab test</h1>${productionHtml}</main></body></html>`;
  assert.doesNotThrow(() => assertAccessibleHtml(page, "/tabs/"));
});

test("all Notion block types render semantic, accessible markup without inserting SVG", () => {
  const types = [
    "paragraph", "heading_1", "heading_2", "heading_3", "heading_4",
    "bulleted_list_item", "numbered_list_item", "quote", "to_do", "toggle",
    "template", "synced_block", "child_page", "child_database", "equation", "code",
    "callout", "divider", "breadcrumb", "table_of_contents", "tab", "column_list",
    "column", "link_to_page", "table", "table_row", "meeting_notes", "embed",
    "bookmark", "image", "video", "pdf", "file", "audio", "link_preview", "unsupported"
  ];
  const examples = [
    ["paragraph", { rich_text: richText }],
    ["heading_1", { rich_text: richText }],
    ["heading_2", { rich_text: richText }],
    ["heading_3", { rich_text: richText }],
    ["heading_4", { rich_text: richText }],
    ["bulleted_list_item", { rich_text: richText }],
    ["numbered_list_item", { rich_text: richText }],
    ["quote", { rich_text: richText }],
    ["to_do", { rich_text: richText, checked: false }],
    ["toggle", { rich_text: richText }],
    ["template", { rich_text: richText }],
    ["synced_block", { synced_from: null }],
    ["child_page", { title: "Child page" }],
    ["child_database", { title: "Child database" }],
    ["equation", { expression: "x + 1" }],
    ["code", { rich_text: richText, language: "javascript" }],
    ["callout", { rich_text: richText, icon: { type: "emoji", emoji: "💡" } }],
    ["divider", {}],
    ["breadcrumb", {}],
    ["table_of_contents", {}],
    ["tab", { title: "Tab" }],
    ["column_list", {}],
    ["column", {}],
    ["link_to_page", { type: "page_id", page_id: "page-2" }],
    ["table", { table_width: 2, has_column_header: true, has_row_header: false }, { children: [block("table_row", { cells: [richText, richText] })] }],
    ["table_row", { cells: [richText, richText] }],
    ["meeting_notes", { title: "Meeting", rich_text: richText }],
    ["embed", { url: "https://example.test/embed", caption: richText }],
    ["bookmark", { url: "https://example.test/bookmark", caption: richText }],
    ["image", { type: "external", external: { url: "https://example.test/image.webp" }, caption: richText }, { edgepress_alt: "Example illustration" }],
    ["video", { type: "external", external: { url: "https://example.test/video.mp4" }, caption: richText }, { edgepress_accessible_name: "Example video" }],
    ["pdf", { type: "external", external: { url: "https://example.test/file.pdf" }, caption: richText }],
    ["file", { type: "external", external: { url: "https://example.test/file.bin" }, caption: richText }],
    ["audio", { type: "external", external: { url: "https://example.test/audio.mp3" }, caption: richText }, { edgepress_accessible_name: "Example audio" }],
    ["link_preview", { url: "https://example.test/preview", caption: richText }],
    ["unsupported", { block_type: "future_block", future_response_field: { id: 7 } }]
  ];
  assert.deepEqual(examples.map(([type]) => type), types);
  const source = examples.map(([type, data, extra]) => block(type, data, extra));
  const html = renderNotionBlocks(source, {
    language: "en",
    pageTitle: "Current page",
    toc: [{ id: "chapter", text: "Chapter", level: 2 }]
  });
  assert.doesNotMatch(html, /<svg\b/i);
  assert.match(html, /<nav[^>]*aria-label="Breadcrumb"/);
  assert.match(html, /<nav[^>]*aria-label="Table of contents"/);
  assert.match(html, /<th scope="col">/);
  assert.match(html, /<img[^>]*alt="Example illustration"/);
  assert.match(html, /<video[^>]*aria-label="Example video"/);
  assert.match(html, /<audio[^>]*aria-label="Example audio"/);
  assert.match(html, /data-notion-type="unsupported"/);
  const page = `<html lang="en"><body><a href="#main-content">Skip to content</a><main id="main-content"><h1>Notion test</h1>${html}</main></body></html>`;
  assert.doesNotThrow(() => assertAccessibleHtml(page, "/notion-test/"));
});

test("Tabler icon spans are accessible and custom renderers cannot inject SVG elements", () => {
  const icons = renderElementTree({ elements: [
    { id: "decorative-icon", type: "icon", props: { name: "upload" } },
    { id: "named-icon", type: "icon", props: { name: "search", "aria-label": "Search" } }
  ] }).html;
  assert.match(icons, /<span[^>]*ti-upload[^>]*aria-hidden="true"/);
  assert.match(icons, /<span[^>]*ti-search[^>]*aria-label="Search"[^>]*role="img"/);
  assert.doesNotMatch(icons, /<svg\b/i);
  const injectedMarkup = "<" + "svg></svg>";
  const pageWithInjectedMarkup = `<html lang="en"><body><a href="#main">Skip</a><main id="main"><h1>Page</h1>${injectedMarkup}</main></body></html>`;
  assert.throws(() => assertAccessibleHtml(pageWithInjectedMarkup, "/"), /inline SVG/);

  const injectedElement = "<" + "svg viewBox=\"0 0 1 1\"></svg>";
  const unregister = registerElementType("x-svg-injection-test", () => injectedElement);
  try {
    assert.throws(() => renderElementTree({ elements: [{ id: "unsafe-svg", type: "x-svg-injection-test" }] }), /cannot emit inline SVG/);
  } finally { unregister(); }
});

test("form elements require an accessible name and apply the editor-provided label", () => {
  assert.throws(() => renderElementTree({ elements: [
    { id: "unnamed-search", type: "input", props: { inputType: "search" } }
  ] }), /needs an accessible name/);
  const html = renderElementTree({ elements: [
    { id: "named-search", type: "input", props: { inputType: "search", accessibleName: "Search pages" } }
  ] }).html;
  assert.match(html, /<input[^>]*aria-label="Search pages"/);
});

test("unknown response blocks stay visible and retain their unrecognized fields", () => {
  const responseOnly = block("future_block", { raw_value: "preserved" }, { future_response_field: { id: 7 } });
  const normalized = normalizeNotionDocument([responseOnly]);
  assert.deepEqual(normalized.blocks[0], responseOnly);
  const html = renderNotionBlocks(normalized.blocks, { language: "en" });
  assert.match(html, /data-notion-type="future_block"/);
  assert.match(html, /class="ep-notion-response"/);
  assert.match(html, /future_response_field/);
  assert.match(html, /raw_value/);
});

test("Notion tab children use the official tab.children response shape", () => {
  const source = block("tab", { children: [block("paragraph", { rich_text: richText }, { id: "tab-child" })] }, { id: "tab-parent" });
  const normalized = normalizeNotionDocument([source]);
  assert.equal(normalized.blocks[0].tab.children[0].id, "tab-child");
  assert.match(renderNotionBlocks(normalized.blocks, { language: "en" }), /Example text/);
});
