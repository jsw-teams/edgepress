import test from "node:test";
import assert from "node:assert/strict";
import { applyAgentOperations } from "../src/agent-api.js";

test("agent operations edit Markdown, interaction rules, animation data, and Notion blocks without mutating context", () => {
  const source = {
    raw: "---\ntitle: Agent page\n---\n\nOriginal paragraph.\n",
    blocks: {
      version: 1,
      design: { breakpoints: { mobile: 640, tablet: 960 } },
      elements: [{ id: "button-1", type: "button", props: { text: "Open" }, children: [] }],
      notion: { version: 1, format: "notion-document", blocks: [{ id: "paragraph-1", type: "paragraph", paragraph: { rich_text: [] } }] }
    }
  };
  const result = applyAgentOperations(source, [
    { type: "markdown.append", markdown: "## Agent note" },
    { type: "element.update", id: "button-1", props: { text: "Show panel" }, fields: {
      interactions: [{ trigger: { type: "click", target: "self" }, actions: [{ type: "show", target: "#panel" }] }],
      animation: { duration: 420, tracks: [{ target: "#panel", property: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }] }
    } },
    { type: "notion.block.update", id: "paragraph-1", block: { type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: "Edited locally" } }] } } }
  ]);
  assert.match(result.raw, /Original paragraph\.\n\n## Agent note/);
  assert.equal(result.blocks.elements[0].props.text, "Show panel");
  assert.equal(result.blocks.elements[0].interactions[0].actions[0].target, "#panel");
  assert.equal(result.blocks.elements[0].animation.tracks[0].keyframes.length, 2);
  assert.equal(result.blocks.notion.blocks[0].paragraph.rich_text[0].text.content, "Edited locally");
  assert.equal(source.blocks.elements[0].interactions, undefined);
  assert.equal(source.blocks.notion.blocks[0].paragraph.rich_text.length, 0);
});

test("agent operations protect element identity, child ownership, and missing targets", () => {
  const document = { raw: "Page text", blocks: { elements: [{ id: "root", type: "container", props: {}, children: [] }] } };
  assert.throws(() => applyAgentOperations(document, [{ type: "element.update", id: "root", fields: { id: "changed" } }]), /id field cannot be changed/);
  assert.throws(() => applyAgentOperations(document, [{ type: "element.update", id: "root", fields: { children: [] } }]), /children field cannot be changed/);
  assert.throws(() => applyAgentOperations(document, [{ type: "element.update", id: "missing", props: {} }]), /Element was not found/);
});
