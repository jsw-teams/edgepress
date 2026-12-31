import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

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
    this.classList = { add: (name) => { this.className = `${this.className} ${name}`.trim(); } };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  addEventListener(name, listener) {
    const handlers = this.listeners.get(name) || [];
    handlers.push(listener);
    this.listeners.set(name, handlers);
  }
  removeEventListener(name, listener) { this.listeners.set(name, (this.listeners.get(name) || []).filter((item) => item !== listener)); }
  emit(name) { for (const listener of this.listeners.get(name) || []) listener({ target: this }); }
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

test("deferred media shows its known duration and downloads without loading, then loads on play", () => {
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
  const documentListeners = new Map();
  const document = {
    readyState: "complete",
    documentElement: { lang: "en", dataset: {} },
    addEventListener: (name, listener) => documentListeners.set(name, listener),
    createElement: (tagName) => new Element(tagName),
    createElementNS: (_namespace, tagName) => new Element(tagName),
    querySelectorAll: (selector) => selector === "[data-ep-player]" || selector === '[data-ep-player-mode="custom"],[data-ep-player-mode="minimal"]' ? [media] : []
  };
  const window = { matchMedia: () => ({ matches: false }) };
  runInNewContext(source, { document, window, HTMLVideoElement: Element });
  const controls = wrapper.children.find((child) => child.className.startsWith("ep-media-controls"));
  const duration = controls.children[0].children.find((child) => child.className === "ep-media-time" && child.textContent === "00:25");
  const current = controls.children[0].children.find((child) => child.className === "ep-media-time" && child.textContent === "00:00");
  const seek = controls.children[0].children.find((child) => child.className === "ep-media-seek");
  const optionsPanel = controls.children[1].children.find((child) => child.className === "ep-media-options-panel");
  const download = optionsPanel.children.find((child) => child.tagName === "A" && child.hasAttribute("download"));
  const play = controls.children[0].children.find((child) => child.className.includes("ep-media-play"));

  assert.ok(duration, "the build-time duration is visible before playback");
  assert.ok(current, "the current position is visible before playback");
  assert.ok(play.getAttribute("aria-label"), "the icon control keeps an accessible name");
  assert.ok(play.children[0], "the primary control renders a local icon");
  assert.equal(media.hasAttribute("src"), false);
  assert.equal(sourceElement.hasAttribute("src"), false);
  assert.equal(media.loadCount, 0);
  assert.equal(download.href, "/clip.mp4");
  assert.equal(download.hasAttribute("download"), true);
  assert.equal(seek.disabled, false);
  assert.equal(seek.max, "25.3");
  assert.equal(seek.style.values.get("--ep-media-progress"), "0%");
  seek.value = "12"; seek.emit("input");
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
});
