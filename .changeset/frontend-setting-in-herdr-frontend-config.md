---
'repos': minor
---

The Herdr app provider reads the frontend setting from `${XDG_CONFIG_HOME:-~/.config}/herdr-frontend/frontend` instead of `herdr/frontend`. The old path is no longer read, so move the file to keep driving herdr-frontend.
