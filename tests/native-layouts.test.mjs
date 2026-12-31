import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderMarkdown } from "../src/content.js";

test("Canvas containers and editorial home compositions stay inside narrow viewports", async () => {
  const root = new URL("../themes/canvas/assets/", import.meta.url);
  const [theme, designs] = await Promise.all([
    readFile(new URL("theme.css", root), "utf8"),
    readFile(new URL("design-presets.css", root), "utf8")
  ]);
  assert.match(theme, /\.ep-container\s*\{\s*inline-size:\s*min\(100%,\s*calc\(/);
  assert.match(theme, /@media\s*\(max-width:\s*47\.5rem\)[\s\S]*?\.ep-home-layout[\s\S]*?min-inline-size:\s*0/);
  assert.match(theme, /data-ep-design-composition="grid"\]\s+\.ep-home-introduction\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(designs, /html\[data-ep-design\]\s+\.ep-container\s*\{\s*inline-size:\s*min\(100%,\s*calc\(/);
});

test("masthead renders an ordinary heading, image and named actions without page code", () => {
  const { html } = renderMarkdown([
    '{% section layout="masthead" mediaPriority=true %}',
    "# Tools",
    "",
    '{% slot name="media" %}',
    "![External preview](https://example.org/sample.png)",
    "",
    "![A black bear](/bear.png)",
    "",
    "![Another local image](/other.png)",
    '{% /slot %}',
    '{% slot name="actions" %}',
    '{% button label="Projects" href="/projects/" /%}',
    '{% /slot %}',
    '{% /section %}'
  ].join("\n"));
  assert.match(html, /ep-layout--masthead/);
  assert.match(html, /<h1 id="tools">Tools<\/h1>/);
  assert.match(html, /ep-block__slot--media[^>]*>.*?<img[^>]+src="\/bear\.png"/s);
  assert.match(html, /ep-block__slot--actions[^>]*>.*?<a[^>]+href="\/projects\/"/s);
  assert.match(html, /<img[^>]*src="\/bear\.png"[^>]*fetchpriority="high"/);
  assert.doesNotMatch(html, /<img[^>]*src="(?:https:\/\/example\.org\/sample\.png|\/other\.png)"[^>]*fetchpriority/);
  assert.doesNotMatch(html, /<(?:style|script)|\s(?:style|onload)=/i);
});

test("lead rail uses real dates and includes loaded or manual entries", () => {
  const records = [{ title: "Latest release", url: "/new/", summary: "A tested release", date: "2026-11-08", tags: ["duplicate"] }, { title: "Local timestamp", url: "/local/", date: "2026-11-10T00:49:00+08:00" }];
  const { html } = renderMarkdown('{% collection from="posts" layout="lead-rail" title="Recent writing" /%}', {
    language: "en-GB",
    resolveBlockItems: () => records
  });
  assert.match(html, /<h2>Recent writing<\/h2>/);
  assert.match(html, /<time datetime="2026-11-08">8 Nov 2026<\/time>/);
  assert.match(html, /href="\/new\/"/);
  assert.match(html, /<time datetime="2026-11-10T00:49:00\+08:00">10 Nov 2026<\/time>/);
  assert.match(html, /A tested release/);
  assert.doesNotMatch(html, /duplicate/);
  const manual = renderMarkdown([
    '{% collection layout="lead-rail" %}',
    '## Notes',
    '{% entry title="First" href="/first/" %}', 'Short description.', '{% /entry %}',
    '{% entry title="Second" href="/second/" %}', 'Another description.', '{% /entry %}',
    '{% /collection %}'
  ].join("\n")).html;
  assert.match(manual, /ep-block__slot--body[^>]*><h2[^>]*>Notes<\/h2><\/div><div class="[^"]+ep-block__slot--items/);
  assert.ok(manual.indexOf("/first/") < manual.indexOf("/second/"));
});

test("manual and queried collections render entries in the same items slot", () => {
  const manual = renderMarkdown([
    '{% collection layout="archive" title="Manual" %}',
    "Introductory note.",
    '{% entry id="alpha" title="Alpha" %}First record.{% /entry %}',
    "{% /collection %}"
  ].join("\n")).html;
  const automatic = renderMarkdown('{% collection from="posts" layout="archive" title="Automatic" /%}', {
    resolveBlockItems: () => [{ id: "alpha", title: "Alpha", description: "First record." }]
  }).html;
  for (const html of [manual, automatic]) {
    assert.match(html, /ep-layout--archive/);
    assert.match(html, /ep-block__slot--items[^>]*>.*?ep-block--entry/s);
  }
  assert.match(manual, /ep-block__slot--body[^>]*>.*?Introductory note/s);
  assert.doesNotMatch(manual.match(/ep-block__slot--body[^]*?<\/div>/)?.[0] || "", /ep-block--entry/);
});

test("workbench keeps authored reading order and directory labels its landmark", () => {
  const input = [
    '{% section layout="workbench" %}',
    '{% slot name="aside" %}',
    'Privacy details.',
    '{% /slot %}',
    '{% slot name="body" %}',
    '{% mount widget="upload" label="Upload an image" /%}',
    '{% /slot %}',
    '{% /section %}',
    "",
    '{% collection layout="directory" as="nav" label="Places" %}',
    '- [About](/about/)',
    '{% /collection %}'
  ].join("\n");
  const { html } = renderMarkdown(input);
  assert.match(html, /<aside class="[^"]+ep-block__slot--aside"/);
  assert.ok(html.indexOf("Privacy details") < html.indexOf('data-ep-mount="upload"'));
  assert.match(html, /<nav[^>]*aria-label="Places"/);
  assert.match(html, /<ul><li><a href="\/about\/">About<\/a><\/li><\/ul>/);
  assert.throws(() => renderMarkdown('{% section layout="lead-rail" /%}'), /only available for collection/);
  assert.throws(() => renderMarkdown('{% collection layout="workbench" /%}'), /only available for section/);
});
