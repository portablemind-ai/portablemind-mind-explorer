> **Public source mirror** — Canonical repository: https://gitlab.com/model-api/portablemind-mind-explorer

# Mind Explorer

An interactive knowledge graph of a PortableMind workspace's memory, packaged as a **PortableMind app
(Manifest 1.2 / MCP Apps)**.

Mind Explorer draws memories (decisions, facts, preferences, learnings, context) as a graph or as cards. It shows
counts by type, top tags, Minds, the most important and newest memories, and the links between them. From the card
you can search and filter, open a memory's detail, pin it (raise its importance), archive it, or save a new one
with **+ Remember**.

The same card works in two places:

- **Inside PortableMind**: at `/app/v/mind_explorer/card`, and from the app switcher and the jump bar.
- **In an MCP client** such as Claude Desktop, over the app's MCP connection
  (`https://<your-portablemind-host>/api/v1/mcp/apps/mind_explorer`).

## Install

1. Download [`manifest.json`](manifest.json). It is the built, installable manifest.
2. In PortableMind, open **Administration → Apps**, choose to install an app, and upload or paste `manifest.json`.
3. Review the requested grants and confirm.

You can also install it through the API: `POST /api/v1/apps/install` with `{ "manifest": ..., "dry_run": true }`
returns a review and a `grant_digest`. Send the same manifest again with `"confirm_grants": "<grant_digest>"` to
install it.

## Tools

| Tool | Read only | Visibility | Requires | Draws |
|---|---|---|---|---|
| `mind_explorer_overview` (nav command `mind_explorer.open`) | yes | model, app | view LlmMemories | card |
| `mind_explorer_search` (query, memory_type, tag, min_importance, mind_id, limit) | yes | model, app | view LlmMemories | card |
| `mind_explorer_detail` (id) | yes | model, app | view LlmMemories | card |
| `mind_explorer_boost` (id, importance, tags, content) | no | app | update LlmMemories | — |
| `mind_explorer_remember` (title, content, memory_type, importance, tags, mind_id) | no | app | create LlmMemories | — |
| `mind_explorer_archive` (id) | no | app | update LlmMemories | — |

The tools use only the app sandbox's generic record API (`listRecords`, `getRecord`, `createRecord`,
`updateRecord`) on `LlmMemory`, `LlmMemoryReln`, `LlmMemoryType`, `LlmMemoryRelnType` and `LlmMind`. They make no
network calls. The card is a single self-contained HTML document.

Write tools return `{ ok: false, error }` for a refusal instead of throwing. This lets the card tell the person
why an action was refused.

## Notes and limits

- **Access follows the caller.** Tools run as the person using them. Every tool, the command and the nav entries
  require `view LlmMemories`, so people without memory access see no app and no tools rather than a broken call.
- **Editing is per memory.** Pin and Archive work only on memories the caller may edit: their own, or those of an
  agent they administer. Workspace-level memories (no owning person or agent) are shown read-only, and the card
  points to the memory editor for them. Memories saved with **+ Remember** are currently workspace-level.
- **Counts are a sample.** Type counts and top tags cover the newest 400 memories. The header says so when that
  cap is reached.
- **Changing content makes a new version.** Changing a memory's content creates a new version with a new id.
  Importance and tag changes update the memory in place.
- **Confirmation inside PortableMind.** The write buttons ask the person to confirm first. Where the host refuses
  `ui/message`, the card offers a "Copy a prompt for Claude" box instead.
- The card uses buttons and Enter-key handlers rather than `<form>`, because views are framed with
  `sandbox="allow-scripts"`.

## Repository layout

| Path | What |
|---|---|
| `manifest.src.json` | The manifest source, with `{ "files": [...] }` placeholders for tool code and view HTML |
| `tools/_mx.js` | Shared helpers, included first in every tool's code |
| `tools/{overview,search,detail,boost,remember,archive}.js` | One file per tool |
| `views/explorer.html` | The card view |
| `build.mjs` | Inlines the files into `manifest.json` and prints sizes against the platform limits |
| `manifest.json` | The built, installable manifest |
| `test/validate.rb` | Validates the manifest against the PortableMind server's manifest checker |
| `test/mind_explorer_spec.rb` | End-to-end request spec: install, then call every tool over MCP and the in-app doors |
| `test/ui/` | Mock-host browser harness (light/dark themes, refusals, XSS probes) and screenshots |

## Build

Requires Node.js 18 or later.

```bash
node build.mjs     # writes manifest.json and prints each tool's and view's size
```

Edit the files in `tools/` and `views/` and `manifest.src.json`, then rebuild. Commit the rebuilt `manifest.json`
with your changes.

## Validate

**UI harness** (needs [Playwright](https://playwright.dev) with Chromium):

```bash
cp views/explorer.html test/ui/
node test/ui/run.cjs "$PWD/test/ui"   # set PLAYWRIGHT_PATH if playwright isn't resolvable from here
```

It loads the card in a mock host, exercises the main actions in light and dark themes, saves screenshots, and
reports page errors and any injected elements.

**Server-side checks** need a PortableMind server (`model_api`) checkout with a test database:

```bash
# Manifest validation
MIND_EXPLORER_MANIFEST=/path/to/manifest.json RAILS_ENV=test bundle exec rails runner /path/to/test/validate.rb

# End-to-end spec
cp /path/to/test/mind_explorer_spec.rb spec/mind_explorer/
MIND_EXPLORER_MANIFEST=/path/to/manifest.json RAILS_ENV=test bundle exec rspec spec/mind_explorer/
```

## License

[MIT](LICENSE)
