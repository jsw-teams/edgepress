# EdgePress command line

Run commands from the site project root. EdgePress reads `site.config.js` there.

| Command | Action |
|---|---|
| `edgepress init [title]` | Create a Markdown-first project scaffold. |
| `edgepress new post <title>` | Create an article under `content/posts/`. |
| `edgepress new page <title>` | Create a page under `content/pages/`. |
| `edgepress list` | List project pages and articles. |
| `edgepress generate` or `edgepress build` | Write the static site. `--force` disables incremental reuse. |
| `edgepress server` or `edgepress s` | Start the local preview server. The site opens at `/`; the editor is only served from `/__edgepress/edit`. |
| `edgepress serve` | Serve the existing static `dist/` output. |
| `edgepress dev` | Build and serve static `dist/` output. |
| `edgepress clean` | Remove generated `dist/` and `.edgepress/` data. |
| `edgepress deploy` or `edgepress d` | Run only the explicit `deploy.command` configured by the site. |
| `edgepress theme list` | List site-installed custom themes. |
| `edgepress theme create <name> [--blank]` | Scaffold an extending or standalone theme. |
| `edgepress extension create <name>` | Create trusted custom element module code. |
| `edgepress agent capabilities` | Print machine-readable editing capabilities. |
| `edgepress agent context --file <path>` | Read a document and its current revision. |
| `edgepress agent apply --input <file> --mode <mode>` | Validate, preview, or commit structured editing operations. |
| `edgepress doctor`, `edgepress bench`, `edgepress version` | Inspect the project, measure local builds, or print versions. |

Use `edgepress <command> --help` for a concise command usage. Commands follow
the familiar static-generator workflow of creating content, generating files,
serving the result, cleaning output, and running a configured deployment. The
aliases make common operations short, while deployment remains explicit and
site-specific.

`edgepress server` and `edgepress s` bind to loopback and show the generated
site preview by default. Enter `/__edgepress/edit` to open the editor; append
`?file=pages%2Fabout.md` to open a specific Markdown page. The Markdown and
document-canvas views occupy the same full-size workspace.

`edgepress serve` and `edgepress dev` serve generated static files without the
editor APIs. Use these commands to inspect the deployable `dist/` output.

For design customization, see [theme development](THEME_DEV.md). For structured
agent editing, see [Agent editing](AGENT_API.md).
