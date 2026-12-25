# Build and publish

EdgePress has one deployment instruction: build the static site, then publish `dist/` with the static host you already use.

```sh
edgepress g
```

The command reads the site files and writes complete HTML, CSS, JavaScript, feeds, and indexes to `dist/`. The default output can be changed with `build.outputDir` in `site.config.js`.

For an automated build, use `edgepress g` as the build command and `dist` as the output directory. The static host handles its own publication settings, while EdgePress produces the same portable files for each host.

Set `site.url` to the public HTTP or HTTPS origin. EdgePress uses it for canonical URLs and absolute feed links. Keep secrets out of site files and generated output.

Before publishing, check the generated routes, metadata, language links, mobile layout, and any site-owned interactive components.

## Railway Websites (static edge hosting)

Create a Website service, connect the repository, set the service root to the individual site directory, and select **Static site**. Set the build command to `npm run build:railway` (or `edgepress g && edgepress verify railway` when EdgePress is installed). Set Output directory to the site's configured `build.outputDir` (default `dist`) and Fallback file to `none` for multi-page sites. Do not configure a Start Command, SPA fallback, or HTTP server.

`edgepress verify railway [output-directory]` checks the generated homepage and custom 404, walks the actual release files, and fails before upload if a file exceeds 25 MiB or the release exceeds 1 GiB. It does not contact Railway or claim that a release is active.

Railway reads `_headers` and `_redirects` from the output directory, which can be provided in the configured static directory. It also reads the site's root `vercel.json`; use portable named segments and trailing wildcards, not embedded path regexes, for rules intended to work on both platforms. Railway limits compiled routing rules to 2,048 (256 KiB JSON). Verify release activation and public routes in the Railway dashboard after publishing; an edge-level Not Found page is different from the generated custom 404.

Reference: https://docs.railway.com/websites
