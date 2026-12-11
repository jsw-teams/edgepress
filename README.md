# EdgePress

EdgePress is a static site builder whose page source is Markdown. Markdown layout directives compose familiar headings, paragraphs, lists, and links into responsive sections. Themes extend a shared default with layouts, assets, tokens, and optional hooks. Production output is static HTML, CSS, JavaScript, and optional RSS, sitemap, and search files.

## Start editing

Use Node.js 18.18 or later.

```sh
npm install
edgepress server
```

Start with `content/pages/*.md` and `content/posts/*.md`. `edgepress server` opens the site preview at `http://127.0.0.1:8788/`; `/__edgepress/edit` is an optional local editing interface. Markdown remains the source for ordinary page structure and content.

```sh
edgepress build    # build a static site into dist/
edgepress serve    # serve the current dist/ output
edgepress dev      # build and serve the current dist/ output
edgepress d        # run the site's configured deployment command
edgepress new page "About"
edgepress new "A post"
```

`edgepress server` and `edgepress s` open the same local preview server. The site preview is the default route; the optional editor is loaded only from `/__edgepress/edit`. `edgepress serve` and `edgepress dev` serve static `dist/` output.

## Content and design

- Existing Markdown pages and posts stay in `content/pages/*.md` and `content/posts/*.md`; the editor creates new pages without a separate article type.
- Generated home and archive routes appear in the page list as editable pages. Saving either creates a Markdown source document; archive prose and title are rendered with the generated post list.
- Write page structure and content in Markdown. Use the layout directives below for responsive sections; ordinary page composition does not need a `.blocks.json` sidecar.
- Optional editor and Notion integrations remain available for importing or editing existing documents. Imported data keeps its original response fields; coverage is described in [Notion import and block editing](docs/NOTION.md).
- Shared header and footer content remains stored in `site.layout.json`; project settings are not exposed in the editor's main toolbar.
- Theme authors can extend `themes/default` with a theme directory containing `theme.json`, layouts, assets, and optional `theme.hooks.js`. A child theme can override only the files or tokens it needs and inherit the rest.
- Configure site plugins in `edgepress.config.*`. Enabled plugins contribute their output and runtime assets.
- Configure element interactions and Web Animations API keyframes from the contextual property workspace. Pages without those capabilities do not receive those runtimes.
- The animation runtime uses the browser Web Animations API; no third-party animation JavaScript library is bundled. Pages without animation definitions do not receive the runtime.
- The shipped theme directory contains only `themes/default`. Its CSS variables are the starting design system; site tokens and authored CSS can override them.
- Use `designSystem.stylesheets: ["bootstrap"]` to opt into the locally bundled Bootstrap CSS foundation. The build emits a static, fingerprinted stylesheet before the theme CSS; no CDN request or JavaScript runtime is added. Sites can keep only the CSS classes they need, and this does not add Bootstrap button styling unless its button classes are used.
- Add a generic `icon` element with a Tabler outline icon name. Icons render as accessible spans backed by a local Tabler font subset; no inline SVG is generated. Only glyphs used by the built pages are emitted. `props.className` accepts validated utility and site classes for any element.
- Default fenced code blocks use a high-contrast reading surface. Sites can tune `--ep-color-code-surface`, `--ep-color-code-header`, `--ep-color-code-border`, `--ep-color-code-text`, and `--ep-color-code-muted` in theme or site tokens.
- Code blocks are editable in place. The language picker identifies common languages from the source, shows the language label and icon, and lets authors search or choose any Notion code language.
- Static builds always emit `/favicon.ico` using the site's brand color and mark. Put a site-specific `favicon.ico` in `static/` to override it. The default header and footer add responsive row spacing when navigation or resource links wrap.
- Configure built-in capabilities under `plugins`. Search, RSS, and Sitemap are enabled by default. RSS and Sitemap files use direct routes (`/rss.xml` and `/sitemap.xml`) and do not add footer or discovery links by default. Set `showLink: true` explicitly to publish their links. Set each plugin's `enabled` property to `false` to omit its generated assets or files. RSS and Sitemap require a valid public `site.url`. The former `site.search.enabled` option remains supported.
- Set `plugins.consent.enabled: true` to add the privacy choices plugin. `privacy.consent` remains supported for existing sites. Entries in `services` describe scripts that may run after consent. Entries in `disclosures` describe services and providers without loading code. Only configured purposes are shown; when no optional service is configured, the consent plugin and its footer control are omitted. Changes to the configured service policy invalidate earlier saved choices.
- Every production page receives EdgePress keyboard-focus and forced-colors styles. Builds check core design-token contrast and fail with the route and missing accessible names when required page landmarks, headings, image alternatives, links, buttons, or form labels are missing.
- Set `plugins.toc.enabled: true` to make the reading-navigation plugin available, then add `toc: true` to a page or post's frontmatter to show its viewport-aware table of contents.
- Set `plugins.dataSaver.enabled: true` to defer media requests. In full mode, no persistent switch is shown. If the document load remains pending, a temporary text-first option appears; saver mode uses media placeholders with explicit load and retry controls, and its footer links back to the full version. Browsers without JavaScript receive safe direct links to eligible media.
- Configure `site.errors` to customize the static `404.html`, `403.html`, `5xx.html`, `500.html`, `502.html`, `503.html`, and `504.html` files. These pages use the selected theme and site styles, include no editor, business, or plugin runtime, and set `noindex` metadata. Configure the static host to use the matching file for each status code.
- The editor's document surface and editing behavior are project-authored CSS and JavaScript. Bootstrap supplies existing workspace primitives and Tabler supplies common icons. Production pages receive only the runtimes and vendor assets they use; the editor is not included in the site output. `npm run vendor:sync` refreshes the checked-in vendor assets from the locked dependencies, and `npm run vendor:check` verifies that they match.
- Register trusted site CSS and JavaScript with `site.stylesheets` and `site.clientModules`. Route lists keep business assets off pages that do not use them; these URLs must point to files in the site's static directory. The build emits content-hashed sibling files and updates the page references automatically, preserving relative URLs inside CSS while allowing long-lived caching.
- Define `permalinks.post` and `permalinks.page` patterns with `:year`, `:month`, `:i_month`, `:day`, `:i_day`, `:hour`, `:minute`, `:second`, `:timestamp`, `:title`, `:post_title`, `:name`, `:slug`, `:id`, `:category`, `:hash`, `:lang`, and scalar frontmatter fields. Explicit `url` or `permalink` frontmatter takes precedence.
- Custom themes may provide synchronous helpers in `theme.hooks.js`, a `highlight(code, language, context)` function for fenced code, and `beforeBuild` or `afterBuild` lifecycle hooks. Helper results are escaped with `{{helper:name ...}}`; use `{{{helper:name ...}}}` only for intentional trusted markup.
- Declare custom theme glyphs in `theme.icons` as Tabler icon names. EdgePress validates the names and emits only the required font subset and CSS rules; themes can render accessible spans without inline SVG.
- Theme hooks are trusted project JavaScript. Generated content cannot register modules, and inline SVG returned by a custom element renderer fails the build. Prefer CSS and text for decoration; use content images only when they explain the material.

