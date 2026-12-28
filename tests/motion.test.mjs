import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../src/components/motion/motion.js", import.meta.url), "utf8");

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
