# Theme development

The package includes one theme, `default`. New page structure belongs in Markdown files and uses the built-in layout directives when a responsive composition is needed. Site-specific presentation belongs in an inheritable theme. Custom themes are project code and are not bundled as additional EdgePress defaults.

## Override design variables

```js
export default {
  site: { title: "Example", url: "https://example.com", language: "en" },
  theme: {
    name: "default",
    tokens: {
      "--ep-color-brand": "#744a28",
      "--ep-color-accent": "#bd7b3e",
      "--ep-content-width": "1200px",
      "--ep-prose-width": "740px"
    }
  }
};
```

Variables live in `themes/default/assets/tokens.css`. They cover brand, surface, text, borders, focus, typography, spacing, content widths, radius, shadows, and motion timing. Keep shared visual values in tokens or the child theme's stylesheets.

## Create a custom theme

```sh
edgepress theme create my-brand
```

The command creates `themes/my-brand/`, extending `default`. Override a layout or partial by adding a file at the same relative path. CSS files in the theme's `assets/` directory are collected and fingerprinted by the builder.

Set `theme.name` to `my-brand` in the site config. For a fully independent theme, create it with `--blank` and provide the layouts and assets it needs.

## Compose page layouts in Markdown

Write page and post content in Markdown. `hero`, `cards`, `steps`, `split`, and `callout` directives add a responsive wrapper while keeping the content inside ordinary Markdown. `hero` and `split` use a line containing only `---` to divide two columns. A directive may include an explicit anchor ID, for example `::: cards #services`.

```md
::: cards #services
## Choose a service

- [Read the guide](/guide/) — Follow the documented steps.
- [Open the archive](/archive/) — Browse related articles.
:::
```

Themes control the presentation of these stable wrappers through CSS. Ordinary page composition does not need a `.blocks.json` sidecar. The sidecar renderer remains available for existing projects and specialized imports.

## Template syntax and hooks

The renderer supports escaped values (`{{page.title}}`), explicit raw HTML (`{{{page.html}}}`), partials (`{{> header}}`), slots (`{{slot:afterPost}}`), conditions, and array loops. Only trusted theme code should use raw HTML.

`theme.hooks.js` may export `provideSlots(context)`, `transformHtml(html, context)`, `beforeBuild(context)`, `afterBuild(context)`, `helpers`, and `highlight(code, language, context)`. Hooks run as trusted theme code during static generation. `highlight` must be synchronous and should return escaped, span-based markup; EdgePress does not ship a large parser or add an animation runtime for code highlighting. The `context` includes the site configuration and current page where applicable.

Helpers are functions keyed by a simple name. A helper receives its resolved arguments followed by `{ context, escapeHtml }`:

```js
export default {
  helpers: {
    shortDate(value, { context }) {
      return new Intl.DateTimeFormat(context.site.language).format(new Date(value));
    }
  }
};
```

Call a helper with `{{helper:shortDate page.date}}`; its result is HTML-escaped. Use `{{{helper:name ...}}}` only when a trusted helper deliberately returns markup. Helper arguments can be context paths, numbers, booleans, null, or quoted strings. Helpers must be synchronous.

Theme templates receive the same primary build context used by the default theme: `site`, `page`, `posts`, `recentPosts`, and page-specific navigation, metadata, and rendered content. The default theme layouts are the working reference for fields available to each page kind. Values in `{{...}}` are escaped; raw template expressions are reserved for renderer output or trusted theme helpers.

## Permalinks

Choose site-wide post and page path patterns in `site.config.js`:

```js
export default {
  permalinks: {
    post: "/:year/:month/:day/:title/",
    page: "/:lang/:title/"
  }
};
```

Supported tokens are `:year`, `:month`, `:i_month`, `:day`, `:i_day`, `:hour`, `:minute`, `:second`, `:timestamp`, `:title`, `:post_title`, `:name`, `:slug`, `:id`, `:category`, `:hash`, and `:lang`. `:title` is the Markdown file path relative to the post or page content directory, without `.md`; `:name` is its final filename segment; `:post_title` is the frontmatter title converted to a URL segment. `:hash` is the first 12 lowercase hexadecimal characters of SHA-1 over the relative file path followed by the exact frontmatter date string. Numeric month and day tokens remove leading zeroes; `:timestamp` uses an explicit date timezone or UTC when none is present. A scalar string or number in frontmatter can also be addressed by its field name, for example `:series`; `permalink_defaults` supplies fallback values for missing fields. Category arrays become nested path segments. Frontmatter `url` or `permalink` wins over the pattern. If a pattern is not configured, posts use `/posts/<filename>/` and pages use `/pages/<filename>/`. Unsafe paths and unknown tokens fail the build.

## Markdown syntax highlighting

Fenced blocks use the trusted theme's `highlight` hook when configured. The hook receives source text, the fence language, and `{site, page, file}` context. It must be synchronous. Without a hook, EdgePress HTML-escapes code and keeps the language class, so a theme stylesheet or site module can provide a lightweight presentation without a highlighter dependency.

## Theme and site extensions

The default theme is the only bundled theme. `edgepress theme create <name>` creates a child theme; `edgepress theme create <name> --blank` creates an independent theme scaffold. Existing extension renderers can declare local CSS/JavaScript assets; the builder fingerprints them and emits them only on pages that use the renderer. Do not return inline SVG from a renderer; prefer CSS, text, and the bundled Tabler font, and use content images only when they explain the material.

Theme hooks may render additional Tabler font glyphs. Declare the required names once in `theme.icons`, for example `icons: ["code", "book", "link"]`; the builder validates the names and emits only the matching font subset and CSS rules. A theme can render the glyph as a decorative `<span class="ti ti-code" data-ep-icon="code" aria-hidden="true"></span>` without adding SVG markup or loading a full icon package at runtime.

Locale strings for the built-in plugins are maintained as separate files in `src/plugins/locales/`. New pages use their BCP 47 `lang` and the matching editor language pack; plugin message fallback uses the most specific supported language family before English. For site-specific navigation and translated page content, keep the language routes and translation keys in content frontmatter and site layout settings.

These customization points cover theme layout, templates, variables, helpers, highlighting, language content, permalinks, and trusted plugins. They are source-level extension points: they are not a sandbox for untrusted third-party code.
