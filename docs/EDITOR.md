# EdgePress Editor

Start the local preview server with `edgepress server` or `edgepress s`. It binds to loopback and opens the generated site at `http://127.0.0.1:8788/`. Enter `/__edgepress/edit` to load the editor; append `?file=pages%2Fabout.md` to open a specific page. Set `PORT` to use another port. The editor is local tooling and is not included in production output.

## Document editing

The document canvas edits page content in reading order. Headings, paragraphs, lists, quotes, code blocks, tables, images, imported Notion blocks, and visual elements use their content-specific presentation and editing behavior. Text is edited in place; selecting a passage opens formatting controls for bold, italic, strikethrough, inline code, and links. The Markdown view uses the same full-size canvas as the document view and shows the complete source with a line-number rail. Both views edit the same Markdown-backed document.

Use the plus controls or `/` to insert blocks. Drag the adjacent grip or use the block action menu to reorder. Each visual element, including nested children, has its own row and actions. The same menu supports opening the block's contextual properties, duplication, and deletion; Delete also removes a focused block when the caret is not inside text.

Images and video or audio blocks appear as media previews in the same document flow. Their source, image alternative text, captions, and media accessible names can be changed beside the preview; **Replace** opens the project asset picker or upload flow. Markdown images remain ordinary `![alt](url)` source when changed on the canvas. Empty Notion media blocks show a clear source prompt rather than a broken-image glyph.

Choose **Markdown** to edit the entire source document in the full canvas workspace. Return to **Canvas** to edit semantic blocks in place. **Preview** shows the generated page at its real route. Unsaved edits are built into `.edgepress/editor-preview/`; the normal static build writes to `dist/` and excludes editor-only metadata.

## Pages and project controls

The left project panel switches between pages and assets. Resize it with the separator; the width is saved for the local editor origin. The top toolbar keeps the page picker, save state, Save, and Preview. Page creation remains available in the pages panel. The editor does not show a build action, element tree, or selected-element inspector.

New pages start as blank pages and can be edited on the Canvas or Markdown view. Imported frontmatter is preserved. Site layout remains in `site.layout.json`.

Visual element layouts remain stored in a sibling `*.blocks.json` file referenced by Markdown frontmatter. The document canvas exposes supported content editing inline. Imported Notion data with no dedicated editor control remains intact and can be inspected in the block's collapsed original-data section.

Generated home and archive pages are included in the page list even before a Markdown source exists. Opening them shows a virtual document; Save creates the corresponding source file. The archive page retains its generated post list while allowing its title and introductory Markdown to be edited.

Code content is edited in a visible high-contrast code surface. The language control detects common languages, presents the language-specific label and Tabler icon, and provides a searchable picker for the full Notion code-language list. The picker supports keyboard navigation and Escape.

## Notion content

Import Notion API JSON or block-list responses from the document actions. Supported content is rendered in the document flow. Text and table content is edited in place; media keeps its preview and available controls beside it. Every imported block retains its original response payload in a collapsed details view, including response-only types and fields without dedicated controls. Reorder, duplicate, and delete remain block-level actions.

Notion API writeability and local editing are separate capabilities. The editor can change local imported block data even where the Notion API does not expose a write endpoint. See [Notion import and block editing](NOTION.md) for supported object coverage and conversion limits.

## Keyboard commands

- `Ctrl/Cmd+S`: save the current document.
- `Ctrl/Cmd+Z`: undo; `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y`: redo.
- `Ctrl/Cmd+K`: open searchable commands.
- `Ctrl/Cmd+D`: duplicate the selected Markdown block or visual element.
- `Alt+Up` / `Alt+Down`: move the selected element.
- `Delete`: remove the selected block when focus is outside text editing.
- `/` in the document: open the block picker.

Text inputs retain their native selection, editing, and undo shortcuts. These controls only affect the local project and editor preview until saved; they do not alter a deployed site.
