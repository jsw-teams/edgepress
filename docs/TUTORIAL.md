# Markdown-first tutorial

EdgePress builds a static site from Markdown, a small JavaScript configuration,
and a theme. Markdown remains the authoring source, with no runtime framework required.

## Create a page

```sh
edgepress init "A small site"
edgepress new page Home --slug index
```

Add frontmatter and Markdown to `content/pages/index.md`:

```markdown
---
title: Home
lang: en
url: /
homepage: true
---

# A clear introduction

Describe what the site offers, then use page elements where they help readers.
```

## Compose page sections

Use directives to arrange Markdown without embedding HTML or JavaScript:

```markdown
::: bento #projects cols=3 gap=lg surface=elevated
:::: card #field-notes variant=featured
@eyebrow
:badge[Open source]{tone=success}:

@body
### Field notes
Short context about this project.

@actions
:button[Read the notes](/notes/){variant=primary}:
::::
::: 
```

See [Markdown elements](ELEMENTS.md) for directives, inline elements, and safe
interactive mounts. Theme tokens, layouts, and registered block styles are
covered in [theme development](THEME_DEV.md).

## Preview and publish

```sh
npm run build
npm run dev
```

The build writes static HTML, styles, scripts, feeds, `sitemap.xml`, and
`llms.txt` to `dist/`. Deploy that directory to any static host.

