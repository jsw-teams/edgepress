# Edit the design

EdgePress sites are edited as files. Markdown owns the content; the theme owns shared layout and presentation; `site.config.js` selects a theme and sets site-wide options.

## Change a site

| Change | File |
| --- | --- |
| Page text | `content/pages/<slug>/<language>.md` through `build.pagesDir` |
| Article text and data | `content/posts/**/*.md`, `content/data/` |
| Site title, navigation, theme | `site.config.js` |
| Header avatar and browser icon | `site.logo` and `site.faviconImage` in `site.config.js`; keep both files in `static/` |
| Colors and content width | `themes/<name>/theme.json` tokens |
| Type scale, spacing, shared layout | `themes/<name>/assets/theme.css` and `tokens.css` |
| Header and footer markup | `themes/<name>/layouts/partials/` |
| Page layout | `themes/<name>/layouts/` |
| Reusable content blocks | `themes/<name>/blocks/` and `theme.json` |
| Small browser interaction | `themes/<name>/assets/` or `components/` |

## Keep content portable

Start with standard Markdown. Add an EdgePress block when the page needs a repeated structure or a clear semantic region. Put wording in the Markdown slot and presentation in the theme. Keep page-specific CSS in the site's own theme instead of adding selectors for one page to Canvas.

## Visual contract

- Project index: identify the work in one short paragraph, then show the project directory and recent notes.
- Journal: lead with a useful editorial route, then show dated writing. Keep article text in a readable measure.
- Tool: put the working control first, explain limits beside it, and keep progress, errors, results, and privacy visible.
- Status page: show overall state and update time first, then service rows and their history.
- Use real copy and semantic headings. Keep page edges and section spacing close to the content; do not add filler or force equal-height cards.
- Use Canvas color, type, spacing, and radius tokens. Keep normal text contrast at least 4.5:1 and make focus visible.
- Start narrow. At 320, 768, 1024, and 1440 CSS pixels, preserve reading order and every action; collapse columns when labels or controls no longer fit.
- Keep site-specific layout in the site's own stylesheet.

The implementation workflow is in [the site-design skill](../.agents/skills/site-design/SKILL.md). It uses principles from Addy Osmani's frontend UI skill, GitHub Primer, and Apple's Human Interface Guidelines without copying another product's branding or page layout.

## Extend Canvas

Create `themes/<name>/theme.json`, set `"extends": "canvas"`, then select the new name in `site.config.js`. Change tokens first. Add or override a template, stylesheet, or component only when a token cannot express the change. Themes inherit files they do not provide.

## Build and publish

Use `edgepress g` to generate the static site in `dist/`. Publish that directory through the static host already used by the site; EdgePress has no provider-specific deployment adapter.

See [content and components](CONTENT.md), [theme development](THEME_DEV.md), and [deployment](DEPLOYMENT.md) for syntax and examples.
