# Reading and appearance controls

Canvas provides a keyboard-accessible appearance chooser on every standard page. Readers can choose System, Light, or Dark; System uses the operating system’s preference and updates when the system changes. Explicit preferences are saved on the current origin. No page-level CSS or JavaScript is required.

Enable the on-page table of contents once in `site.config.js`:

```js
components: { toc: { enabled: true } }
```

Posts with level-two or level-three headings get a contents list unless their Markdown front matter sets `toc: false`. Ordinary Markdown pages can opt in with `toc: true`; the list is built from their headings and works even without JavaScript. The labeled floating control stays in the viewport as the reader scrolls. The expandable list is independent of the article layout. With JavaScript, the current section is marked for both eyes and assistive technology.

Code blocks have an icon and language label. Copying changes the button’s icon and text and announces the result through a status region.

The headings keep the same anchor IDs you already use. Canvas requires no inline executable JavaScript for either feature. Built-in scripts are served from the same origin as fingerprinted static assets.

Design references: [Microsoft Learn’s in-article navigation](https://learn.microsoft.com/en-us/dotnet/core/tools/) and [the WAI radio-group pattern](https://www.w3.org/WAI/ARIA/apg/patterns/radio/).
