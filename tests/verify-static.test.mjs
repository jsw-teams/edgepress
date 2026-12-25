import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { verifyRailwayStatic } from "../src/verify-static.js";

test("checks actual multi-page artifacts, missing entries, and upload limits", async () => {
  const root = await mkdtemp(join(tmpdir(), "edgepress-railway-"));
  try {
    await assert.rejects(verifyRailwayStatic(root), /Missing static entry/);
    await writeFile(join(root, "index.html"), "home");
    await assert.rejects(verifyRailwayStatic(root), /404.html/);
    await writeFile(join(root, "404.html"), "missing");
    await mkdir(join(root, "zh-tw"));
    await writeFile(join(root, "zh-tw", "index.html"), "local");
    const result = await verifyRailwayStatic(root);
    assert.equal(result.files, 3);
    assert.equal(result.bytes, 16);
    await assert.rejects(verifyRailwayStatic(root, { file: 6, release: 100 }), /single-file limit/);
    await assert.rejects(verifyRailwayStatic(root, { file: 100, release: 12 }), /release size limit/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
