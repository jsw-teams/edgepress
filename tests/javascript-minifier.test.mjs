import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { minifyJavaScript } from "../src/javascript-minifier.js";

test("zero-dependency JavaScript compaction preserves strings, regexes, templates, and token boundaries", () => {
  const source = [
    'const label = "alpha  beta"; // removed comment',
    'const pattern = /https?:\\/\\//;',
    'const template = `embedded // text ${1 + 2}`;',
    'const value = 1 + +2;',
    'return { label, match: pattern.test("https://example.org"), template, value };',
  ].join("\n");
  const compact = minifyJavaScript(source);
  const result = new Function(compact)();
  assert.deepEqual(result, {
    label: "alpha  beta",
    match: true,
    template: "embedded // text 3",
    value: 3,
  });
  assert.doesNotMatch(compact, /removed comment/);
});

test("EdgePress build has no runtime package dependency", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.dependencies, {});
  assert.equal("esbuild" in manifest.dependencies, false);
  const assetEmitter = await readFile(new URL("../src/components/assets.js", import.meta.url), "utf8");
  assert.doesNotMatch(assetEmitter, /esbuild/);
});
