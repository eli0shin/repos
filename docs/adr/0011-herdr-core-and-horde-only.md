# Manage spaces through herdr-core, and focus them through Horde

Superseded in part by [ADR 0012](./0012-focus-through-terminal-labels.md): repos moves focus through terminal labels and no longer calls Horde's CLI.

Supersedes [ADR 0001](./0001-configurable-workspace-manager.md) through [ADR 0010](./0010-frontend-setting-in-horde-config.md), except that the `--tmux`, `--no-tmux`, and `--no-focus` flags keep their names as [ADR 0003](./0003-remove-tmux.md) decided.

Eli runs herdr-core (`hc`) with Horde as the only window. Repos drops every other Workspace Manager: legacy Herdr (its CLI, server, `HERDR_ENV`, and Managed Workspaces through `herdr workspace/pane/agent`), any remaining tmux handling, and the Herdr app with its `horde/frontend` selection file. With a single provider, the `workspaceManager` setting is retired and ignored, so existing configs still load.

Horde keeps spaces, tabs, and splits in herdr-core's `herdr-app` document (the name is historical) and mirrors it live. Repos reads and edits that document through its own small `hc connect` client, plain JSON-RPC with one request per line, so spaces open, rename, and close with no window open:

- Writes are compare-and-set at the version read and retried on `conflict`. Edits change the raw JSON in place, so fields repos doesn't know survive. Repos never writes in reaction to a read.
- Opening a space starts this machine's login shell with `hc run --bg --keep --no-parent`, labeled `herdr.space`, `herdr.tab`, and `herdr.seen=0`, and only then places the returned address into the document. A window that adopted the terminal first keeps its placement.
- Closing a space kills its terminals first and then removes it, because a live terminal labeled with the space would be adopted back. When repos runs in that space, its own terminal loses its space labels instead, the space is removed, and the terminal is killed last.
- Inside the Workspace Manager means `HC_TERMINAL_ID` is set and this machine's layout shows that terminal.

Which space is showing lives only in the window, so showing a space is the one call left on Horde's CLI (`horde do space.select`). Horde not running is a status line, not an error exit; the space exists either way. A space repos just wrote may not be known to Horde yet, so an unknown-space reply is retried briefly.
