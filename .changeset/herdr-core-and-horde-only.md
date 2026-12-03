---
'repos': major
---

Horde over herdr-core is now the only Workspace Manager. Legacy Herdr, the Herdr app, and the `horde/frontend` selection file are no longer supported, and the `workspaceManager` setting is ignored. Repos opens, renames, and closes spaces in herdr-core's layout document through `hc`, so they work with Horde closed, and only showing a space goes through `horde`; when Horde isn't running, repos prints a status line instead of failing.
