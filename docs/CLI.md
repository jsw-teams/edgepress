# EdgePress command line

Run commands from the site project root. EdgePress reads `site.config.js` there.

| Command | Action |
|---|---|
| `edgepress init [title]` | Create a Markdown-first project scaffold. |
| `edgepress new post <title>` | Create an article under `content/posts/`. |
| `edgepress new page <title>` | Create a page under `content/pages/`. |
| `edgepress list` | List project pages and articles. |
| `edgepress generate` or `edgepress build` | Write the static site. `--force` disables incremental reuse. |
| `edgepress server` or `edgepress s` | Build and serve the site locally at `/`. |
| `edgepress serve` | Serve the existing static `dist/` output. |
| `edgepress dev` | Build and serve static `dist/` output. |
| `edgepress clean` | Remove generated `dist/` and `.edgepress/` data. |
| `edgepress deploy` or `edgepress d` | Run only the explicit `deploy.command` configured by the site. |
| `edgepress theme list` | List site-installed custom themes. |
| `edgepress theme create <name> [--blank]` | Scaffold an extending or standalone theme. |
| `edgepress doctor`, `edgepress bench`, `edgepress version` | Inspect the project, measure local builds, or print versions. |

Use `edgepress <command> --help` for a concise command usage. Commands follow
the familiar static-generator workflow of creating content, generating files,
serving the result, cleaning output, and running a configured deployment. The
aliases make common operations short, while deployment remains explicit and
site-specific.

`edgepress server`, `edgepress s`, and `edgepress dev` build the site and serve
the generated static files on loopback. `edgepress serve` serves the existing
`dist/` output without rebuilding.

For design customization, see [theme development](THEME_DEV.md) and the
[Markdown elements reference](ELEMENTS.md).