### Markdown layout sections

Layout directives wrap regular Markdown. Headings, paragraphs, lists, tables, inline formatting, and links keep their usual syntax. Add an optional anchor and a named variant after the layout name, for example `::: hero #welcome spotlight`. `hero`, `split`, and `feature` use a line containing only `---` to separate their columns.

```md
::: hero
# A useful, specific page title

Explain what the visitor can do in one short paragraph.

[Open the service](/service/)

---

### Start here

- [Browse the guide](/guide/)
- [Read the latest update](/journal/)
:::

::: cards
## Choose a starting point

Related services or topics belong in this list.

- [Service one](/one/) — A short description of the task it supports.
- [Service two](/two/) — A distinct description and a direct destination.
:::

::: steps
## How it works

1. **Choose a page.** Start with the route that matches the task.
2. **Follow the instructions.** Keep each step focused on one action.
3. **Check the result.** State what the visitor should see next.
:::

::: callout
**A practical note**

Use a callout for a limitation or next step that readers need beside this section.
:::

::: metrics #service-facts compact
## At a glance

| Item | Value | Note |
| --- | ---: | --- |
| Public pages | 12 | Current site routes |
| Languages | 3 | English and Chinese |
:::

::: faq #common-questions flat
## Common questions

### Does this need a script?

No. The disclosure uses native HTML and works without JavaScript.

### Can answers contain Markdown?

Yes. Answers may contain paragraphs, lists, links, and code.
:::
```

The supported layouts are `hero`, `cards`, `steps`, `split`, `callout`, `feature`, `tiles`, `timeline`, `metrics`, `faq`, `action`, `links`, and `mount`. Variants are validated per layout. FAQ sections use native `<details>` elements; there is no added JavaScript request. A quoted accessible label lets Markdown declare an empty mount point for a site's own interaction script:

```md
::: mount #camera-tool "Camera and photo question search"
:::
```

Layouts use theme tokens and adapt to narrow screens. Nested directives produce a source-line error; ordinary fenced code examples remain unchanged. Markdown stays the source for page content and composition; an application mount contains only the small boundary needed to start that page's own interaction.

Markdown pages are the primary authoring format. Existing structured page files can be read during migration; the current layout grammar is the reference for new pages. See [CLI commands](docs/CLI.md), [Theme and Hexo-style customization](docs/THEME_DEV.md), [Interactions](docs/INTERACTIONS.md), [Animations](docs/ANIMATIONS.md), [Languages](docs/I18N.md), [Data saver](docs/DATA-SAVER.md), and [Build and deployment](docs/DEPLOYMENT.md).

## Build properties

- Markdown remains the source for ordinary page content; existing posts continue to render from their current files.
- Markdown layout names and variants are validated before rendering. Content files cannot execute arbitrary JavaScript.
- Interaction, animation, consent, TOC, search, and data-saver assets are emitted only when their features are enabled and used. TOC assets are limited to author-enabled documents. The small accessibility stylesheet is included on all production pages. Editor-only selection metadata is added to local preview output, not production pages.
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
