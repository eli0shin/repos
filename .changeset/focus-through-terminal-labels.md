---
'repos': minor
---

Repos no longer calls the `horde` CLI. It moves focus with herdr-core terminal labels, which the Horde window showing your terminal acts on from any device: `herdr.focus_from` on a new or existing space, and `herdr.close_to` when `clean` or `cleanup` closes the space you are in. A focused command outside a shown terminal prints a status line instead of bringing a window forward. This needs a Horde release that reads these labels.
