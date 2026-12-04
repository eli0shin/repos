# Move focus through terminal labels, not Horde's CLI

Supersedes the focus paragraph of [ADR 0011](./0011-herdr-core-and-horde-only.md).

`horde do space.select` and the bare `horde` window raise reach only the Horde window on repos' own machine, so focus didn't work from a Horde window on another device, and repos depended on the `horde` CLI. Horde now acts on herdr-core terminal labels, and only a window whose shown tab holds the named terminal moves. Repos sets those labels through `hc` and calls nothing else:

- Opening a new space with focus adds `herdr.focus_from=$HC_TERMINAL_ID` to its shell's `hc run` labels.
- Showing an existing space sets `herdr.focus_from=$HC_TERMINAL_ID#<nonce>` on its first live terminal. The fresh nonce makes a repeated request a change.
- Closing the space repos runs in labels its own terminal `herdr.close_to=<terminal>`, the first live terminal of the main worktree's space, opened first if needed, in the same `terminal.label` call that takes off its space labels. The window showing that tab goes there when the space closes.

The window raise is gone. A caller in no terminal this machine's layout shows has no window to move, so a focused command opens or reuses the space and prints a status line. `--no-focus` sets no focus label.
