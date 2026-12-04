import test from "node:test";
import assert from "node:assert/strict";
import { formatDocumentUrl } from "../src/permalinks.js";

test("site permalink patterns resolve date, title, slug, category, ID, and language tokens", () => {
  const route = formatDocumentUrl({
    kind: "post",
    slug: "2026-12-04-starter",
    pattern: ":year/:month/:day/:category/:post_title/",
    data: { title: "Traffic Safety", date: "2026-12-04 09:30:15", category: "Road Rules" },
    language: "en-US"
  });
  assert.equal(route, "/2026/12/04/road-rules/traffic-safety/");
  assert.equal(formatDocumentUrl({
    kind: "page",
    slug: "about",
    pattern: "/:lang/:id/",
    data: { id: "about-page" },
    language: "zh-TW"
  }), "/zh-tw/about-page/");
});

test("Hexo-style path, numeric date, filename, post title, timestamp, hash, and custom tokens resolve safely", () => {
  const date = "2026-12-04 09:30:15";
  const expectedTimestamp = String(Math.floor(Date.UTC(2026, 11, 4, 9, 30, 15) / 1000));
  const route = formatDocumentUrl({
    kind: "post",
    slug: "first-ride",
    pattern: "/:year/:i_month/:i_day/:title/:name/:post_title/:timestamp/:hash/:series/",
    data: { title: "First Ride", date, sourcePath: "folder/first-ride", series: "Road Rules" }
  });
  assert.match(route, new RegExp(`^/2026/12/4/folder/first-ride/first-ride/first-ride/${expectedTimestamp}/[a-f0-9]{12}/road-rules/$`));
  assert.equal(formatDocumentUrl({
    kind: "post", slug: "ride", pattern: "/:timestamp/", data: { date: "2026-12-04T09:30:15+08:00" }
  }), `/${Math.floor(Date.parse("2026-12-04T09:30:15+08:00") / 1000)}/`);
  assert.equal(formatDocumentUrl({
    kind: "post", slug: "post", pattern: "/:category/:lang/:section/",
    data: { date, categories: ["foo", "bar"], permalink_defaults: { lang: "ja", section: "news" } }
  }), "/foo/bar/ja/news/");
});

test("explicit document URLs take precedence and unsafe or unknown patterns fail clearly", () => {
  assert.equal(formatDocumentUrl({ explicit: "/archive/custom/", pattern: "/:year/:title/", kind: "post", slug: "a", data: { date: "2026-01-01" } }), "/archive/custom/");
  assert.throws(() => formatDocumentUrl({ pattern: "/:year/:missing/", kind: "post", slug: "a", data: { date: "2026-01-01" } }), /Unknown permalink token/);
  assert.throws(() => formatDocumentUrl({ pattern: "/posts/../:title/", kind: "post", slug: "a", data: { date: "2026-01-01" } }), /Invalid permalink pattern/);
});
