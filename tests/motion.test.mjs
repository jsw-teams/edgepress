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

test("a paused time experience resumes from its current progress", () => {
  const listeners = new Map();
  const attributes = new Map();
  const control = {
    hidden: true,
    textContent: "",
    setAttribute: (name, value) => attributes.set(name, value),
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name)
  };
  const target = { style: {} };
  const host = {
    dataset: { epExperience: JSON.stringify({
      trigger: "time", duration: 1000,
      tracks: [{ target: "#title", keyframes: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }] }]
    }) },
    querySelector: () => control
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
  listeners.get("click")();
  advance(10_000);
  listeners.get("click")();
  advance(10_000);
  assert.equal(Number(target.style.opacity), 0.2);
  advance(10_200);
  assert.equal(Number(target.style.opacity), 0.4);
});
