# Edit the design

EdgePress sites are edited as files. Markdown owns the content; the theme owns shared layout and presentation; `site.config.js` selects a theme and sets site-wide options.

## Change a site

| Change | File |
| --- | --- |
| Page or post text | `content/pages/*.md`, `content/posts/*.md` |
| Site title, navigation, theme | `site.config.js` |
| Colors and content width | `themes/<name>/theme.json` tokens |
| Type scale, spacing, shared layout | `themes/<name>/assets/theme.css` and `tokens.css` |
| Header and footer markup | `themes/<name>/layouts/partials/` |
| Page layout | `themes/<name>/layouts/` |
| Reusable Markdoc markup | `themes/<name>/blocks/` and `theme.json` |
| Small browser interaction | `themes/<name>/assets/` or `plugins/` |

## Keep content portable

Start with standard Markdown. Add a Markdoc block when the page needs a repeated structure or a clear semantic region. Put wording in the Markdown slot and presentation in the theme. Keep page-specific CSS in the site's own theme instead of adding selectors for one page to Canvas.

## Extend Canvas

Create `themes/<name>/theme.json`, set `"extends": "canvas"`, then select the new name in `site.config.js`. Change tokens first. Add or override a template, stylesheet, or component only when a token cannot express the change. Themes inherit files they do not provide.

## Build and publish

Use `edgepress g` to generate the static site in `dist/`. Publish that directory through the static host already used by the site; EdgePress has no provider-specific deployment adapter.

See [content and components](CONTENT.md), [theme development](THEME_DEV.md), and [deployment](DEPLOYMENT.md) for syntax and examples.
