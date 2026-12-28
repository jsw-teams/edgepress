import test from "node:test";
import assert from "node:assert/strict";
import { minifyCss } from "../src/content.js";

test("CSS compaction preserves whitespace before a descendant pseudo-class", () => {
  assert.equal(minifyCss(".toolbar :is(button, summary) { color: red; }"), ".toolbar :is(button,summary){color:red}");
  assert.equal(minifyCss("@media (max-width: 420px) { .toolbar :focus-visible { outline: 2px solid currentColor; } }"), "@media (max-width:420px){.toolbar :focus-visible{outline:2px solid currentColor}}");
  assert.equal(minifyCss(".toolbar:hover > summary { color: green; }"), ".toolbar:hover>summary{color:green}");
  assert.equal(minifyCss(".toolbar :where(.icon)::before { content: ''; }"), ".toolbar :where(.icon)::before{content:''}");
});

test("CSS compaction preserves string contents and escaped quotes", () => {
  const input = `.badge::before { content: "a  b \\"c\\" /* text */"; }`;
  assert.equal(minifyCss(input), `.badge::before{content:"a  b \\"c\\" /* text */"}`);
});
