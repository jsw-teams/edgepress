# Build and publish

EdgePress has one deployment instruction: build the static site, then publish `dist/` with the static host you already use.

```sh
edgepress g
```

The command reads the site files and writes complete HTML, CSS, JavaScript, feeds, and indexes to `dist/`. The default output can be changed with `build.outputDir` in `site.config.js`.

For an automated build, use `edgepress g` as the build command and `dist` as the output directory. If another process builds the site, run the same command there and publish the generated directory. EdgePress does not need a provider adapter, a server runtime, or a deployment token.

Set `site.url` to the public HTTP or HTTPS origin. EdgePress uses it for canonical URLs and absolute feed links. Keep secrets out of site files and generated output.

Before publishing, check the generated routes, metadata, language links, mobile layout, and any site-owned interactive components.
