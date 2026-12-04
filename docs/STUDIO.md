# EdgePress Studio

Run `edgepress s` from a site project. Studio binds to loopback, builds `dist/` and an isolated editor preview, then serves the editor at `http://127.0.0.1:8788` by default. Set `PORT` to choose another local port. Its canvas keeps the selected document's real URL path so trusted site modules and client-side routing run on the correct page.

The toolbar switches documents, adds pages or articles, saves, builds, changes the preview viewport, and opens the searchable command menu. The site layout control edits the shared brand label, localized header navigation, footer text, and footer links. These values are stored in `site.layout.json`; saving rebuilds the static output and local preview. Existing trusted footer HTML is converted to visible text and links the first time the layout is saved. New content can start from a blank document, Markdown typed in Studio, or an imported `.md` file. Imported frontmatter is preserved, and a missing title, language, date, or route is filled from the creation form and site settings. Studio writes the new Markdown source before building and opening its real preview route. The left panel switches between pages, element layers, assets, and reusable components. Drag the vertical separator beside it to resize the panel; focus the separator and use the arrow keys for fine adjustments, Shift+Arrow for larger steps, and Home or End to reach the width limits. The width is saved per Studio origin. The separator hides when the narrow-window overlay panels are active. Markdown headings, paragraphs, lists, tables, quotes, and code blocks appear as selectable layer rows. Double-click a paragraph or heading to edit it in place; common inline emphasis, links, and images remain Markdown. Enter splits a paragraph, Shift+Enter inserts a hard break, and Escape cancels the current edit. Other Markdown blocks keep a source field in the inspector. Select a rendered block on the canvas or in the layer list to duplicate it or delete it. Visual elements show type-specific properties. The homepage is selected first when a site marks one with `homepage: true`.

Studio also imports Notion API JSON and block-list responses. Imported Notion blocks appear in the same layer list and canvas; select a block to edit its fields, reorder or nest it, duplicate it, or delete it. Text runs have direct controls for content, annotations, colors, and links. The lossless JSON inspector remains available for mentions, object metadata, and fields without a dedicated control.

Interaction and animation tasks have separate tabs. Motion starts with three animated examples and a small set of direct controls. Click an example to apply it, preview the result, and open the advanced timeline only when custom tracks or keyframes are needed. The advanced workspace supports easing, conflict policy, labels, and nested timelines, then seeks or plays the actual preview runtime.

Studio saves Markdown to its original file. Visual element data is written to a sibling `*.blocks.json` sidecar and referenced from Markdown frontmatter. Markdown content stays Markdown; the layer rows are derived from that source and do not create a duplicate content file. Preview changes are built into `.edgepress/editor-preview/`; unsaved drafts do not change source content. The normal build writes to `dist/` without editor selection metadata.

Keyboard commands:

- `Ctrl/Cmd+S`: save the current document.
- `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, or `Ctrl/Cmd+Y`: undo and redo.
- `Ctrl/Cmd+K`: open commands.
- `Ctrl/Cmd+D`: duplicate the selected Markdown block or visual element.
- `Alt+Up` / `Alt+Down`: move the selected element.
- `Delete` / `Backspace`: remove the selected element.

Text inputs keep their native undo and editing shortcuts. The visual canvas supports selection, direct Markdown editing, drag positioning, and resizing in the local preview. Selected layer rows also expose duplicate and delete controls. Markdown edits enter Studio's undo history and update only the local draft until saved. These guides are editor-only and are not written to production HTML.
