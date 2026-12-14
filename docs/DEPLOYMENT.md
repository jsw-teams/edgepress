# Build and deployment

`edgepress g` generates the static files in `build.outputDir`, which defaults to `dist/`. Configure the site's static host to run this command during its build and publish that directory.

The output contains rendered pages, fingerprinted theme assets, and configured feeds, search indexes, sitemap, and static error pages. It does not require a server-side database, framework runtime, or EdgePress deployment command.

Set `site.url` to the public HTTP or HTTPS origin in `site.config.js`. EdgePress uses it for canonical URLs and absolute feed links. Keep site-owned browser scripts under the configured static directory and register their public paths in the site settings; do not place secrets in static output.

## Example host settings

| Setting | Value |
| --- | --- |
| Build command | `edgepress g` |
| Output directory | `dist` |
| Install command | The project's package-manager install command |

Before publishing, review the generated routes, metadata, language links, theme on small screens, and any site-owned interactive components.
