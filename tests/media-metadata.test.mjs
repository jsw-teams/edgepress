import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { annotateMediaDurations, formatMediaDuration, readMediaMetadata } from "../src/media-metadata.js";
import { renderMarkdown } from "../src/markdown.js";
import { buildSite } from "../src/build.js";

const box = (type, payload) => {
  const output = Buffer.alloc(8 + payload.length);
  output.writeUInt32BE(output.length, 0); output.write(type, 4, "ascii"); payload.copy(output, 8);
  return output;
};

test("duration labels preserve hours and leading zeroes", () => {
  assert.equal(formatMediaDuration(155), "02:35");
  assert.equal(formatMediaDuration(3755), "01:02:35");
  assert.equal(formatMediaDuration(Number.NaN), "Unknown duration");
});

test("WAV duration comes from the actual data bytes and sample byte rate", async () => {
  const directory = await mkdtemp(join(tmpdir(), "edgepress-media-"));
  try {
    const data = Buffer.alloc(18800);
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(8000, 4); fmt.writeUInt32LE(8000, 8); fmt.writeUInt16LE(1, 12); fmt.writeUInt16LE(8, 14);
    const fmtChunk = Buffer.alloc(24); fmtChunk.write("fmt ", 0); fmtChunk.writeUInt32LE(fmt.length, 4); fmt.copy(fmtChunk, 8);
    const dataChunk = Buffer.alloc(8 + data.length); dataChunk.write("data", 0); dataChunk.writeUInt32LE(data.length, 4); data.copy(dataChunk, 8);
    const wav = Buffer.alloc(12 + fmtChunk.length + dataChunk.length);
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVE", 8); fmtChunk.copy(wav, 12); dataChunk.copy(wav, 12 + fmtChunk.length);
    const file = join(directory, "recording.wav"); await writeFile(file, wav);
    assert.deepEqual(await readMediaMetadata(file), { durationSeconds: 2.35, durationLabel: "00:02", container: "wav", confidence: "container" });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("MP4 duration is read from the movie header in a finite tail window", async () => {
  const directory = await mkdtemp(join(tmpdir(), "edgepress-media-"));
  try {
    const movieHeader = Buffer.alloc(20);
    movieHeader.writeUInt32BE(1000, 12); movieHeader.writeUInt32BE(155000, 16);
    const moov = box("moov", box("mvhd", movieHeader));
    const payload = Buffer.concat([Buffer.from([0, 0, 0, 1]), Buffer.alloc(6 * 1024 * 1024), moov]);
    const file = join(directory, "film.mp4"); await writeFile(file, payload);
    assert.deepEqual(await readMediaMetadata(file), { durationSeconds: 155, durationLabel: "02:35", container: "mp4", confidence: "container" });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("WebM duration uses Segment Info scale and duration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "edgepress-media-"));
  try {
    const scale = Buffer.from([0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]);
    const durationValue = Buffer.alloc(8); durationValue.writeDoubleBE(155000, 0);
    const duration = Buffer.concat([Buffer.from([0x44, 0x89, 0x88]), durationValue]);
    const infoBody = Buffer.concat([scale, duration]);
    const info = Buffer.concat([Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x80 + infoBody.length]), infoBody]);
    const segment = Buffer.concat([Buffer.from([0x18, 0x53, 0x80, 0x67, 0x80 + info.length]), info]);
    const file = join(directory, "film.webm"); await writeFile(file, segment);
    assert.equal((await readMediaMetadata(file))?.durationLabel, "02:35");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("MP3 Xing frame count is preferred and VBR without bounded metadata stays unknown", async () => {
  const directory = await mkdtemp(join(tmpdir(), "edgepress-media-"));
  try {
    const frameLength = 417;
    const frame = Buffer.alloc(frameLength);
    frame.writeUInt32BE(0xfffb9000, 0);
    frame.write("Xing", 36, "ascii"); frame.writeUInt32BE(1, 40); frame.writeUInt32BE(100, 44);
    const secondFrame = Buffer.alloc(frameLength); secondFrame.writeUInt32BE(0xfffb9000, 0);
    const xing = join(directory, "xing.mp3"); await writeFile(xing, Buffer.concat([Buffer.alloc(120, 0), frame, secondFrame]));
    assert.equal((await readMediaMetadata(xing))?.confidence, "container");
    assert.equal((await readMediaMetadata(xing))?.durationLabel, "00:03");
    const vbr = join(directory, "unindexed-vbr.mp3");
    const frames = Buffer.alloc(5 * 1024 * 1024);
    for (let offset = 0; offset + frameLength <= frames.length; offset += frameLength) frames.writeUInt32BE(0xfffb9000, offset);
    await writeFile(vbr, frames);
    assert.equal(await readMediaMetadata(vbr), null);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("known durations are embedded before media loading without changing unknown or remote media", () => {
  const html = '<video controls><source src="/video.mp4"></video><audio src="https://cdn.example.org/live.ogg"></audio>';
  const output = annotateMediaDurations(html, { "/video.mp4": { durationSeconds: 155, durationLabel: "02:35" } });
  assert.match(output, /data-ep-duration-label="02:35"/);
  assert.match(output, /https:\/\/cdn\.example\.org\/live\.ogg/);
  assert.equal((output.match(/data-ep-duration=/g) || []).length, 1);
});

test("Markdown media blocks provide native fallback, declared captions, and an opt-in custom player", () => {
  const { html } = renderMarkdown('{% media mediaType="video" src="/clips/demo.mp4" sourceType="video/mp4" title="Demo clip" description="A short demonstration." player="minimal" poster="/clips/demo.webp" captionSrc="/clips/demo.en.vtt" captionLang="en" captionLabel="English" loop=true /%}');
  assert.match(html, /<video data-ep-essential data-ep-player="true" data-ep-player-mode="minimal" controls preload="none"/);
  assert.match(html, /<track kind="captions" src="\/clips\/demo\.en\.vtt" srclang="en" label="English">/);
  assert.match(html, /aria-label="Demo clip"/);
  const native = renderMarkdown('{% media mediaType="audio" src="/audio/notes.ogg" player="native" title="Field recording" /%}').html;
  assert.match(native, /<audio data-ep-essential controls preload="none"/);
  assert.doesNotMatch(native, /<audio\b[^>]*data-ep-player=/);
  const remote = renderMarkdown('{% media mediaType="audio" src="https://cdn.example.org/audio.ogg" title="Field recording" durationSeconds=155 /%}').html;
  assert.match(remote, /data-ep-duration="155" data-ep-duration-label="02:35"/);
  assert.throws(() => renderMarkdown('{% media src="https://cdn.example.org/audio.ogg" durationSeconds=604801 /%}'), /durationSeconds/);
  assert.throws(() => renderMarkdown('{% media src="javascript:alert(1)" /%}'), /url|src/i);
});

test("the static build embeds WAV duration before load and emits the player only on its media page", async () => {
  const directory = await mkdtemp(join(tmpdir(), "edgepress-media-build-"));
  try {
    await mkdir(join(directory, "static"), { recursive: true });
    await mkdir(join(directory, "content/pages/listen"), { recursive: true });
    await mkdir(join(directory, "content/pages/about"), { recursive: true });
    await mkdir(join(directory, "themes"), { recursive: true });
    await cp(resolve("themes/canvas"), join(directory, "themes/canvas"), { recursive: true });
    const data = Buffer.alloc(16000);
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(8000, 4); fmt.writeUInt32LE(8000, 8); fmt.writeUInt16LE(1, 12); fmt.writeUInt16LE(8, 14);
    const fmtChunk = Buffer.alloc(24); fmtChunk.write("fmt ", 0); fmtChunk.writeUInt32LE(16, 4); fmt.copy(fmtChunk, 8);
    const dataChunk = Buffer.alloc(8 + data.length); dataChunk.write("data", 0); dataChunk.writeUInt32LE(data.length, 4); data.copy(dataChunk, 8);
    const wav = Buffer.alloc(12 + fmtChunk.length + dataChunk.length);
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVE", 8); fmtChunk.copy(wav, 12); dataChunk.copy(wav, 36);
    await writeFile(join(directory, "static/field.wav"), wav);
    await writeFile(join(directory, "content/pages/listen/en.md"), '---\ntitle: Recording\nlang: en\nurl: /listen/\n---\n\n{% media mediaType="audio" src="/field.wav" sourceType="audio/wav" title="Field recording" /%}\n');
    await writeFile(join(directory, "content/pages/about/en.md"), '---\ntitle: About\nlang: en\nurl: /about/\n---\n\nStatic text.\n');
    await buildSite({
      site: { title: "Media", url: "https://media.example", language: "en" },
      theme: { name: "canvas" },
      components: { search: false, consent: false, toc: false, dataSaver: { enabled: true } },
      build: { staticDir: "static", pagesDir: "content/pages", outputDir: "dist", themesDir: "themes" }
    }, directory);
    const page = await readFile(join(directory, "dist/listen/index.html"), "utf8");
    const about = await readFile(join(directory, "dist/about/index.html"), "utf8");
    assert.match(page, /data-ep-duration-label="00:02"/);
    assert.match(page, /<source data-ep-essential src="\/field\.wav" type="audio\/wav">/);
    assert.match(page, /ep-media\.[a-f0-9]+\.js/);
    assert.doesNotMatch(about, /ep-media\.[a-f0-9]+\.(?:js|css)/);
    const index = JSON.parse(await readFile(join(directory, "dist/media-metadata.json"), "utf8"));
    assert.equal(index["/field.wav"].durationSeconds, 2);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
