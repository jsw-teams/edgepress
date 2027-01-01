import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const script = await readFile(new URL("../src/runtime/language-detect.js", import.meta.url), "utf8");
const base = "https://docs.example";
const routes = { en: "/", "zh-sg": "/zh-sg/", "zh-tw": "/zh-tw/" };

function launch({ languages = [], initial = "/", choice = "", alternates = routes } = {}) {
  let redirected = null, stored = choice, click;
  const location = new URL(initial, base);
  location.replace = (target) => { redirected = target; };
  const nodes = Object.entries(alternates).map(([lang, route]) => ({
    href: new URL(route, base).href, hreflang: lang, getAttribute: () => lang
  }));
  runInNewContext(script, {
    URL, window: { location }, navigator: { languages, language: languages[0] },
    document: { documentElement: { dataset: {} }, querySelectorAll: () => nodes, addEventListener: (_, fn) => { click = fn; } },
    sessionStorage: { getItem: () => stored, setItem: (_, lang) => { stored = lang; } }
  });
  return { redirected, choice: () => stored, select: (lang, flags = {}) => click({
    button: 0, target: { closest: () => ({ hreflang: lang }) }, ...flags
  }) };
}

test("browser language uses the nearest served script and ignores unsupported countries", () => {
  for (const [lang, route] of [["zh-HK","/zh-tw/"],["zh-MO","/zh-tw/"],["zh-Hant-SG","/zh-tw/"],["zh-CN","/zh-sg/"],["zh-Hans-HK","/zh-sg/"],["en-GB",null],["es-MX",null]]) {
    const result = launch({ languages: [lang] });
    assert.equal(result.redirected, route, lang);
    assert.equal(result.choice(), "", "automatic detection is not a saved override");
  }
  assert.equal(launch({ languages: ["de-DE", "zh-HK"] }).redirected, "/zh-tw/");
  assert.equal(launch({ languages: ["zh-HK"], alternates: { ...routes, "zh-hk": "/zh-hk/" } }).redirected, "/zh-hk/");
  assert.equal(launch({ languages: ["zh-CN"], alternates: { ...routes, "zh-cn": "/zh-cn/" } }).redirected, "/zh-cn/");
});

test("manual choice wins, explicit locale links remain valid, and redirects keep URL context", () => {
  const initial = launch({ languages: ["zh-HK"], initial: "/?source=abc#topic" });
  assert.equal(initial.redirected, "/zh-tw/?source=abc#topic");
  assert.equal(launch({ languages: ["zh-HK"], choice: "en" }).redirected, null);
  assert.equal(launch({ languages: ["zh-HK"], initial: "/zh-sg/" }).redirected, null);
  assert.equal(launch({ languages: ["en-US"], initial: "/index.html?keep=1" }).redirected, null);
  assert.equal(launch({ languages: ["zh-HK"], alternates: { en: "/", "zh-tw": "https://other.example/" } }).redirected, null);
  initial.select("zh-sg", { ctrlKey: true });
  assert.equal(initial.choice(), "");
  initial.select("zh-sg");
  assert.equal(initial.choice(), "zh-sg");
  assert.equal(launch({ languages: ["zh-HK"], choice: initial.choice() }).redirected, "/zh-sg/");
});
