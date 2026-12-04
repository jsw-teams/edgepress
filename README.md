# EdgePress

EdgePress is a small static site builder for Markdown content and reusable visual elements. The production output is plain HTML, CSS, JavaScript, optional RSS and sitemap files when `site.url` is configured, and—when enabled—a local search index. The Notion-style document editor is served only by the local development command.

## Start editing

Use Node.js 18.18 or later.

```sh
npm install
edgepress s
```

Open `http://127.0.0.1:8788`. Articles open as a document canvas: headings, paragraphs, lists, quotes, code, imported Notion blocks, images, and video blocks stay in reading order. Select text for inline bold, italic, strikethrough, code, and link controls. Article details edit date, category, tags, and summary in frontmatter. Media blocks show their content in the canvas and expose source, alternative text, captions, accessible names, and replacement controls beside the media. Use `/` or the plus control to insert blocks, drag to reorder, and open a block's context menu to change type, edit details, duplicate, or delete. **Markdown** shows the same article source. Preview opens the page at its real route. `Ctrl/Cmd+S` saves, `Ctrl/Cmd+Z` undoes, and `Ctrl/Cmd+K` opens commands.

```sh
edgepress build    # build a static site into dist/
edgepress serve    # serve the current dist/ output
edgepress dev      # build and serve the current dist/ output
edgepress d        # run the site's configured deployment command
edgepress new page "About"
edgepress new "A post"
```

### Edit a page as a document

![EdgePress document editor editing blocks, adding a heading, and switching to Markdown](docs/assets/editor-notion-document-editing.gif)

The recording shows editing the page body directly, inserting a heading, switching to the Markdown source, and returning to preview.

`edgepress s` opens the document editor and local preview. `edgepress dev` remains the production-style static preview on port 8787.

## Content and design

