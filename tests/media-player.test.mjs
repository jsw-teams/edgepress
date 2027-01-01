import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const core = await readFile(new URL("../src/runtime/core.js", import.meta.url), "utf8");
const source = await readFile(new URL("../src/components/media-player.js", import.meta.url), "utf8");

class Element {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.listeners = new Map();
    this.dataset = {};
    this.style = { values: new Map(), setProperty: (name, value) => this.style.values.set(name, String(value)) };
    this.children = [];
    this.textContent = "";
    this.hidden = false;
    this.className = "";
    this.classList = {
      add: (name) => { this.className = `${this.className} ${name}`.trim(); },
      remove: (name) => { this.className = this.className.split(/\s+/).filter((c) => c !== name).join(" "); }
    };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, force) { if (force) this.setAttribute(name, ""); else this.removeAttribute(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  addEventListener(name, listener) {
    const handlers = this.listeners.get(name) || [];
    handlers.push(listener);
    this.listeners.set(name, handlers);
  }
  removeEventListener(name, listener) { this.listeners.set(name, (this.listeners.get(name) || []).filter((item) => item !== listener)); }
  emit(name, data = {}) { for (const listener of this.listeners.get(name) || []) listener({ target: this, preventDefault(){}, stopPropagation(){}, ...data }); }
  click() { this.emit("click"); }
  matches(selector) { return selector === ".ep-media-placeholder" && this.className === "ep-media-placeholder"; }
  remove() { this.removed = true; }
  querySelectorAll(selector) {
    if (selector === "source") return this.sources || [];
    if (selector === "track") return [];
    return [];
  }
  querySelector(selector) {
    if (selector === "source[src],source[data-ep-media-src]") return (this.sources || []).find((item) => item.hasAttribute("src") || item.dataset.epMediaSrc) || null;
    return null;
  }
}

function walk(root, out = []) {
  out.push(root);
  for (const child of root.children || []) walk(child, out);
  return out;
}

test("deferred media shows duration, queues keyboard seeking before playback and releases on dispose", () => {
  const sourceElement = new Element("source");
  sourceElement.dataset.epMediaSrc = "/clip.mp4";
  const media = new Element("video");
  media.dataset.epPlayerMode = "custom";
  media.dataset.epDuration = "25.3";
  media.dataset.epDurationLabel = "00:25";
  media.dataset.epMediaDeferred = "";
  media.sources = [sourceElement];
  media.paused = true;
  media.ended = false;
  media.duration = Number.NaN;
  media.currentTime = 0;
  media.volume = 1;
  media.playbackRate = 1;
  media.muted = false;
  media.loop = false;
  media.loadCount = 0;
  media.playCount = 0;
  media.load = () => { media.loadCount += 1; };
  media.play = () => { media.playCount += 1; media.paused = false; media.emit("play"); return Promise.resolve(); };
  media.pause = () => { media.paused = true; media.emit("pause"); };
  media.getAttribute = (name) => name === "aria-label" ? "Test clip" : null;
  media.closest = (selector) => selector === "figure" ? wrapper : null;
  const placeholder = new Element("div");
  placeholder.className = "ep-media-placeholder";
  media.nextElementSibling = placeholder;
  const wrapper = new Element("figure");
  wrapper.append(media);
  const document = {
    readyState: "complete",
    documentElement: { lang: "en", dataset: {} },
    addEventListener: () => {},
    createElement: (tagName) => new Element(tagName),
    createElementNS: (_namespace, tagName) => new Element(tagName),
    querySelectorAll: (selector) => selector === "[data-ep-player]" || selector === '[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]' ? [media] : []
  };
  const window = { matchMedia: () => ({ matches: false }) };
  document.documentElement.matches = () => false;
  const context = { document, window, HTMLVideoElement: Element, getComputedStyle: () => ({direction:"ltr"}), AbortController, console };
  runInNewContext(core + "\n" + source, context);
  const controls = wrapper.children.find((child) => child.className.startsWith("ep-media-controls"));
  const nodes = walk(controls);
  assert.equal(nodes.some((n) => n.tagName === "INPUT" || n.tagName === "SELECT"), false, "no native input or select controls");
  const duration = nodes.find((child) => child.className === "ep-media-time" && child.textContent === "00:25");
  const current = nodes.find((child) => child.className === "ep-media-time" && child.textContent === "00:00");
  const seek = nodes.find((child) => child.className.includes("ep-media-seek"));
  const download = nodes.find((child) => child.tagName === "A" && child.hasAttribute("download"));
  const play = nodes.find((child) => child.className.includes("ep-media-play"));

  assert.ok(duration, "build-time duration is visible before playback");
  assert.ok(current, "current position is visible before playback");
  assert.equal(seek.getAttribute("role"), "slider", "seek control uses custom ARIA slider");
  assert.ok(play.getAttribute("aria-label"), "play control keeps an accessible name");
  assert.equal(media.hasAttribute("src"), false);
  assert.equal(sourceElement.hasAttribute("src"), false);
  assert.equal(media.loadCount, 0);
  assert.equal(download.href, "/clip.mp4");
  assert.equal(download.hasAttribute("download"), true);
  assert.equal(seek.getAttribute("aria-disabled"), "false");
  assert.equal(seek.getAttribute("aria-valuemax"), "25.3");
  assert.equal(seek.style.values.get("--ep-media-progress"), "0%");
  for (let i=0; i<2; i++) seek.emit("keydown", {key:"ArrowRight"});
  for (let i=0; i<4; i++) seek.emit("keydown", {key:"ArrowUp",shiftKey:true});
  assert.equal(seek.getAttribute("aria-valuenow"), "12");
  assert.equal(media.loadCount, 0);
  assert.equal(media.playCount, 0);
  assert.equal(media.currentTime, 0, "an unknown native duration keeps the requested seek pending");

  media.duration = 25.3; media.emit("loadedmetadata");
  assert.equal(media.currentTime, 12, "the pending seek runs when metadata confirms seekability");
  assert.equal(current.textContent, "00:12", "the visible position follows the media clock");
  assert.equal(seek.style.values.get("--ep-media-progress"), `${12 / 25.3 * 100}%`);
  play.click();
  assert.equal(sourceElement.getAttribute("src"), "/clip.mp4");
  assert.equal(media.loadCount, 1);
  assert.equal(media.playCount, 1);
  assert.equal(placeholder.removed, true);
  const level = nodes.find(child => child.dataset.epPart === "volume");
  level.emit("keydown", { key: "Home" });
  assert.equal(media.muted, true);
  level.emit("keydown", { key: "ArrowRight" });
  assert.equal(media.muted, false);
  assert.equal(media.volume, .05);
  window.EdgePress.dispose(media);
  assert.equal(media.paused, true);
  assert.equal(controls.removed, true);
});

test("audio seek slider drags smoothly across window even when pointer capture is lost", () => {
  const media = new Element("audio");
  media.dataset.epPlayerMode = "custom";
  media.dataset.epDuration = "200";
  media.dataset.epDurationLabel = "03:20";
  media.paused = true;
  media.ended = false;
  media.duration = 200;
  media.currentTime = 0;
  media.volume = 0.5;
  media.playbackRate = 1;
  media.muted = false;
  media.loop = false;
  media.load = () => {};
  media.play = () => { media.paused = false; media.emit("play"); return Promise.resolve(); };
  media.pause = () => { media.paused = true; media.emit("pause"); };
  media.getAttribute = (name) => name === "aria-label" ? "Ambient Session" : null;
  media.closest = (selector) => selector === "figure" ? wrapper : null;
  const wrapper = new Element("figure");
  wrapper.append(media);
  const winListeners = new Map();
  const windowObj = {
    matchMedia: () => ({ matches: false }),
    addEventListener(name, fn) {
      const list = winListeners.get(name) || [];
      list.push(fn);
      winListeners.set(name, list);
    },
    removeEventListener(name, fn) {
      winListeners.set(name, (winListeners.get(name) || []).filter((item) => item !== fn));
    },
    emit(name, data = {}) {
      for (const fn of winListeners.get(name) || []) fn({ preventDefault(){}, stopPropagation(){}, ...data });
    }
  };
  const document = {
    readyState: "complete",
    documentElement: { lang: "en", dataset: {} },
    addEventListener: () => {},
    createElement: (tagName) => new Element(tagName),
    createElementNS: (_ns, tagName) => new Element(tagName),
    querySelectorAll: (selector) => selector === '[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]' ? [media] : []
  };
  document.documentElement.matches = () => false;
  const context = { document, window: windowObj, HTMLVideoElement: class {}, getComputedStyle: () => ({ direction: "ltr" }), AbortController, console };
  runInNewContext(core + "\n" + source, context);
  const controls = wrapper.children.find((child) => child.className.startsWith("ep-media-controls"));
  const nodes = walk(controls);
  const seek = nodes.find((child) => child.className.includes("ep-media-seek"));
  const tip = nodes.find((child) => child.className.includes("ep-media-seek-tip"));
  seek.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 30 });
  seek.setPointerCapture = () => {};
  seek.hasPointerCapture = () => false;

  // Start drag at 25% (x=200 -> 50s)
  seek.emit("pointerdown", { button: 0, pointerId: 1, clientX: 200 });
  assert.equal(seek.getAttribute("aria-valuenow"), "50");
  assert.equal(tip.hidden, false);
  assert.equal(tip.textContent, "00:50");

  // Simulate lostpointercapture (the previous bug that aborted drags!)
  seek.emit("lostpointercapture", { pointerId: 1 });
  // Drag across window to 75% (x=400 -> 150s) and release
  windowObj.emit("pointermove", { pointerId: 1, clientX: 400 });
  assert.equal(seek.getAttribute("aria-valuenow"), "150");
  assert.equal(tip.textContent, "02:30");

  windowObj.emit("pointerup", { pointerId: 1, clientX: 400 });
  assert.equal(media.currentTime, 150);
  assert.equal(seek.getAttribute("aria-valuenow"), "150");
  assert.equal(tip.hidden, true);
  windowObj.EdgePress.dispose(media);
});
