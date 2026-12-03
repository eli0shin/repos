# Follow herdr-frontend's rename to Horde

Superseded by [ADR 0011](./0011-herdr-core-and-horde-only.md): Horde over herdr-core is the only Workspace Manager.

herdr-frontend is now Horde. Its command is `horde`, with `herdr-frontend` kept as a link to the same binary, and its config directory is `${XDG_CONFIG_HOME:-$HOME/.config}/horde`. The frontend setting from [ADR 0009](./0009-frontend-setting-in-herdr-frontend-config.md) moves with it to `horde/frontend`, with an empty `XDG_CONFIG_HOME` still counted as unset.

The file's contents don't change: `herdr-frontend` still selects Horde, because that word is the contract every Herdr tool reads, and anything else, or a missing or unreadable file, selects `herdr-app`. When the setting selects Horde, repos runs `horde`, the app's own command; `herdr-frontend` is only a link kept for older callers.

Repos does not read `herdr-frontend/frontend`, for the same reason as ADR 0009: one location means no tool can disagree about which app is selected. Eli's dotfiles move the tracked file to `horde/frontend` in the same change, and `horde migrate` moves an untracked config directory.
