---
'repos': minor
---

Repos never falls back to legacy Herdr or starts its server implicitly. Without `HERDR_ENV=1` or `workspaceManager: "herdr"`, the Herdr app (or herdr-frontend) is the Workspace Manager, and opening a workspace fails with a clear error when its window is not open. The configured Herdr provider starts its server only outside a Herdr pane, without the caller's orchestration variables.
