# EdgePress quick start

## 1. Configure a site

Edit `site.config.js` with the real title, URL, language, navigation, theme tokens, and output paths. Keep per-site brand colors and logos in this file and the site's own assets.

## 2. Write Markdown

```sh
edgepress new "A post"
edgepress new page "About"
```

Posts go under `content/posts/`; pages go under `content/pages/`. Markdown supports headings, paragraphs, links, images, quotes, ordered and unordered lists, tables, and fenced code. Set `url` in frontmatter when a site needs a specific legacy route.

## 3. Use Studio

```sh
edgepress s
```

Open the printed loopback URL. Create a page, edit Markdown, add visual elements, arrange elements in containers, and set responsive properties. Save a selected element as a component to reuse its structure. Interaction and animation controls are available as separate element tasks. Unsaved changes render in an isolated preview; Save writes source files and rebuilds `dist/`.

## 4. Build and inspect

```sh
edgepress build
edgepress serve
```

Inspect `dist/` for page routes, fingerprinted assets, search indexes, and—after setting `site.url` to the public HTTP(S) origin—RSS and sitemap files. Test the final URLs and any site-specific camera, OCR, media, or client modules in an actual browser before deploying.

## 5. Deploy

Publish the contents of `dist/` through the static hosting provider already configured for the site. Preserve provider redirects, security headers, cache rules, and custom client modules. Hashed assets can use long immutable caching; HTML should be revalidated regularly.
