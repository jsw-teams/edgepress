# EdgePress Editor

Start the editor from a site project with `edgepress s`. It binds to loopback, prepares the local preview, and serves the editor at `http://127.0.0.1:8788` by default. Set `PORT` to use another port. The editor is local tooling; its UI and editing scripts are not included in production output.

## Document editing

The default view is a document surface. Markdown headings, paragraphs, lists, quotes, code blocks, and imported Notion blocks appear in reading order and can be edited in place. The title writes back to Markdown frontmatter. Text input remains in the block while editing so the caret is not reset after each keystroke.

Use the plus buttons or `/` to insert supported Markdown blocks. The block picker can add headings, paragraphs, lists, quotes, code, to-do items, callouts, dividers, Notion blocks, and visual elements. Drag a block to reorder it. The block controls provide duplicate, delete, and contextual property editing where those operations apply. The editor keeps undo and redo history and saves Markdown to its source file.

Choose **Markdown** to edit the source document directly. Return to **Write** to see the same content as editable blocks. Use **Preview** to open the generated page at its real route. Preview changes are built into `.edgepress/editor-preview/`; the normal static build writes to `dist/` and excludes editor selection metadata.

## Pages and project controls

The left project panel switches between pages, the element tree, assets, and reusable components. Resize it with the separator; the width is saved for the local editor origin. The top toolbar provides document selection, page/article creation, undo and redo, save state, save, preview, build, shared site layout, site settings, and searchable commands.

New pages and articles can start from Markdown typed into the creation form or from an imported `.md` file. Imported frontmatter is preserved. Missing title, language, date, and route values are filled from the form and project settings. The shared header and footer are edited from the project layout control and saved in `site.layout.json`.

Visual element layouts are stored in a sibling `*.blocks.json` file referenced by Markdown frontmatter. Select an element in the document or element tree to open its contextual properties. Element settings include layout, styles, states, data, interactions, and animation where supported. This inspector is an on-demand property workspace; it is not a separate default design canvas.

## Notion content

Import Notion API JSON or block-list responses from the document actions. The editor renders supported blocks in the document surface. Select a block to edit its content, reorder, duplicate, or delete it where the local block data supports the operation. Rich-text annotations and links have direct controls; the JSON inspector is available for object fields without a dedicated control and to preserve imported fields during export.

Notion API writeability and local editing are separate capabilities. The editor can change local imported block data even where the Notion API does not expose a write endpoint. See [Notion import and block editing](NOTION.md) for supported object coverage and conversion limits.

## Keyboard commands

- `Ctrl/Cmd+S`: save the current document.
- `Ctrl/Cmd+Z`: undo; `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y`: redo.
- `Ctrl/Cmd+K`: open searchable commands.
- `Ctrl/Cmd+D`: duplicate the selected Markdown block or visual element.
- `Alt+Up` / `Alt+Down`: move the selected element.
- `Delete` / `Backspace`: remove the selected element.
- `/` in the document: open the block picker.

Text inputs retain their native selection, editing, and undo shortcuts. These controls only affect the local project and editor preview until saved; they do not alter a deployed site.
