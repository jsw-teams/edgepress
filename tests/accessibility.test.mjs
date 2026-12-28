import test from "node:test";
import assert from "node:assert/strict";
import { assertAccessibleHtml, validateDesignTokens } from "../src/accessibility.js";

test("the static page accessibility gate accepts named controls without a skip-link element", () => {
  const html = `<!doctype html><html lang="en"><body><header></header><main id="main-content"><h1>Page title</h1><img src="/photo.webp" alt="A mountain trail"><a href="/guide/">Read the guide</a><button type="button" aria-label="Close"></button><label for="query">Search<input id="query" type="search"></label></main><footer></footer></body></html>`;
  assert.doesNotThrow(() => assertAccessibleHtml(html, "/fixture/"));
});

test("the static page accessibility gate reports missing language, landmarks, alternatives, and names", () => {
  const html = `<html><body><h1>Page</h1><img src="/photo.webp"><a href="/empty/"></a><button></button><input type="search"></body></html>`;
  assert.throws(() => assertAccessibleHtml(html, "/broken/"), /lang attribute[\s\S]*main landmark[\s\S]*image is missing its alt[\s\S]*unnamed <a>[\s\S]*unnamed <button>[\s\S]*form control/);
});

test("the static page accessibility gate requires iframe titles", () => {
  const html = `<!doctype html><html lang="en"><body><main id="main-content"><h1>Page</h1><label for="query">Search</label><input id="query"><iframe title="Map" src="/map/"></iframe></main></body></html>`;
  assert.doesNotThrow(() => assertAccessibleHtml(html));
  assert.throws(() => assertAccessibleHtml(html.replace('title="Map" ', "")), /iframe needs a non-empty title/);
});

test("the design token gate checks readable foreground, code, and focus colors", () => {
  const tokens = {
    "--ep-color-brand": "#315f4a",
    "--ep-color-brand-hover": "#244c39",
    "--ep-color-accent": "#934d2b",
    "--ep-color-canvas": "#f7f6f2",
    "--ep-color-surface": "#ffffff",
    "--ep-color-text": "#242a25",
    "--ep-color-muted": "#535f57",
    "--ep-color-focus": "#315f4a",
    "--ep-color-code-surface": "#1e2622",
    "--ep-color-code-header": "#28312c",
    "--ep-color-code-text": "#e8efe9",
    "--ep-color-code-muted": "#b8c4bb"
  };
  assert.doesNotThrow(() => validateDesignTokens(tokens, "fixture"));
  assert.throws(() => validateDesignTokens({ ...tokens, "--ep-color-muted": "#aeb6b0" }, "fixture"), /--ep-color-muted on --ep-color-canvas/);
});
