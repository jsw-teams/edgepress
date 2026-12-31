import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../src/components/motion/motion.js", import.meta.url), "utf8");
const experienceSource = await readFile(new URL("../src/components/motion/experience.js", import.meta.url), "utf8");

test("Motion runtime stays under 4 KB gzip and exports a damped spring", () => {
  assert.ok(gzipSync(source).byteLength <= 4096);
  const window = {};
  runInNewContext(source, { window, document: { documentElement: { getAttribute: () => null } } });
  const step = window.EdgePressMotion.spring({ from: 0, target: 1, stiffness: 180, damping: 24 });
  let sample;
  for (let index = 0; index < 180; index++) sample = step(1 / 60);
  assert.equal(sample.value, 1);
  assert.equal(sample.settled, true);
});

test("Motion stagger assigns bounded per-child delays and can clean up", () => {
  const children = Array.from({ length: 20 }, () => {
    const attributes = new Map();
    return {
      attributes,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name)
    };
  });
  const window = {};
  runInNewContext(source, { window, document: { documentElement: { getAttribute: () => null } } });
  const remove = window.EdgePressMotion.stagger({ children }, { step: 70, max: 350 });
  assert.equal(children[1].attributes.get("data-ep-motion-delay"), "70");
  assert.equal(children.at(-1).attributes.get("data-ep-motion-delay"), "350");
  remove();
  assert.equal(children.some((child) => child.attributes.has("data-ep-motion-delay")), false);
});

test("time experiences advance without a user-facing motion setting", () => {
  const target = { style: {} };
  const host = {
    dataset: { epExperience: JSON.stringify({
      trigger: "time", duration: 1000,
      tracks: [{ target: "#title", keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] }]
    }) },
  };
  const documentListeners = new Map();
  const document = {
    readyState: "loading",
    documentElement: { lang: "en", dataset: {} },
    addEventListener: (name, listener) => documentListeners.set(name, listener),
    querySelectorAll: (selector) => selector === "#title" ? [target] : selector === "[data-ep-experience]" ? [host] : []
  };
  const frames = [];
  const window = { matchMedia: () => ({ matches: false }) };
  runInNewContext(experienceSource, {
    window, document,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    addEventListener() {}, removeEventListener() {}, innerHeight: 800, scrollY: 0
  });
  documentListeners.get("DOMContentLoaded")();
  const advance = (now) => {
    const callback = frames.shift();
    assert.ok(callback, "the active timeline schedules a frame");
    callback(now);
  };
  advance(0);
  advance(300);
  advance(500);
  assert.equal(Number(target.style.opacity), 0.2);
  advance(700);
  assert.equal(Number(target.style.opacity), 0.4);
});

test("timeline playback starts, pauses, resumes and reverses at arbitrary progress", () => {
  const document = { readyState: "complete", documentElement: { lang: "en", dataset: {} }, addEventListener() {}, querySelectorAll: () => [] };
  const frames = [];
  const window = { matchMedia: () => ({ matches: false }) };
  runInNewContext(experienceSource, {
    window, document,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    addEventListener() {}, removeEventListener() {}
  });
  const samples = [];
  const timeline = window.EdgePressExperience.timeline([
    { easing: "linear", keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] }
  ], { duration: 1000, onFrame: (progress) => samples.push(progress) });
  const advance = (now) => { const callback = frames.shift(); assert.ok(callback); callback(now); };
  timeline.play(); advance(0); advance(250);
  assert.equal(timeline.progress, .25);
  timeline.pause(); timeline.play(); advance(500); advance(750);
  assert.equal(timeline.progress, .5);
  timeline.reverse(); advance(1000); advance(1250);
  assert.equal(timeline.progress, .25);
  assert.ok(samples.length >= 4);
});

test("backgrounding a page resets timeline frame time instead of jumping its progress", () => {
  const documentListeners = new Map();
  const frames = [];
  const document = { hidden: false, readyState: "complete", documentElement: { lang: "en", dataset: {} }, querySelectorAll: () => [], addEventListener: (name, listener) => documentListeners.set(name, listener) };
  const window = { matchMedia: () => ({ matches: false }) };
  runInNewContext(experienceSource, {
    window, document,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {}
  });
  const timeline = window.EdgePressExperience.timeline([{ keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] }], { duration: 1000 });
  const advance = (now) => { const callback = frames.shift(); assert.ok(callback); callback(now); };
  timeline.play(); advance(0); advance(250);
  assert.equal(timeline.progress, .25);
  document.hidden = true; documentListeners.get("visibilitychange")();
  document.hidden = false; documentListeners.get("visibilitychange")();
  advance(20_000);
  assert.equal(timeline.progress, .25);
  advance(20_250);
  assert.equal(timeline.progress, .5);
});

test("a view-triggered experience follows continuous chapter position", () => {
  let windowScroll;
  const target = { style: {} };
  const host = {
    dataset: { epExperience: JSON.stringify({ trigger: "view", tracks: [{ target: "#chapter-title", keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] }] }) },
    querySelector: () => null
  };
  let top = 900;
  const anchor = { getBoundingClientRect: () => ({ top, height: 200 }) };
  host.previousElementSibling = anchor;
  const documentListeners = new Map();
  const document = {
    readyState: "loading", hidden: false, documentElement: { lang: "en", dataset: {} },
    addEventListener: (name, listener) => documentListeners.set(name, listener),
    querySelector: () => anchor,
    querySelectorAll: (selector) => selector === "#chapter-title" ? [target] : selector === "[data-ep-experience]" ? [host] : []
  };
  runInNewContext(experienceSource, {
    window: { matchMedia: () => ({ matches: false }) }, document,
    requestAnimationFrame: (callback) => { windowScroll = callback; return 1; }, cancelAnimationFrame() {},
    addEventListener: (name, listener) => { if (name === "scroll") windowScroll = listener; }, removeEventListener() {}, innerHeight: 800, scrollY: 0
  });
  documentListeners.get("DOMContentLoaded")();
  top = 500;
  windowScroll(); windowScroll();
  assert.equal(Number(target.style.opacity), .3);
});
