import test from "node:test";
import assert from "node:assert/strict";
import { createConsentComponent } from "../src/components/consent/component.js";

function plugin(options) {
  return createConsentComponent({
    site: { url: "https://example.com", language: "en" },
    components: { consent: { enabled: true, ...options } }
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
test("privacy disclosures explain common storage methods in every built-in language", () => {
  const core = plugin({
    services: [{
      ...service,
      storage: { default: "LOCALSTORAGE; sessionStorage; third-party cookies", ja: "IndexedDB" }
    }],
    disclosures: [
      { id: "theme", category: "essential", storage: "first-party cookie" },
      { id: "temporary", category: "essential", storage: "sessionStorage (until sign-out)" },
      { id: "author-copy", category: "essential", storage: "On a printed receipt the visitor keeps" }
    ]
  });
  const expected = {
    en: ["this browser on this device", "current visit", "another service"],
    "zh-CN": ["这台设备的浏览器", "当前标签页", "另一项服务"],
    "zh-TW": ["這台裝置的瀏覽器", "目前分頁", "另一項服務"],
    ja: ["この端末のブラウザー"]
  };
  for (const [language, snippets] of Object.entries(expected)) {
    const page = core.pageConfig(language);
    const storage = page.services[0].storage;
    for (const snippet of snippets) assert.ok(storage.includes(snippet), language);
    assert.doesNotMatch(storage, /localStorage|sessionStorage|indexedDB|cookie/i);
    assert.doesNotMatch(page.preferenceStoragePurpose, /localStorage|sessionStorage/i);
    assert.ok(page.disclosures[0].storage.includes(page.storageMethods.firstCookie));
    assert.ok(page.disclosures[1].storage.includes("(until sign-out)"));
    assert.equal(page.disclosures[2].storage, "On a printed receipt the visitor keeps");
    assert.equal(page.policyHash, core.pageConfig("en").policyHash);
  }
  assert.match(core.pageConfig("zh-HK").services[0].storage, /這台裝置的瀏覽器/);
  assert.match(core.pageConfig("en-GB").services[0].storage, /this browser on this device/);
});

test("privacy uses a standalone overlay, localized policy links and explicit optional disclosures", () => {
  const core = plugin({ placement: "overlay", rememberAppearance: true, policyUrl:{default:"/privacy/", "zh-TW":"/zh-tw/privacy/"} });
  const config = core.pageConfig("zh-Hant");
  assert.equal(config.policyUrl, "/zh-tw/privacy/");
  assert.equal(config.showBanner, true);
  assert.throws(() => plugin({policyUrl:"javascript:alert(1)"}),/policyUrl/);
  assert.equal(config.disclosures[0].category, "preferences");
  assert.match(config.appearanceLabel, /字級/);
  assert.throws(() => plugin({ placement: "appearance", rememberAppearance: true, services: [service] }), /independent overlay/);
  assert.throws(() => plugin({ services: [service, service] }), /Duplicate/);
  assert.throws(() => plugin({ disclosures: [{id:"metrics",category:"essential"}],services:[service] }), /Inconsistent/);
  assert.throws(() => plugin({ services: {} }), /must be an array/);
  assert.equal(plugin({ requiredSettings: true }).pageConfig("en").noticeOnly, true);
});
