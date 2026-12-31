import test from "node:test";
import assert from "node:assert/strict";
import { DESIGN_PALETTES, DESIGN_PRESETS, CANVAS_LAYOUTS, MOTION_MECHANISMS, canvasDesignTokenEntries, resolveCanvasDesign, normalizeMotionExperience } from "../src/design-system.js";
import { validateDesignTokens } from "../src/accessibility.js";
import { renderMarkdown } from "../src/markdown.js";

test("Canvas exposes sixty composable design presets, forty layouts, and ninety-six motion mechanisms", () => {
  assert.equal(Object.keys(DESIGN_PRESETS).length, 60);
  assert.equal(Object.keys(DESIGN_PALETTES).length, 60);
  assert.equal(Object.keys(CANVAS_LAYOUTS).length, 40);
  assert.equal(Object.keys(MOTION_MECHANISMS).length, 96);
  assert.equal(new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.composition)).size, 60);
  assert.ok(new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.layout)).size >= 20);
  assert.equal(resolveCanvasDesign("kinetic-typography").layout, "free-composition");
  assert.equal(resolveCanvasDesign("temporal-atlas").layout, "timeline");
});

test("every preset produces accessible Canvas color tokens and responsive dimensions", () => {
  for (const preset of Object.keys(DESIGN_PRESETS)) {
    const design = resolveCanvasDesign({ preset, palette: preset });
    const tokens = canvasDesignTokenEntries(design);
    assert.doesNotThrow(() => validateDesignTokens(tokens, preset), preset);
    assert.match(tokens["--ep-design-content-width"], /^\d+px$/);
    assert.match(tokens["--ep-font-body"], /sans-serif|serif|monospace/);
  }
});

test("design combinations accept only known dimensions and safe colors", () => {
  const design = resolveCanvasDesign({ preset: "east-asian-ink", palette: "botanical", layout: "continuous-scroll", motion: "slow", colors: { accent: "#125C44" } });
  assert.equal(design.composition, "ink-landscape");
  assert.equal(design.layout, "continuous-scroll");
  assert.equal(design.colors.accent, "#125C44");
  assert.throws(() => resolveCanvasDesign({ preset: "not-a-design" }), /Unknown Canvas preset/);
  assert.throws(() => resolveCanvasDesign({ colors: { brand: "url(https://bad)" } }), /six-digit hex/);
});

test("motion experience definitions are bounded and render to inert declarative markup", () => {
  const raw = { trigger: "scroll", range: "section", tracks: [{ target: "#architecture", easing: "ease-in-out", keyframes: [{ at: 0, opacity: 1, rotateY: 0 }, { at: 1, opacity: .2, rotateY: 32 }] }] };
  assert.equal(normalizeMotionExperience(raw).tracks.length, 1);
  assert.equal(normalizeMotionExperience({ ...raw, anchor: "#architecture" }).anchor, "#architecture");
  assert.throws(() => normalizeMotionExperience({ ...raw, tracks: [{ target: "body *", keyframes: [{ at: 0, opacity: 1 }, { at: 1, opacity: 0 }] }] }), /simple target selector/);
  assert.throws(() => normalizeMotionExperience({ ...raw, tracks: [{ target: "#x", keyframes: [{ at: 0, opacity: 1 }, { at: 1, opacity: 1.4 }] }] }), /opacity/);
  const result = renderMarkdown(`\`\`\`experience\n${JSON.stringify(raw)}\n\`\`\``, { language: "en" });
  assert.match(result.html, /data-ep-experience=/);
  assert.doesNotMatch(result.html, /data-ep-motion-toggle|ep-experience-toggle/);
  assert.doesNotMatch(result.html, /<script\b/i);
});
