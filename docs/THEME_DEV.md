# Theme development

Themes own HTML structure and presentation. Markdown supplies content, semantic attributes and named regions. Theme files and theme plugins are trusted code executed during the static build.

## Create and inherit a theme

```sh
edgepress theme create field-notes
```

The scaffold extends `default`. Set its name in `site.config.js` and override only the files that should differ. Inheritance resolves a child theme's file first, then walks its `extends` chain for `layouts/`, `layouts/partials/`, `blocks/`, `assets/`, `locales/`, and `theme.hooks.js`. Assets are fingerprinted; child files with the same relative path replace the parent file.

```json
{
  "name": "field-notes",
  "extends": "default",
  "defaults": { "accent": "terracotta", "density": "open" },
  "tokens": { "--ep-color-brand": "#744a28" },
  "darkTokens": { "--ep-color-brand": "#e4b58d" }
}
```

Site values in `theme.config` override theme `defaults`; templates read them through `{{theme.accent}}`. Color tokens support system preference and a persistent page-level theme switch. Keep both light and dark foreground, surface, border and focus colors readable.

## Page layouts and partials

Frontmatter `layout: portfolio-home` selects `themes/<name>/layouts/portfolio-home.html`. The body remains Markdown. Top-level `@section hero` and `@section projects` markers split it into named HTML slots:

```md
---
title: Selected work
layout: portfolio-home
---
@section hero
## A clear introduction
One concise paragraph.

@section projects
::: project-grid from=data:projects
:::
```

The layout can place rendered regions using `{{{slot:hero}}}` and `{{{slot:projects}}}`. Templates support escaped values (`{{page.title}}`), explicit trusted raw values (`{{{page.html}}}`), partials (`{{> header}}`), conditions, loops, and helpers. Use raw output only for renderer-produced HTML or trusted theme/plugin output. A `.html` template in `blocks/<name>.html` registers a Markdown block with that name; a child theme can override the same filename.

```html
<article class="project-card">
  <header>{{#if icon}}<span class="ti ti-{{icon}}" aria-hidden="true"></span>{{/if}}
    <h2>{{title}}</h2>
  </header>
  <div class="project-card__body">{{{slot:body}}}</div>
  {{#if href}}<a href="{{href}}">{{label}}</a>{{/if}}
</article>
```

## Theme defaults, helpers and localization

`theme.json` supports `defaults`, `tokens`, `darkTokens`, and `markdownBlocks`. Values from the site config merge over theme defaults. Put locale strings in `locales/en.json`, `locales/zh-sg.json`, and similar BCP 47 filenames. Templates can use `{{helper:t "navigation.home"}}`; the helper resolves the current page language and escapes its result.

`theme.hooks.js` may export a default object with `helpers`, `provideSlots(context)`, `transformHtml(html, context)`, `beforeBuild(context)`, `afterBuild(context)`, and a synchronous `highlight(code, language, context)`. Theme `plugins/*.js` and `scripts/*.js` can also export `register(api, options)` and use the public site plugin API described in [PLUGINS.md](PLUGINS.md).

## Trust and accessibility

Templates, hooks, helpers, and plugin renderers are trusted build code. Markdown values passed through `{{...}}` are escaped. Use `{{{slot:name}}}` for already rendered Markdown only. Do not put executable scripts or raw structured HTML in content files. Give controls accessible names, preserve heading order, visible keyboard focus and adequate contrast, and test every custom layout through the static HTML accessibility gate.
