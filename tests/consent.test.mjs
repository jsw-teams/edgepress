import test from "node:test";
import assert from "node:assert/strict";
import { createConsentPlugin } from "../src/plugins/consent/plugin.js";

function plugin(options) {
  return createConsentPlugin({
    site: { url: "https://example.com", language: "en" },
    privacy: { consent: { enabled: true, ...options } }
  });
}

const service = {
  id: "metrics",
  category: "analytics",
  src: "https://metrics.example.com/init.js",
  title: { en: "Visitor statistics", "zh-CN": "访问统计" },
  provider: "Metrics",
  purpose: { en: "Counts visits", "zh-CN": "统计访问量" }
};

test("privacy stays reopenable but does not show a consent banner without optional services", () => {
  const core = plugin({});
  assert.equal(core.enabled, true);
  assert.equal(core.pageConfig("en").showBanner, false);
  assert.equal(plugin({ services: [service], showBanner: false }).pageConfig("en").showBanner, false);
  assert.equal(plugin({ services: [service] }).pageConfig("en").showBanner, true);
});

test("optional service disclosures follow the page locale, and changed services invalidate a prior choice", () => {
  const core = plugin({ services: [service] });
  const local = core.pageConfig("zh-CN");
  assert.equal(local.services[0].title, "访问统计");
  assert.equal(local.services[0].purpose, "统计访问量");
  assert.equal(local.services[0].category, "analytics");
  assert.equal(local.policyHash, core.pageConfig("en").policyHash);
  assert.notEqual(local.policyHash, plugin({ services: [{ ...service, src: "https://metrics.example.com/new.js" }] }).pageConfig("en").policyHash);
});

test("an optional executable cannot masquerade as essential or bypass HTTPS", () => {
  assert.throws(() => plugin({ services: [{ ...service, category: "essential" }] }), /always-on/);
  assert.throws(() => plugin({ services: [{ ...service, src: "http://metrics.example.com/init.js" }] }), /HTTPS/);
});
