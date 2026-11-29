# EdgePress Studio

Run `npm run s` (or `edgepress s`) from a site project. Studio binds to loopback, builds `dist/` and an isolated editor preview, then serves the editor at `http://127.0.0.1:8788` by default. Set `PORT` to choose another local port.

The toolbar switches documents, adds pages, saves, builds, changes the preview viewport, and opens the searchable command menu. The left panel switches between pages, element layers, assets, and reusable components. Selecting a visual element opens properties that match its type. Interaction and animation tasks have separate tabs; the animation timeline opens only when needed. In the animation task, authors can edit tracks, keyframes, easing, conflict policy, labels, and nested timelines, then seek or play the actual preview runtime.

Studio saves Markdown to its original file. Visual element data is written to a sibling `*.blocks.json` sidecar and referenced from Markdown frontmatter. Preview changes are built into `.edgepress/editor-preview/`; unsaved drafts do not change source content. The normal build writes to `dist/`.

Keyboard commands:

- `Ctrl/Cmd+S`: save the current document.
- `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, or `Ctrl/Cmd+Y`: undo and redo.
- `Ctrl/Cmd+K`: open commands.
- `Ctrl/Cmd+D`: duplicate the selected element.
- `Alt+Up` / `Alt+Down`: move the selected element.
- `Delete` / `Backspace`: remove the selected element.

Text inputs keep their native undo and editing shortcuts. The visual canvas supports selection, double-click text editing, drag positioning, and resizing in the local preview. These guides are editor-only and are not written to production HTML.
