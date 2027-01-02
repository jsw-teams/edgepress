import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderMarkdown } from "../src/markdown.js";
import { chunkAsset, CLOUDFLARE_CDN_MAX_CACHE_BYTES } from "../src/chunking.js";

test("Structured Markdown Standard v2 compiles hierarchical video, object3d (Blender/Three.js), docviewer, and tiered sections", () => {
  const md = [
    '{% section tier="lead" title="Structured Hierarchy" %}',
    "Primary statement.",
    "{% /section %}",
    "",
    '{% video id="demo-clip" title="Assembly Demo" poster="/videos/demo.webp" link="sync-1" %}',
    '  {% source src="/videos/demo.mp4" type="video/mp4" manifest="/videos/demo.chunks.json" /%}',
    '  {% track lang="zh-SG" label="简体中文" src="/videos/demo.zh-sg.vtt" default=true /%}',
    '  {% track lang="en" label="English" src="/videos/demo.en.vtt" /%}',
    '  {% chapter time=0 title="Overview" /%}',
    '  {% chapter time=6 title="Rotor" /%}',
    "Structured video caption.",
    "{% /video %}",
    "",
    '{% object3d id="fan-3d" title="Fan Assembly" link="sync-1" explode=true %}',
    '  {% model src="/models/fan.glb" manifest="/models/fan.chunks.json" scale=100 /%}',
    "  {% camera fov=52 distance=3.4 zoom=1.4 /%}",
    '  {% viewport renderer="three" shading="solid" lighting="studio" gizmo=true grid=true hud=true /%}',
    '  {% view label="Overview" rx=-0.24 ry=0.45 zoom=1.4 explode=0 /%}',
    '  {% hotspot part="blades" label="Blades" detail="Three-blade impeller" /%}',
    "Structured 3D caption.",
    "{% /object3d %}",
    "",
    '{% docviewer id="spec-doc" title="Chunking Spec" height=520 %}',
    '  {% source src="/docs/spec.md" manifest="/docs/spec.chunks.json" format="md" /%}',
    '  {% chapter page=1 title="Overview" /%}',
    '  {% chapter page=2 title="Headers" /%}',
    "Document caption.",
    "{% /docviewer %}"
  ].join("\n");

  const { html } = renderMarkdown(md, { language: "zh-CN" });
  assert.match(html, /class="ep-block ep-block--section[^"]*\bep-tier--lead\b/);
  assert.match(html, /data-ep-manifest="\/videos\/demo\.chunks\.json"/);
  assert.match(html, /data-ep-ssr-chapters/);
  assert.match(html, /<track kind="subtitles" src="\/videos\/demo\.zh-sg\.vtt"/);
  assert.match(html, /<figcaption><p>Structured video caption\.<\/p><\/figcaption>/);
  assert.match(html, /data-ep-renderer="three"/);
  assert.match(html, /data-ep-shading="solid"/);
  assert.match(html, /data-ep-gizmo="true"/);
  assert.match(html, /data-ep-grid="true"/);
  assert.match(html, /data-ep-manifest="\/models\/fan\.chunks\.json"/);
  assert.match(html, /<figcaption class="ep-object3d__caption"><p>Structured 3D caption\.<\/p><\/figcaption>/);
  assert.match(html, /data-ep-doc-manifest="\/docs\/spec\.chunks\.json"/);
  assert.match(html, /CDN CHUNKS/);
  assert.match(html, /data-ep-doc-chapters=/);

  const officeMd = [
    '{% docviewer src="/docs/brief.docx" title="Word Brief" /%}',
    '{% docviewer src="/docs/metrics.xlsx" title="Excel Ledger" /%}',
    '{% docviewer src="/docs/deck.pptx" title="Slide Deck" /%}',
    '{% docviewer src="/docs/notes.odt" title="ODT Note" /%}',
    '{% docviewer src="/docs/book.epub" title="EPUB Book" /%}',
    '{% docviewer src="/docs/data.csv" title="CSV Data" /%}'
  ].join("\n\n");
  const officeHtml = renderMarkdown(officeMd, { language: "en" }).html;
  for (const fmt of ["docx", "xlsx", "pptx", "odt", "epub", "csv"]) {
    assert.match(officeHtml, new RegExp(`data-ep-doc-format="${fmt}"[^>]*data-ep-doc-previewable="true"`));
  }
  assert.match(officeHtml, /ep-doc-folio/);
});

test("chunkAsset splits assets into Cloudflare-128MB-safe immutable byte-chunks and paged document chunks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ep-chunk-test-"));
  try {
    const binPath = join(dir, "sample.mp4");
    const payload = Buffer.alloc(190 * 1024, 0x42);
    await writeFile(binPath, payload);

    const { manifest, manifestPath } = await chunkAsset(binPath, {
      chunkBytes: 64 * 1024,
      urlPrefix: "/videos/sample-chunks"
    });
    assert.equal(manifest.strategy, "byte-chunks");
    assert.equal(manifest.totalBytes, payload.byteLength);
    assert.equal(manifest.maxCdnCacheBytes, CLOUDFLARE_CDN_MAX_CACHE_BYTES);
    assert.equal(manifest.chunks.length, 3);
    assert.equal(manifest.chunks[0].bytes, 64 * 1024);
    assert.equal(manifest.chunks[2].bytes, 62 * 1024);
    const saved = JSON.parse(await readFile(manifestPath, "utf8"));
    assert.equal(saved.chunks.length, 3);

    const docPath = join(dir, "manual.md");
    await writeFile(docPath, Array.from({ length: 75 }, (_, i) => `Line ${i + 1}`).join("\n"), "utf8");
    const paged = await chunkAsset(docPath, {
      strategy: "pages",
      linesPerPage: 30,
      urlPrefix: "/docs/manual-pages"
    });
    assert.equal(paged.manifest.strategy, "pages");
    assert.equal(paged.manifest.totalPages, 3);
    assert.equal(paged.manifest.chunks.length, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
