# EdgePress repository guide

- Preserve the Markdown-first content model and static output.
- The package ships one built-in theme: `themes/default`. Site-authored custom themes remain supported.
- Keep editor-only code out of generated production pages. Emit client runtimes only when the page uses them.
- Treat Markdown, block JSON, attributes, URLs, CSS values, and component references as untrusted input. Site modules in configuration are trusted author code.
- `edgepress s` serves the local Studio and live preview on loopback. Do not change it to listen publicly by default.
- Before a release, run the repository checks and `npm run build`, exercise the Studio through headless Playwright, and inspect the resulting static output.
- Release versions use `YYYY.MM.N`, where `N` increments for each update in that month.
- Work directly on `main` for the authorized release workflow; do not create a branch unless the user changes this instruction.
- Never include secrets, local credentials, build output, or temporary test fixtures in commits.
