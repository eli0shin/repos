# Keep the frontend setting in herdr-frontend's config directory

Superseded by [ADR 0011](./0011-herdr-core-and-horde-only.md): Horde over herdr-core is the only Workspace Manager.

Superseded in part by [ADR 0010](./0010-frontend-setting-in-horde-config.md): herdr-frontend is now Horde, so the setting is `horde/frontend`, in Horde's config directory, and repos runs `horde`.

The frontend setting from [ADR 0007](./0007-herdr-app-frontend-setting.md) moves from `herdr/frontend` to `herdr-frontend/frontend` in `${XDG_CONFIG_HOME:-$HOME/.config}`, with an empty `XDG_CONFIG_HOME` still counted as unset. Its contents rule is unchanged: `herdr-frontend` selects herdr-frontend, and anything else, or a missing or unreadable file, selects `herdr-app`. Repos still reads it every time it runs the app.

`~/.config/herdr/` belongs to the herdr TUI, not to herdr-frontend, and Eli's dotfiles ignore it, so the setting never reached his other computers. herdr-frontend's own config directory is tracked in his dotfiles, and every Herdr tool reads the setting from there. Repos does not read the old path: one location means no tool can disagree about which app is selected.
