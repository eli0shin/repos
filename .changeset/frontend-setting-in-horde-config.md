---
'repos': minor
---

herdr-frontend is now Horde. The Herdr app provider reads the frontend setting from `${XDG_CONFIG_HOME:-~/.config}/horde/frontend` instead of `herdr-frontend/frontend`, and runs `horde` when the setting says `herdr-frontend`. The old path is no longer read, so move the file (or run `horde migrate`) to keep driving Horde.