- Write articles and pages in `content/posts/*.md` and `content/pages/*.md`.
- Add visual elements from the document's block picker. Layout data is stored beside Markdown as a `.blocks.json` file and referenced by frontmatter.
- Import Notion API JSON or block-list responses in the editor. Rich text and media appear in the document flow; image, video, audio, and file blocks expose their content and accessible metadata in context. Other structured fields remain editable in the block inspector. Import/export coverage is described in [Notion import and block editing](docs/NOTION.md).
- Edit the shared site header and footer from the project layout control. Brand text, localized navigation, footer copy, and footer links are saved in `site.layout.json`; saving rebuilds the static output and local preview. Existing trusted footer HTML is presented as editable text and links when this layout is first saved.
- Use `container`, `section`, `list`, and `component` elements to arrange reusable content. Element styles and responsive overrides are part of the saved data.
- Save a selected element as a reusable component in `content/components/`.
- Configure element interactions and Web Animations API keyframes from the contextual property workspace. Pages without those capabilities do not receive those runtimes.
- The animation runtime uses the browser Web Animations API; no third-party animation JavaScript library is bundled. Pages without animation definitions do not receive the runtime.
- The shipped theme directory contains only `themes/default`. Its CSS variables are the starting design system; site tokens and authored CSS can override them.
- Use `designSystem.stylesheets: ["bootstrap"]` to opt into the locally bundled Bootstrap CSS foundation. The build emits a static, fingerprinted stylesheet before the theme CSS; no CDN request or JavaScript runtime is added. Sites can keep only the CSS classes they need, and this does not add Bootstrap button styling unless its button classes are used.
- Add a generic `icon` element with a Tabler outline icon name. Icons render as accessible spans backed by a local Tabler font subset; no inline SVG is generated. Only glyphs used by the built pages are emitted. `props.className` accepts validated utility and site classes for any element.
- Default fenced code blocks use a high-contrast reading surface. Sites can tune `--ep-color-code-surface`, `--ep-color-code-header`, `--ep-color-code-border`, `--ep-color-code-text`, and `--ep-color-code-muted` in theme or site tokens.
- Static builds always emit `/favicon.ico` using the site's brand color and mark. Put a site-specific `favicon.ico` in `static/` to override it. The default header and footer add responsive row spacing when navigation or resource links wrap.
- Configure built-in capabilities under `plugins`. Search, RSS, and Sitemap are enabled by default. Set each plugin's `enabled` property to `false` to omit its generated assets, files, and links. RSS and Sitemap require a valid public `site.url`. The former `site.search.enabled` option remains supported.
- Set `plugins.consent.enabled: true` to add the privacy choices plugin. `privacy.consent` remains supported for existing sites. Entries in `services` describe scripts that may run after consent. Entries in `disclosures` describe services and providers without loading code. Only configured purposes are shown; when no optional service is configured, the consent plugin and its footer control are omitted. Changes to the configured service policy invalidate earlier saved choices.
- Every production page receives EdgePress keyboard-focus and forced-colors styles. Builds check core design-token contrast and fail with the route and missing accessible names when required page landmarks, headings, image alternatives, links, buttons, or form labels are missing.
- Set `plugins.toc.enabled: true` to make the reading-navigation plugin available, then add `toc: true` to an article's frontmatter to show its viewport-aware table of contents. The per-article editor control enables the site plugin when needed and saves the setting to Markdown.
- Set `plugins.dataSaver.enabled: true` to defer media requests. In full mode, no persistent switch is shown. If the document load remains pending, a temporary text-first option appears; saver mode uses media placeholders with explicit load and retry controls, and its footer links back to the full version. Browsers without JavaScript receive safe direct links to eligible media.
- Configure `site.errors` to customize the static `404.html`, `403.html`, `5xx.html`, `500.html`, `502.html`, `503.html`, and `504.html` files. These pages use the selected theme and site styles, include no editor, business, or plugin runtime, and set `noindex` metadata. Configure the static host to use the matching file for each status code.
- The editor's document surface and editing behavior are project-authored CSS and JavaScript. Bootstrap supplies existing workspace primitives and Tabler supplies common icons. Production pages receive only the runtimes and vendor assets they use; the editor is not included in the site output. `npm run vendor:sync` refreshes the checked-in vendor assets from the locked dependencies, and `npm run vendor:check` verifies that they match.
- Register trusted site CSS and JavaScript with `site.stylesheets` and `site.clientModules`. Route lists keep business assets off pages that do not use them; these URLs must point to files in the site's static directory. The build emits content-hashed sibling files and updates the page references automatically, preserving relative URLs inside CSS while allowing long-lived caching.
- Define `permalinks.post` and `permalinks.page` patterns with `:year`, `:month`, `:i_month`, `:day`, `:i_day`, `:hour`, `:minute`, `:second`, `:timestamp`, `:title`, `:post_title`, `:name`, `:slug`, `:id`, `:category`, `:hash`, `:lang`, and scalar frontmatter fields. Explicit `url` or `permalink` frontmatter takes precedence.
- Custom themes may provide synchronous helpers in `theme.hooks.js`, a `highlight(code, language, context)` function for fenced code, and `beforeBuild` or `afterBuild` lifecycle hooks. Helper results are escaped with `{{helper:name ...}}`; use `{{{helper:name ...}}}` only for intentional trusted markup.
- Declare custom theme glyphs in `theme.icons` as Tabler icon names. EdgePress validates the names and emits only the required font subset and CSS rules; themes can render accessible spans without inline SVG.
- Custom elements and theme hooks are trusted project JavaScript. Generated content cannot register modules, and inline SVG returned by a custom element renderer fails the build. Use Tabler font icons and raster artwork.

The element format is documented in [Element layouts](docs/ELEMENTS.md). Editor workflows and saved files are described in [Editor](docs/EDITOR.md). See [CLI commands](docs/CLI.md), [Notion import and block editing](docs/NOTION.md), [Agent editing](docs/AGENT_API.md), [Theme and Hexo-style customization](docs/THEME_DEV.md), [Interactions](docs/INTERACTIONS.md), [Animations](docs/ANIMATIONS.md), [Languages](docs/I18N.md), [Data saver](docs/DATA-SAVER.md), and [Build and deployment](docs/DEPLOYMENT.md).

## Build properties

- Markdown remains the source for ordinary article content.
- Element layouts are validated before preview and save. Content files cannot execute arbitrary JavaScript.
- Interaction, animation, consent, TOC, search, and data-saver assets are emitted only when their features are enabled and used. TOC assets are limited to author-enabled articles. The small accessibility stylesheet is included on all production pages. Editor-only selection metadata is added to local preview output, not production pages.
- Static output can be hosted on any static file service. EdgePress does not require a database, API server, or cloud-specific runtime.
- `edgepress s` binds to loopback by default. Set `HOST` and `PORT` only when the editor must listen elsewhere.

## Develop EdgePress

```sh
npm test
edgepress build
edgepress s
```

Package versions follow `YYYY.MM.N`. The CLI, editor, renderer, theme assets, and default theme are included in the npm package.

See [built-in plugins and privacy limits](docs/PLUGINS.md) for configuration and behavior.
