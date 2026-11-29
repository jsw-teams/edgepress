# EdgePress

EdgePress is a small static site builder for Markdown content and reusable visual elements. The production output is plain HTML, CSS, JavaScript, RSS, a sitemap, and—when enabled—a local search index. The editor itself is served only by the local development command.

## Start editing

Use Node.js 18.18 or later.

```sh
npm install
edgepress s
```

Open `http://127.0.0.1:8788`. Studio previews each page at its real route. Markdown headings, paragraphs, lists, tables, quotes, and code blocks appear in the layer list; select one on the canvas or in the layer list to edit, duplicate, or delete it. Double-click a Markdown block to open its source in the inspector. Visual elements remain stored in a `.blocks.json` sidecar. Save, close, and reopen a document to continue editing it. `Ctrl/Cmd+S` saves, `Ctrl/Cmd+Z` undoes, and `Ctrl/Cmd+K` opens the command palette.

```sh
edgepress build    # build a static site into dist/
edgepress serve    # serve the current dist/ output
edgepress dev      # build and serve the current dist/ output
edgepress new page "About"
edgepress new "A post"
```

`edgepress s` opens the visual editor and local preview. `edgepress dev` remains the production-style static preview on port 8787.

## Content and design

- Write articles and pages in `content/posts/*.md` and `content/pages/*.md`.
- Add visual elements in Studio. Layout data is stored beside Markdown as a `.blocks.json` file and referenced by frontmatter.
- Use `container`, `section`, `list`, and `component` elements to arrange reusable content. Element styles and responsive overrides are part of the saved data.
- Save a selected element as a reusable component in `content/components/`.
- Configure element interactions and Web Animations API keyframes from the element task panels. Pages without those capabilities do not receive those runtimes.
- Start motion with the small animated examples. Duration and trigger are direct controls; detailed tracks, keyframes, curve settings, and nested timelines are in the advanced timeline workspace.
- The shipped theme directory contains only `themes/default`. Its CSS variables are the starting design system; site tokens and authored CSS can override them.
- Set `site.search.enabled: false` to remove the built-in search control, drawer, and generated search indexes. This leaves RSS and other site features intact.
- Set `privacy.consent.enabled` to show the consent banner and settings panel. Optional scripts load only when their configured category is accepted.
- Set `privacy.dataSaver.enabled` to defer page images, audio, video, and embedded frames when the browser requests reduced data or the reader enables it. The page control can load media on demand; original media remains in `<noscript>` output.
- Register trusted site CSS and JavaScript with `site.stylesheets` and `site.clientModules`. Route lists keep business assets off pages that do not use them; these URLs must point to files in the site's static directory.

The element format is documented in [Element layouts](docs/ELEMENTS.md). Studio workflows and saved files are described in [Studio](docs/STUDIO.md). See [Interactions](docs/INTERACTIONS.md), [Animations](docs/ANIMATIONS.md), [Languages](docs/I18N.md), [Data saver](docs/DATA-SAVER.md), and [Build and deployment](docs/DEPLOYMENT.md).

## Build properties

- Markdown remains the source for ordinary article content.
- Element layouts are validated before preview and save. Content files cannot execute arbitrary JavaScript.
- Interaction, animation, consent, and data-saver assets are emitted only when the site uses them. Studio-only selection metadata is added to local preview output, not production pages.
- Static output can be hosted on any static file service. EdgePress does not require a database, API server, or cloud-specific runtime.
- `edgepress s` binds to loopback by default. Set `HOST` and `PORT` only when the editor must listen elsewhere.

## Develop EdgePress

```sh
npm test
edgepress build
edgepress s
```

Package versions follow `YYYY.MM.N`. The CLI, editor, renderer, theme assets, and default theme are included in the npm package.
