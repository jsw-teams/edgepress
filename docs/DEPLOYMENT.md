# Build and deployment

`edgepress build` produces static files in the configured `build.outputDir`. Serve that directory from any static hosting provider. EdgePress does not install a server-side database or require provider-specific functions.

The builder copies configured static files and content assets, renders pages, creates the RSS feed and sitemap when a public site URL is configured, emits per-language search indexes, and writes content-hashed theme and runtime assets. A previous generated asset name is removed on the next build when the cache directory is preserved. Configure a CDN to give hashed assets a long immutable cache lifetime and HTML a short revalidation lifetime.

Set `site.url` to the site's public HTTP or HTTPS origin, such as `https://www.example.com`. If the value is absent or invalid, EdgePress omits generated canonical links and skips RSS and sitemap output because those formats require absolute public URLs. The default theme hides its RSS and sitemap links in that case. Relative page routes and the local search index remain available. An article may still provide its own valid absolute `canonical` frontmatter URL.

Interaction, animation, and consent JavaScript is written only when enabled or present. The Studio and preview bridge are never copied to production output. Keep site-owned modules and their origin allowlists in the site's repository; do not put secrets in client modules or static output.

Trusted site code belongs in the configured static directory. Register its public stylesheet and module URLs with `site.stylesheets` and `site.clientModules`; entries can include an explicit `routes` list so a business module is fetched only by the pages that use it. URLs must be same-origin root paths. Markdown and element data cannot register executable code.

Trusted site code belongs in the configured static directory. Register its public stylesheet and module URLs with `site.stylesheets` and `site.clientModules`; entries can include an explicit `routes` list so a business module is fetched only by the pages that use it. URLs must be same-origin root paths. Markdown and element data cannot register executable code.

For local visual editing, use `edgepress s`. For a static smoke preview, use `edgepress dev`. The latter builds the production output and serves `dist/`; it is not the visual editor.

## Run a site-configured deployment command

`edgepress d` (also `edgepress deploy`) runs only the command explicitly listed in the site's trusted `site.config.js`. Configure an executable and its arguments as an array:

```js
export default {
  // Other site settings...
  deploy: {
    command: ["node", "scripts/deploy.mjs"]
  }
};
```

The command runs from the site project directory. EdgePress passes its output through and returns its exit status; it does not build automatically, so include any build step in the configured command or script. The array is started without a shell; there is no built-in provider selection, default deploy command, credential lookup, or credential storage. If `deploy.command` is missing or invalid, `edgepress d` exits with an error. Keep provider authentication in the site's deployment script or its existing secure environment.

Before publishing, verify generated paths, URL routes, RSS items, language indexes, external asset policy, mobile layout, and the business-specific browser flows supplied by the site project.
