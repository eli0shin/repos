# Never fall back to Herdr

Superseded by [ADR 0011](./0011-herdr-core-and-horde-only.md): Horde over herdr-core is the only Workspace Manager.

Supersedes the default in [ADR 0003](./0003-remove-tmux.md) and the last step of the precedence in [ADR 0004](./0004-herdr-app-before-herdr.md). The precedence is now a Herdr app terminal, then `HERDR_ENV=1`, then `workspaceManager`, then the Herdr app. Herdr is used only inside one of its panes or when `workspaceManager` is `"herdr"`.

Herdr as the fallback started a hidden Herdr server whenever repos ran outside a reachable Herdr app window. The server inherited the caller's whole environment, restored old agent sessions, and those sessions carried an orchestrator's `PI_ORCHESTRATION_SESSION_ID` and acted as that orchestrator for 36 hours. Repos now never starts a Herdr server implicitly. With no provider configured and no Herdr app window open, opening a workspace fails with a clear error instead.

Only the configured Herdr provider, run outside a Herdr pane, starts the server, and it removes every `PI_`/`OPENCODE_` orchestration variable, such as `PI_ORCHESTRATION_SESSION_ID` and `PI_LAUNCH_ORCHESTRATION_SESSION_ID`, from the server's environment. Inside a pane the server already runs; if it does not, `HERDR_ENV` is stale and repos fails rather than start one.
