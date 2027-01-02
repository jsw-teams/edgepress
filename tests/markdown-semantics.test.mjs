import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../src/markdown.js";
import { parseMarkdown } from "../src/markdown-parser.js";

const html = source=>renderMarkdown(source,{language:"zh-sg"}).html;

test("delimiter runs pair single-character labels without bleeding into neighboring prose",()=>{
  assert.equal(html("按 **H** 看部件，按 **V** 切视角。"),"<p>按 <strong>H</strong> 看部件，按 <strong>V</strong> 切视角。</p>");
  assert.equal(html("a_b_c ***d*** **e *f* `g`** ~~_h_~~"),"<p>a_b_c <em><strong>d</strong></em> <strong>e <em>f</em> <code>g</code></strong> <del><em>h</em></del></p>");
  assert.equal(html("`` ` `` **a *b*** \\*not\\*\nend  \nnext"),"<p><code>`</code> <strong>a <em>b</em></strong> *not* end<br>next</p>");
  assert.equal(html("fake \0EPINL1\0"),"<p>fake \uFFFDEPINL1\uFFFD</p>");
});
test("reference links support forward declarations and inline code never contributes definitions",()=>{
  const result = renderMarkdown("[**A**][ITEM] [item][] [item]\n\n```md\n[item]: /wrong/\n```\n\n[item]: </a (b)> 'First'\n[item]: /other/");
  assert.equal(result.html.match(/href="\/a%20\(b\)" title="First"/g).length,3);
  assert.deepEqual(result.links,["/a%20(b)"]);
  assert.match(html("[![the *red* **fan**](fan.webp)](part\\(A\\).html)"),/<a href="part\(A\).html"><img src="fan.webp" alt="the red fan"/);
  assert.equal((html("[outer [inner](/ok/)](/bad/)").match(/<a /g)||[]).length,1);
  assert.match(html("<dev@example.org> &amp; <https://example.org/>"),/href="mailto:dev@example.org".+&amp; <a href="https:/);
  assert.doesNotMatch(html("[unsafe](java&#x73;cript:test) [x](//other.example) ![X](data:text/html,hi)"), /(?:href|src)=/);
});
test("block parsing protects fences, code pipes, lists, and literal hash suffixes",()=>{
  const source="## C#\n\nNext\n---\n\nA | B\n:-|-:\n`a | b` | `c\\|d`\n1|\n\n0. first\n   - [ ] check\n1. next";
  const {toc,html:body}=renderMarkdown(source,{language:"zh-cn"});
  assert.deepEqual(toc.map(item=>item.text),["C#","Next"]);
  assert.match(body,/<code>a \| b<\/code>.*<code>c\|d<\/code>/);
  assert.match(body,/<ol start="0"><li>first<ul>.*aria-label="待完成"/);
  assert.match(html("    {% missing /%}\n    code"),/<code[^>]+>\{% missing \/%\}\ncode/);
  assert.match(html("  ~~~js\n  let x;\n  ~~~"),/>let x;<\/code>/);
});
test("references remain unique and reachable for repeated notes and numbered headings",()=>{
  const source="## X\n## X-2\n## X\n\nSee[^a] again[^a], missing[^z].\n\n[^a]: example\n[^unused]: spare";
  const body=html(source);
  const ids=[...body.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.includes("x-3"));
  assert.match(body,/href="#fnref-a-2"/);
  assert.match(body,/missing\[\^z\]/);
  for (const [,id] of body.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id));
  assert.throws(()=>html("[^id]: a\n[^id]: b"),/Duplicate footnote/);
});
test("component syntax is quote-aware and errors include a location",()=>{
  assert.match(html('A {% badge label="50%} off" /%} B'),/>50%} off<\/span>/);
  assert.match(html("{% badge label='Sam''s' /%}"),/>Sam&#39;s<\/span>/);
  assert.throws(()=>parseMarkdown('text\n{% badge constructor="x" /%}',"file.md"),/file\.md: line 2/);
  assert.throws(()=>parseMarkdown('{% section %}\n{% /section id="a" %}'),/Closing components/);
  assert.throws(()=>parseMarkdown("> ".repeat(90)+"text"),/nesting/);
  assert.throws(()=>parseMarkdown("x"+"*".repeat(250)+"a"+"*".repeat(250)),/nesting/);
});
test("long unmatched brackets and backtick sequences remain literal",()=>{
  const line="Start "+"[".repeat(20000)+Array.from({length:400},(_,i)=>"b"+"`".repeat(i+1)).join("");
  assert.equal(html(line),"<p>"+line+"</p>");
});
test("standalone <!--more--> excerpt markers are stripped outside code fences",()=>{
  const rendered = html("Intro paragraph.\n\n<!--more-->\n\nBody paragraph.\n\n```md\n<!--more-->\n```");
  assert.match(rendered, /<p>Intro paragraph\.<\/p><p>Body paragraph\.<\/p>/);
  assert.doesNotMatch(rendered, /<p>&lt;!--more--&gt;<\/p>/);
  assert.match(rendered, /&lt;!--more--&gt;<\/code>/);
});
