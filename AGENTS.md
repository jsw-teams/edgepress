# EdgePress source map

Edit source files only. `dist/`, `.edgepress/`, and `node_modules/` are generated or installed files.

## Find the right file

- Generator and CLI: `src/`
- Site identity and navigation: `site.config.js`; generated logo and favicon files live in `static/` and use `site.logo` / `site.faviconImage`.
- Default theme tokens and light/dark colors: `themes/canvas/theme.json` and `themes/canvas/assets/tokens.css`
- Shared layout and component CSS: `themes/canvas/assets/theme.css`
- Navigation and theme controls: `themes/canvas/assets/ui.js` and `interaction.css`
- Page templates: `themes/canvas/layouts/`
- Markdoc component schemas: `themes/canvas/theme.json`; custom templates: `themes/<name>/blocks/`
- Demo copy: `content/pages/` and `content/posts/`
- Author guides: `docs/`
- Visual hierarchy and density rules: `docs/DESIGN.md`
- UI implementation workflow: `.agents/skills/site-design/SKILL.md`

## Keep edits easy to follow

- Keep page copy in Markdown and site options in `site.config.js`.
- Use `theme.json` tokens for site colors and widths; use CSS for layout and behavior.
- Extend Canvas in `themes/<name>/` and override only the files that need to change.
- Keep the build platform-neutral: `edgepress g` writes `dist/`; the host publishes that directory.
- Do not edit generated output or add provider-specific deployment code to the generator.

## Build

From this directory, run `npm run build`. Use `npm test` when a task requests test verification or changes generator behavior.
