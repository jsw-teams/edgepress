# Agent editing interface

EdgePress exposes project-scoped editing operations so an agent can complete the same content changes as a Studio user without generating a standalone HTML page. The interface edits Markdown and its structured sidecars, then uses the regular static builder and the same renderer and accessibility checks.

## CLI

Use the project CLI from the site root:

```sh
edgepress agent capabilities
edgepress agent context --file content/pages/about.md
edgepress agent apply --input .edgepress/operations.json --mode validate
edgepress agent apply --input .edgepress/operations.json --mode preview
edgepress agent apply --input .edgepress/operations.json --mode commit
```

Operations can also be provided as JSON on standard input. `context` returns a revision, selected document metadata, the Markdown source, element layout, Notion blocks, components, configured languages, and supported operation types. `capabilities` reports the current implementation rather than a future roadmap.

An apply request includes a document path, the revision returned by `context`, and an ordered operation list. The server validates paths, operation shapes, stable IDs, element limits, references, and content before a commit. A stale revision fails with the current revision so the agent must refresh context and reconcile edits instead of overwriting newer work. `validate` and `preview` never write source files; only `commit` writes Markdown or sidecars.

The Studio API binds to loopback and the CLI closes its temporary server after the operation. It is not an Internet-facing CMS API. A remote agent should invoke the CLI in the checked-out project or use a separately authorized development environment.

## Notion Agent API client

`createNotionAgentClient()` is a separate, explicit client for Notion's Agent and Session API endpoints. The caller must supply a bearer token and Notion API version. EdgePress does not select an agent, add a system prompt, discover credentials, poll indefinitely, or retry requests. Pass an abort signal when the caller needs cancellation.

This API client does not replace `edgepress agent apply`. The Notion API works with its remote agent/session resources; the EdgePress editing interface updates local Markdown and sidecars.

## Trusted project extensions

Agents may create site-authored JavaScript modules with:

```sh
edgepress extension create example
```

List the trusted module in `site.extensions`. A module registers a renderer and optional static bundles. Markdown and JSON content cannot execute JavaScript. Extension code is trusted project code and should be reviewed like any other build-time program. The static output never includes the Studio editor.
