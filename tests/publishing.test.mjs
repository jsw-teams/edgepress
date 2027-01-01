import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildSite } from "../src/build.js";
import { compileTemplate, renderTemplate } from "../src/theme-engine.js";
import { validateSiteConfig } from "../src/config.js";
import { formatDocumentUrl } from "../src/permalinks.js";
import { parseFrontmatter, parseYaml } from "../src/content.js";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "ep-release-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = { site: { title: "Notes", language: "en", url: "https://notes.example" }, components: { search: false } };
  await mkdir(join(root, "content", "posts"), { recursive: true });
  await mkdir(join(root, "components"));
  const write = (name, text) => writeFile(join(root, name), text);
  const output = name => readFile(join(root, "dist", name, "index.html"), "utf8");
  return { root, config, write, output, build: options => buildSite(config, root, options) };
}

test("a failed publish preserves the last good output even if a hook fails after rendering", async t => {
  const { root, build, write, output } = await fixture(t);
  await write("content/posts/news.md", "First release");
  const result = await build();
  assert.equal(result.outputDir, join(root, "dist"));
  const first = await output("posts/news");
  await write("content/posts/news.md", "Replacement");
  await write("components/hooks.mjs", 'export function register(api){api.addFilter("afterBuild",()=>{throw Error("validation failed")})}');
  await assert.rejects(build(), /validation failed/);
  assert.equal(await output("posts/news"), first);
  assert.ok(!(await readdir(root)).some(entry => entry.startsWith(".edgepress-release-")));
  await rm(join(root, "components/hooks.mjs"));
  await build();
  assert.match(await output("posts/news"), /Replacement/);
});

test("publication rejects conflicting routes and protects unrelated directories", async t => {
  const { root, config, write, build } = await fixture(t);
  await write("content/posts/one.md", "---\nurl: /same/\n---\nfirst");
  await write("content/posts/two.md", "---\nurl: /SAME/\n---\nsecond");
  await assert.rejects(build(), /Duplicate output route/);
  await mkdir(join(root, "originals"));
  await write("originals/valuable.txt", "keep");
  config.build = { outputDir: "originals" };
  await assert.rejects(build(), /non-empty/);
  assert.equal(await readFile(join(root, "originals/valuable.txt"), "utf8"), "keep");
  config.build = { outputDir: "content" };
  await assert.rejects(build(), /overlaps/);
});

test("incremental compilation isolates identical sources, file-dependent filters and overrides", async t => {
  const { root, write, output, build } = await fixture(t);
  await write("components/by-file.mjs", 'import {basename} from "node:path";export function register(api){api.addFilter("beforeRender",(body,{file})=>body+" from "+basename(file))}');
  for (const name of ["one","two"]) await write("content/posts/" + name + ".md", "same");
  await build();
  await build();
  assert.match(await output("posts/one"), /same from one.md/);
  assert.match(await output("posts/two"), /same from two.md/);
  await build({ overrides: new Map([[join(root,"content/posts/two.md"),{ raw:"Preview" }]]) });
  assert.match(await output("posts/two"), /Preview from two.md/);
});

test("templates do not re-interpret content and resolve mixed nested scopes lazily", () => {
  let count = 0;
  const helpers = { unused: () => count++ };
  const render = compileTemplate("{{#each rows}}{{#if live}}{{#unless hidden}}{{../unit}} {{name}} {{@root.unit}}{{else}}hidden{{/unless}}{{else}}{{helper:unused}}{{/if}}{{else}}empty{{/each}}");
  assert.equal(render({unit:"min",rows:[{live:true,unit:"hour",name:"<&"}]}, {}, helpers), "min &lt;&amp; min");
  assert.equal(render({rows:[]}), "empty");
  assert.equal(count, 0);
  assert.equal(renderTemplate("{{slot:hero}} {{{body}}} {{value}}",
    { body:"{{value}}", value:"{{helper:unused}}" }, { hero:"{{#each x}}{{/each}}" }, helpers),
    "{{#each x}}{{/each}} {{value}} {{helper:unused}}");
  assert.throws(() => compileTemplate("{{#if rows}}\n{{/each}}"), /line 2/);
  assert.throws(() => compileTemplate("{{#each rows}}"), /Unclosed/);
  assert.throws(() => renderTemplate("{{helper:toString}}",{}), /not registered/);
});

test("origins, media, locales, canonical routes and frontmatter are validated consistently", () => {
  for (const url of ["https://example.org/sub/", "https://user@example.org", "https://example.org/?id=1"]) {
    assert.throws(() => validateSiteConfig({site:{url}}), /origin/);
  }
  assert.throws(() => validateSiteConfig({site:{},i18n:{defaultLanguage:"../en"}}), /language tag/);
  assert.throws(() => validateSiteConfig({site:{},navigation:[{label:"unsafe",url:"javascript:void(0)"}]}), /Unsafe/);
  assert.throws(() => validateSiteConfig({site:{},components:{music:{enabled:true,tracks:[{src:"data:text/html,x"}]}}}), /Unsafe/);
  for (const explicit of ["/a/%2e%2e/", "/./", "/x%5cy/", "/%2f/", "/foo%00/", "/a./"]) {
    assert.throws(() => formatDocumentUrl({explicit}), /Invalid document URL/);
  }
  assert.deepEqual(parseFrontmatter("\ufeff---\r\n---\r\nbody"), { data: {}, body:"body" });
  assert.deepEqual(parseYaml("links:\n  - https://example.org/a"), { links: ["https://example.org/a"] });
});

test("post and generator resources follow actual rendered elements, including multi-line tags", async t => {
  const { config, write, output, build } = await fixture(t);
  config.theme = { design: { preset: "swiss-editorial", layout: "free-composition" }, contexts: { archive: { navigation: "archive-ledger" } } };
  config.components.toc = { enabled: true, depth: 4 };
  await write("content/posts/demo.md", "---\ntitle: Topic\n---\nBody\n\n## Topic\n\n### Deep\n\n#### Last\n\nMore.");
  const block = '<div class="ep-code-block"><div\n class="ep-code-bar"></div><pre><code>one</code></pre></div>';
  await write("components/generator.mjs", `export function register(api) {
    api.addGenerator("samples", () => [{ url: "/demo/", layout: "page", title: "Code", html: ${JSON.stringify(block)} }]);
  }`);
  await build();
  const post = await output("posts/demo");
  assert.match(post, /data-ep-design-layout="long-read"/);
  assert.match(post, /<li class="level-4">/);
  assert.match(post, /<h2 id="topic">Topic<\/h2>/);
  assert.doesNotMatch(post, /src="\/assets\/ep-code\./);
  assert.match(await output("demo"), /src="\/assets\/ep-code\./);
  const archive = await output("archives");
  assert.match(archive, /data-ep-design-navigation="archive-ledger"/);
  assert.match(archive, /data-ep-design="swiss-editorial"/);
});
