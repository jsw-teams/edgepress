# EdgePress

EdgePress is a small static site builder for Markdown content and reusable visual elements. The production output is plain HTML, CSS, JavaScript, RSS, a sitemap, and a local search index; the editor itself is served only by the local development command.

## Start editing

Use Node.js 18.18 or later.

```sh
npm install
npm run s
```

Open `http://127.0.0.1:8788`. The Studio builds a local site preview, edits Markdown and element sidecars, and rebuilds the production output on request. `Ctrl/Cmd+S` saves, `Ctrl/Cmd+Z` undoes, and `Ctrl/Cmd+K` opens the command palette.

```sh
npm run build      # build a static site into dist/
npm run serve      # serve the current dist/ output
npm run dev        # build and serve the current dist/ output
npm run new -- page "About"
npm run new -- "A post"
npm test
```

`edgepress s` is the visual editor and local preview command. `edgepress dev` remains the production-style static preview on port 8787.

## Content and design

- Write articles and pages in `content/posts/*.md` and `content/pages/*.md`.
- Add visual elements in Studio. Layout data is stored beside Markdown as a `.blocks.json` file and referenced by frontmatter.
- Use `container`, `section`, `list`, and `component` elements to arrange reusable content. Element styles and responsive overrides are part of the saved data.
- Save a selected element as a reusable component in `content/components/`.
- Configure element interactions and Web Animations API keyframes from the element task panels. Pages without those capabilities do not receive those runtimes.
- The shipped theme directory contains only `themes/default`. Its CSS variables are the starting design system; site tokens and authored CSS can override them.
- Set `privacy.consent.enabled` to show the consent banner and settings panel. Optional scripts load only when their configured category is accepted.
- Register trusted site CSS and JavaScript with `site.stylesheets` and `site.clientModules`. Route lists keep business assets off pages that do not use them; these URLs must point to files in the site's static directory.

The element format is documented in [Element layouts](docs/ELEMENTS.md). Studio workflows and saved files are described in [Studio](docs/STUDIO.md). See [Interactions](docs/INTERACTIONS.md), [Animations](docs/ANIMATIONS.md), [Languages](docs/I18N.md), and [Build and deployment](docs/DEPLOYMENT.md).

## Build properties

- Markdown remains the source for ordinary article content.
- Element layouts are validated before preview and save. Content files cannot execute arbitrary JavaScript.
- Theme assets are content-hashed. Interaction, animation, and consent assets are emitted only when the site uses them.
- Static output can be hosted on any static file service. EdgePress does not require a database, API server, or cloud-specific runtime.
- `npm run s` binds to loopback by default. Set `HOST` and `PORT` only when the editor must listen elsewhere.

## Develop EdgePress

```sh
npm test
npm run build
npm run s
```

Package versions follow `YYYY.MM.N`. The CLI, editor, renderer, theme assets, and default theme are included in the npm package.
