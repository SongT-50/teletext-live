# Teletext Page Author

This power helps you add a page to Teletext Live, a 40 x 24 character teletext board built from plain HTML, CSS and ES modules.

It works inside a clone of https://github.com/SongT-50/teletext-live. The MCP server it registers, `teletext-screen`, runs `tools/mcp/teletext-screen.mjs` of that clone with Node (no packages), so start Kiro in the clone's folder.

## What it covers

- The `add-teletext-page` skill: page JSON, source adapter contract, page numbers, index and kiosk list, validation commands.
- Four read-only MCP tools: `list_pages`, `render_page`, `validate_page`, `probe_api`.
- The repo's steering files (`product.md`, `structure.md`, `tech.md`) in this power's steering list.

## Where to start

Ask for a page from a public, keyless JSON API, for example "add a teletext page for <API URL>". The skill walks through it. Do not commit unless you say so.
