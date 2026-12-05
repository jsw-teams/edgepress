# EdgePress quick start

## 1. Configure a site

Edit `site.config.js` with the real title, URL, language, navigation, theme tokens, and output paths. Keep per-site brand colors and logos in this file and the site's own assets.

## 2. Write Markdown

```sh
edgepress new "A post"
edgepress new page "About"
```

Posts go under `content/posts/`; pages go under `content/pages/`. Markdown supports headings, paragraphs, links, images, quotes, ordered and unordered lists, tables, and fenced code. Set `url` in frontmatter when a site needs a specific legacy route.

## 3. Use Editor

```sh
edgepress server
```

The loopback root opens the site preview. Enter /__edgepress/edit to load the editor, optionally adding ?file=pages%2Fabout.md for a specific page. The Canvas and Markdown views use the same full-size workspace. Edit blocks in the page flow or edit the source with line numbers. Save writes source files and refreshes the local preview; Preview switches to the generated page.

## 4. Build and inspect

```sh
edgepress build
edgepress serve
```

Inspect `dist/` for page routes, fingerprinted assets, search indexes, and—after setting `site.url` to the public HTTP(S) origin—RSS and sitemap files. Test the final URLs and any site-specific camera, OCR, media, or client modules in an actual browser before deploying.

## 5. Deploy

Publish the contents of `dist/` through the static hosting provider already configured for the site. Preserve provider redirects, security headers, cache rules, and custom client modules. Hashed assets can use long immutable caching; HTML should be revalidated regularly.
