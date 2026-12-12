# EdgePress

EdgePress is a zero-runtime-dependency static site builder with Markdown as its page source. It builds static HTML and assets, with optional search, RSS, sitemap, `llms.txt`, multilingual routes, media previews, and data-saving behavior.

Use Node.js 18.18 or later.

```sh
npm install
edgepress server
```

`edgepress server` builds and serves a local preview. Write pages and posts in `content/pages/*.md` and `content/posts/*.md`.

```sh
edgepress build
edgepress serve
edgepress dev
edgepress new page "About"
```

## Markdown composition

Markdown headings, paragraphs, lists, tables, images, and links work inside semantic blocks. Attributes, nesting, named slots, tabs, disclosures, cards, galleries, callouts, and typed mounts are documented in [Markdown page elements](docs/ELEMENTS.md).

```md
:::: bento #work cols=3 gap=lg surface=elevated
::: card variant=featured
@eyebrow
:badge[Maintained]{tone=success}:

@title
## A useful project

@body
Explain what it does and who it helps.

@actions
:button[Open project](/projects/example/):
:::
::::
```

Markdown cannot emit raw structural HTML or executable JavaScript. A `mount` directive provides validated JSON data to a trusted, route-scoped client module. Themes may register additional safe block names in `theme.json`.

## Themes and accessibility

Themes extend `themes/default` through `theme.json`, CSS assets, layouts, and optional build-time hooks. Site tokens and CSS can tailor typography, surfaces, color, and spacing. Tabler icons are validated and emitted as local subsets. The default theme includes light and dark palettes, visible keyboard focus, and reduced-motion handling.

Builds validate page landmarks, headings, image alternatives, links, controls, and design-token contrast. They preserve canonical URLs, OpenGraph and JSON-LD metadata, `hreflang` links, localized home routes, `sitemap.xml`, and `llms.txt` when configured.

## Plugins and site assets

Configure search, RSS, sitemap, table of contents, consent, and data-saving behavior under `plugins`. Data-saving notices appear only when the browser reports a slow connection or a user preference. Site stylesheets and client modules belong in `site.config.js` and can be limited to selected routes.

See [theme development](docs/THEME_DEV.md), [internationalization](docs/I18N.md), and [deployment](docs/DEPLOYMENT.md). Run `npm test` for the EdgePress test suite.
