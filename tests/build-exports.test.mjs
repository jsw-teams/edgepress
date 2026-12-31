import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSite } from "../src/build.js";

test("category pages and blog exports are generated inside the EdgePress build lifecycle", async () => {
  const root = await import("node:fs/promises").then(({ mkdtemp }) => mkdtemp(join(tmpdir(), "edgepress-exports-")));
  const outputDir = join(root, "dist");
  try {
    await mkdir(join(root, "content", "posts"), { recursive: true });
    await mkdir(join(root, "content", "pages", "home"), { recursive: true });
    await mkdir(join(root, "content", "pages", "categories", "hosting"), { recursive: true });
    await mkdir(join(root, "static"), { recursive: true });
    await writeFile(join(root, "components.json"), "{}", "utf8");
    await writeFile(join(root, "content", "posts", "one.md"), `---\ntitle: First post\nlang: en\ndate: 2026-12-01\ncategory: Blog\nurl: /blog/2026/12/first-post/\nsummary: A real summary.\n---\nBody.\n`, "utf8");
    await writeFile(join(root, "content", "posts", "two.md"), `---\ntitle: Second post\nlang: en\ndate: 2026-12-02\ncategory: Hosting\nurl: /blog/2026/12/second-post/\nsummary: Another summary.\n---\nBody.\n`, "utf8");
    await writeFile(join(root, "content", "pages", "home", "en.md"), `---\ntitle: Home\nlang: en\nurl: /\nhomepage: true\n---\n{% collection id="dated-notes" from="posts" layout="newspaper" %}{% /collection %}\n`, "utf8");
    await writeFile(join(root, "content", "pages", "categories", "hosting", "en.md"), `---\ntitle: Hosting\nlang: en\ncategory: Hosting\nurl: /categories/hosting/\ndate: 2026-12-03\n---\nIntro text.\n\n{% collection id="category-articles" layout="list" as="nav" %}\n## Articles\n\n- placeholder\n{% /collection %}\n\n[All posts](/archives/)\n`, "utf8");

    await buildSite({
      site: { title: "Export fixture", description: "Build test", url: "https://example.test", language: "en" },
      navigation: [],
      i18n: { defaultLanguage: "en" },
      theme: { name: "canvas" },
      components: { search: { enabled: true }, rss: { enabled: true, showLink: false }, sitemap: { enabled: true }, postNavigation: { enabled: true } },
      homeFeed: { hiddenCategories: ["blog"] },
      build: {
        contentDir: "content",
        pagesDir: "content/pages",
        staticDir: "static",
        assetsDir: "content/assets",
        themesDir: resolve(process.cwd(), "themes"),
        outputDir,
        cacheDir: join(root, "cache"),
        incremental: false,
        categoryPages: { directory: "categories", heading: "## Articles", emptyMessage: "No posts yet.", archiveLink: "[All posts](/archives/)" },
        blogExports: { enabled: true, pathPrefix: "/blog/", title: "Export fixture journal", description: "Verified posts", language: "en" }
      }
    }, root);

    const category = await readFile(join(outputDir, "categories", "hosting", "index.html"), "utf8");
    assert.match(category, /Second post/);
    assert.doesNotMatch(category, /First post/);
    assert.doesNotMatch(category, /placeholder/);
    const index = JSON.parse(await readFile(join(outputDir, "blog", "search-index.json"), "utf8"));
    assert.deepEqual(index.map((post) => post.title), ["Second post", "First post"]);
    const feed = await readFile(join(outputDir, "blog", "rss.xml"), "utf8");
    assert.match(feed, /Export fixture journal/);
    assert.match(feed, /Another summary/);
    assert.match(feed, /<category>Hosting<\/category>/);
    const article = await readFile(join(outputDir, "blog", "2026", "12", "second-post", "index.html"), "utf8");
    assert.doesNotMatch(article, /href="\/rss\.xml"/);
    assert.match(article, /class="ep-post-navigation"/);
    assert.match(article, /href="\/blog\/2026\/12\/first-post\/"/);
    const [home, archive] = await Promise.all([
      readFile(join(outputDir, "index.html"), "utf8"),
      readFile(join(outputDir, "archives", "index.html"), "utf8")
    ]);
    assert.doesNotMatch(home, /class="ep-post-category">Blog<\/span>/);
    assert.match(home, /class="ep-post-category">Hosting<\/span>/);
    assert.doesNotMatch(archive, /class="ep-badge ep-badge--info">Blog<\/span>/);
    assert.match(archive, /class="ep-badge ep-badge--info">Hosting<\/span>/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
