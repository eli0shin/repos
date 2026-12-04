# repos

## 4.1.0

### Minor Changes

- [#148](https://github.com/eli0shin/repos/pull/148) [`1bf3ca7`](https://github.com/eli0shin/repos/commit/1bf3ca7aa72bb747023b047672573e9193012f58) Thanks [@eli0shin](https://github.com/eli0shin)! - Repos no longer calls the `horde` CLI. It moves focus with herdr-core terminal labels, which the Horde window showing your terminal acts on from any device: `herdr.focus_from` on a new or existing space, and `herdr.close_to` when `clean` or `cleanup` closes the space you are in. A focused command outside a shown terminal prints a status line instead of bringing a window forward. This needs a Horde release that reads these labels.

## 4.0.0

### Major Changes

- [#145](https://github.com/eli0shin/repos/pull/145) [`c4f4c6a`](https://github.com/eli0shin/repos/commit/c4f4c6a47a21f9617c84150317167fd667245ce4) Thanks [@eli0shin](https://github.com/eli0shin)! - Horde over herdr-core is now the only Workspace Manager. Legacy Herdr, the Herdr app, and the `horde/frontend` selection file are no longer supported, and the `workspaceManager` setting is ignored. Repos opens, renames, and closes spaces in herdr-core's layout document through `hc`, so they work with Horde closed, and only showing a space goes through `horde`; when Horde isn't running, repos prints a status line instead of failing.

## 3.4.0

### Minor Changes

- [#142](https://github.com/eli0shin/repos/pull/142) [`710c2ff`](https://github.com/eli0shin/repos/commit/710c2ff661fb49434ba1a3ed1cb0b33e688bab10) Thanks [@eli0shin](https://github.com/eli0shin)! - herdr-frontend is now Horde. The Herdr app provider reads the frontend setting from `${XDG_CONFIG_HOME:-~/.config}/horde/frontend` instead of `herdr-frontend/frontend`, and runs `horde` when the setting says `herdr-frontend`. The old path is no longer read, so move the file (or run `horde migrate`) to keep driving Horde.

## 3.3.0

### Minor Changes

- [#140](https://github.com/eli0shin/repos/pull/140) [`15a409e`](https://github.com/eli0shin/repos/commit/15a409eb0a42dc85e1fc13bfb03a23a892d60de0) Thanks [@eli0shin](https://github.com/eli0shin)! - The Herdr app provider reads the frontend setting from `${XDG_CONFIG_HOME:-~/.config}/herdr-frontend/frontend` instead of `herdr/frontend`. The old path is no longer read, so move the file to keep driving herdr-frontend.

## 3.2.0

### Minor Changes

- [#138](https://github.com/eli0shin/repos/pull/138) [`5b108c9`](https://github.com/eli0shin/repos/commit/5b108c94515524b8151985c0fa397051e221fbed) Thanks [@eli0shin](https://github.com/eli0shin)! - Repos never falls back to legacy Herdr or starts its server implicitly. Without `HERDR_ENV=1` or `workspaceManager: "herdr"`, the Herdr app (or herdr-frontend) is the Workspace Manager, and opening a workspace fails with a clear error when its window is not open. The configured Herdr provider starts its server only outside a Herdr pane, without the caller's orchestration variables.

## 3.1.0

### Minor Changes

- [#136](https://github.com/eli0shin/repos/pull/136) [`c46635c`](https://github.com/eli0shin/repos/commit/c46635c8bd892d1c0ccc4fa7696ab40e5e5423dd) Thanks [@eli0shin](https://github.com/eli0shin)! - The Herdr app provider drives herdr-frontend when `${XDG_CONFIG_HOME:-~/.config}/herdr/frontend` holds `herdr-frontend`. Without that file, repos runs `herdr-app` as before.

## 3.0.4

### Patch Changes

- [#134](https://github.com/eli0shin/repos/pull/134) [`a857d01`](https://github.com/eli0shin/repos/commit/a857d019c8bd50688714244e3b8ae0e01813f4c7) Thanks [@eli0shin](https://github.com/eli0shin)! - `repos clean --index` moves focus to the main worktree only when it closes the Managed Workspace it runs in. Herdr app spaces opened by hand, which the app names after their checkout's folder, are reused instead of opening a duplicate `repo@main` space.

## 3.0.3

### Patch Changes

- [#132](https://github.com/eli0shin/repos/pull/132) [`ebee4e9`](https://github.com/eli0shin/repos/commit/ebee4e9afc086b2e37955cc7a6e640959ac099c1) Thanks [@eli0shin](https://github.com/eli0shin)! - Open Herdr app spaces with `--no-focus` through `space.new`'s `focus: false` (Herdr app 0.1.16), instead of starting their shell through herdr-core and waiting for the window to adopt it.

## 3.0.2

### Patch Changes

- [#130](https://github.com/eli0shin/repos/pull/130) [`772cb51`](https://github.com/eli0shin/repos/commit/772cb5193bddd974735f76afce45d5229a547fe2) Thanks [@eli0shin](https://github.com/eli0shin)! - Open Herdr app spaces with `--no-focus` without moving focus at all, instead of focusing the new space and then moving focus back. A focused command no longer selects a space it just opened, which `space.new` already shows.

## 3.0.1

### Patch Changes

- [#128](https://github.com/eli0shin/repos/pull/128) [`4946c3f`](https://github.com/eli0shin/repos/commit/4946c3fb0f86c50dcb0af1c99fd294126a7f199b) Thanks [@eli0shin](https://github.com/eli0shin)! - Select the Herdr app before Herdr, so Herdr app terminals that inherited `HERDR_ENV` from Herdr open Herdr app spaces instead of Herdr workspaces

## 3.0.0

### Major Changes

- [#125](https://github.com/eli0shin/repos/pull/125) [`e3c359c`](https://github.com/eli0shin/repos/commit/e3c359c98dc114c91064f09bd9da8420191e5dd2) Thanks [@eli0shin](https://github.com/eli0shin)! - Remove tmux support and make Herdr the default Workspace Manager. `workspaceManager: "tmux"` is no longer valid, and the `TMUX` environment no longer enables workspace management. The `--tmux`, `--no-tmux`, and `--no-focus` flags keep their names.

### Minor Changes

- [#124](https://github.com/eli0shin/repos/pull/124) [`55dbef9`](https://github.com/eli0shin/repos/commit/55dbef9ead38e76a19fa8e7b82bbd99ffc6c82ab) Thanks [@eli0shin](https://github.com/eli0shin)! - Add the Herdr app as a Workspace Manager: worktrees open as spaces in the open Herdr window, selected automatically inside its terminals or with `workspaceManager: "herdr-app"`.

## 2.4.1

### Patch Changes

- [#119](https://github.com/eli0shin/repos/pull/119) [`dfb125a`](https://github.com/eli0shin/repos/commit/dfb125afb5a04da22a7f0a3e33f600bb1b6745d0) Thanks [@eli0shin](https://github.com/eli0shin)! - Update the local default branch before rebasing features onto it: use upstream when behind or diverged, and keep local when ahead. Preserve local-head rebasing for non-default parents and protect dirty or busy default worktrees.

## 2.4.0

### Minor Changes

- [#117](https://github.com/eli0shin/repos/pull/117) [`4cdc3b9`](https://github.com/eli0shin/repos/commit/4cdc3b9fd93ecd657bb57ccc1801c94b08b5cd92) Thanks [@eli0shin](https://github.com/eli0shin)! - Update the remote default branch with `repos rebase` while preserving local commits and then rebase its Branch Stack descendants.

## 2.3.0

### Minor Changes

- [#115](https://github.com/eli0shin/repos/pull/115) [`40e24a5`](https://github.com/eli0shin/repos/commit/40e24a5f01b0aa8217f2ca8c67712589fe30621e) Thanks [@eli0shin](https://github.com/eli0shin)! - Allow `repos clean --force` to remove worktrees with uncommitted changes.

## 2.2.0

### Minor Changes

- [#113](https://github.com/eli0shin/repos/pull/113) [`1913a41`](https://github.com/eli0shin/repos/commit/1913a4154c079d1cb3f087ee91330ac4f979bf99) Thanks [@eli0shin](https://github.com/eli0shin)! - Add Herdr as a configurable Workspace Manager for all worktree workflows while retaining tmux as the default.

### Patch Changes

- [#113](https://github.com/eli0shin/repos/pull/113) [`1913a41`](https://github.com/eli0shin/repos/commit/1913a4154c079d1cb3f087ee91330ac4f979bf99) Thanks [@eli0shin](https://github.com/eli0shin)! - Move tmux lifecycle management behind the Workspace Manager seam without changing command behavior.

## 2.1.0

### Minor Changes

- [#108](https://github.com/eli0shin/repos/pull/108) [`7293b1b`](https://github.com/eli0shin/repos/commit/7293b1bda98ccb1b591f147eca3a16e80dde67be) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `--no-focus` to `repos work`, `repos stack`, and `repos clean` so automation can manage tmux sessions without attaching or switching clients.

## 2.0.1

### Patch Changes

- [#106](https://github.com/eli0shin/repos/pull/106) [`1a93b13`](https://github.com/eli0shin/repos/commit/1a93b1312b69ae07abb08de620bf3d81a17820bf) Thanks [@eli0shin](https://github.com/eli0shin)! - Consolidate branch stack bookkeeping behind a dedicated module without changing command behavior.

## 2.0.0

### Major Changes

- [#104](https://github.com/eli0shin/repos/pull/104) [`e63a66e`](https://github.com/eli0shin/repos/commit/e63a66e9043db208b3fd8ae71efbcc2e35aa17bb) Thanks [@eli0shin](https://github.com/eli0shin)! - Remove the `repos collapse` command and its ambiguous, potentially destructive stack behavior. After merging a parent branch, use `repos cleanup` to remove its worktree while preserving the child's fork point, then run `repos rebase` from the child to rebase it onto the default branch.

## 1.5.0

### Minor Changes

- [#102](https://github.com/eli0shin/repos/pull/102) [`df94d5c`](https://github.com/eli0shin/repos/commit/df94d5c9efa36381a5aa554aac296ddef682d5fa) Thanks [@eli0shin](https://github.com/eli0shin)! - Make `repos rebase` rebase branches onto their recorded parents and recursively rebase child branches. Add `--only` with conflict-safe continuation, and deprecate `repos restack` as an alias.

## 1.4.4

### Patch Changes

- [#99](https://github.com/eli0shin/repos/pull/99) [`507ba03`](https://github.com/eli0shin/repos/commit/507ba0376729cd297589921c176729f4a19ce101) Thanks [@eli0shin](https://github.com/eli0shin)! - Add semantic colors for worktree indexes, branch names, and pull request statuses in `repos list` output.

## 1.4.3

### Patch Changes

- [#97](https://github.com/eli0shin/repos/pull/97) [`714ca09`](https://github.com/eli0shin/repos/commit/714ca0900b8aaaff6af2b5bb51887bc29454f35b) Thanks [@eli0shin](https://github.com/eli0shin)! - Preserve vertical tree lines beside multiline pull request details in `repos list` output.

## 1.4.2

### Patch Changes

- [#95](https://github.com/eli0shin/repos/pull/95) [`3bab69e`](https://github.com/eli0shin/repos/commit/3bab69ea0727e926e8a3e50c4772db860488e2c6) Thanks [@eli0shin](https://github.com/eli0shin)! - Move worktree pull request details onto an indented second line in `repos list` output.

## 1.4.1

### Patch Changes

- [#93](https://github.com/eli0shin/repos/pull/93) [`b6de681`](https://github.com/eli0shin/repos/commit/b6de681ae30d7c1a27cbe2dd83593104efb3524e) Thanks [@eli0shin](https://github.com/eli0shin)! - Show PR links alongside PR status labels in `repos list` output.

## 1.4.0

### Minor Changes

- [#92](https://github.com/eli0shin/repos/pull/92) [`bf88990`](https://github.com/eli0shin/repos/commit/bf889902d4f236a34a92e5ae25d8aed411b3b603) Thanks [@eli0shin](https://github.com/eli0shin)! - Allow `repos clean` and `repos rebase` to select worktrees by `repos list` index.

- [#90](https://github.com/eli0shin/repos/pull/90) [`c4f0c27`](https://github.com/eli0shin/repos/commit/c4f0c273e8fcd76b91e2276aaa77478688bcb8ae) Thanks [@eli0shin](https://github.com/eli0shin)! - Show GitHub pull request status labels for worktrees in `repos list`.

## 1.3.0

### Minor Changes

- [#88](https://github.com/eli0shin/repos/pull/88) [`0b52aab`](https://github.com/eli0shin/repos/commit/0b52aab3cbf72176877fd5b7521b9f3324a3e89e) Thanks [@eli0shin](https://github.com/eli0shin)! - Auto-adopt untracked git repositories when running commands that require a tracked current repo.

## 1.2.6

### Patch Changes

- [#86](https://github.com/eli0shin/repos/pull/86) [`46a48d6`](https://github.com/eli0shin/repos/commit/46a48d6a86bf8da1e7b3651310ed7129a981e5cc) Thanks [@eli0shin](https://github.com/eli0shin)! - Fetch origin before creating new worktrees from the default branch.

## 1.2.5

### Patch Changes

- [#84](https://github.com/eli0shin/repos/pull/84) [`8f2346a`](https://github.com/eli0shin/repos/commit/8f2346a46f0dc745b963f5c13feff6f4691c2c73) Thanks [@eli0shin](https://github.com/eli0shin)! - Default tmux-enabled commands to use tmux when run inside an existing tmux
  session, with `--no-tmux` to opt out.

## 1.2.4

### Patch Changes

- [#82](https://github.com/eli0shin/repos/pull/82) [`0d04d3c`](https://github.com/eli0shin/repos/commit/0d04d3cfa5f741483c567a26603a0c0ce0077026) Thanks [@eli0shin](https://github.com/eli0shin)! - Add worktree indexes to scoped list output and allow `repos work` to resume worktrees by index.

## 1.2.3

### Patch Changes

- [`134b1bb`](https://github.com/eli0shin/repos/commit/134b1bb9d1b9de38645834a6da7bd01f8db53a25) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix `repos work -t` so an existing main worktree tmux session is not reused for a new sibling worktree.

## 1.2.2

### Patch Changes

- [#78](https://github.com/eli0shin/repos/pull/78) [`6c2575f`](https://github.com/eli0shin/repos/commit/6c2575f0dd40a63826c175609bdd22fa2c418f65) Thanks [@eli0shin](https://github.com/eli0shin)! - Identify the main worktree's tmux session by name (`repo@main` or bare `repo`) with a fallback to matching by working directory, so `clean -t` and `session` reuse an existing session instead of creating a duplicate.

- [#77](https://github.com/eli0shin/repos/pull/77) [`1625637`](https://github.com/eli0shin/repos/commit/1625637fe4554712c1f7615d61e5e85a3f57a68a) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix `repos clean` failing with "Directory not empty" when a worktree contains gitignored files (e.g., `node_modules`, build artifacts). `clean` now retries by removing the leftover directory only after `git worktree remove`'s safety checks pass — so locked worktrees and in-progress rebases still block removal. `cleanup` and `remove` use `--force` because they've already established the worktree is disposable.

## 1.2.1

### Patch Changes

- [#75](https://github.com/eli0shin/repos/pull/75) [`1188f22`](https://github.com/eli0shin/repos/commit/1188f22281ba5edd4466f717f073dc21bacc8387) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix `clean -t` and `cleanup -t` disconnecting the tmux client when killing the session it is attached to. `clean -t` now opens the main-worktree session before killing the old one; `cleanup -t` switches the client away (preferring an existing main-worktree session, then `switch-client -l`, then a fresh session) before killing the current session.

## 1.2.0

### Minor Changes

- [#73](https://github.com/eli0shin/repos/pull/73) [`8b0865f`](https://github.com/eli0shin/repos/commit/8b0865fbcf86ab1230917db950b25d2c0c305487) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `-t` flag to `repos clean` and `repos cleanup` to kill tmux sessions for removed worktrees. `clean -t` additionally transitions tmux to the main worktree's session.

## 1.1.2

### Patch Changes

- [#70](https://github.com/eli0shin/repos/pull/70) [`8410525`](https://github.com/eli0shin/repos/commit/841052529460e74be599422ed8852b2b79b43fae) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix `repos cleanup` crashing when worktree directories have been manually deleted by pruning stale git worktree references before listing and handling missing-directory errors in git command execution.

## 1.1.1

### Patch Changes

- [#67](https://github.com/eli0shin/repos/pull/67) [`ef8dbf9`](https://github.com/eli0shin/repos/commit/ef8dbf9f562206aef175898aaf05953d7a995dc0) Thanks [@eli0shin](https://github.com/eli0shin)! - Warn instead of failing when worktree setup copy or command steps fail, so `work` and `stack` still create usable worktrees. Also allow setup copy entries to recursively copy directories into new worktrees.

## 1.1.0

### Minor Changes

- [#65](https://github.com/eli0shin/repos/pull/65) [`5cdf553`](https://github.com/eli0shin/repos/commit/5cdf553c9bf627b7ca6d7eb6e7c97b9c6629cd0f) Thanks [@eli0shin](https://github.com/eli0shin)! - Add repo-local worktree setup via `.repos/worktree.json` so `repos work` and `repos stack` can copy files into new worktrees and run a setup command automatically.

## 1.0.0

### Major Changes

- [#58](https://github.com/eli0shin/repos/pull/58) [`7e0410a`](https://github.com/eli0shin/repos/commit/7e0410a3e78c5a68a39f07a85a4f6b9b75e6dd85) Thanks [@eli0shin](https://github.com/eli0shin)! - Replace `session` command with `--tmux`/`-t` flag on `work` and `stack` commands. Instead of a separate command for tmux integration, use `repos work -t <branch>` or `repos stack -t <branch>` to create a worktree and open it in a tmux session. The `repos-session` shell helper is also removed.

### Patch Changes

- [#62](https://github.com/eli0shin/repos/pull/62) [`70d00a4`](https://github.com/eli0shin/repos/commit/70d00a4c7127dab9f6bfb2a9cf18f0bdbf8aa5c2) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix bare repo handling in `latest`, `remove`, and `sync` commands. `latest` now fetches bare repos instead of skipping them. `remove --delete` cleans up worktrees before deleting bare repos. `sync` reuses adopt logic so bare repos and worktrees are handled correctly.

## 0.12.0

### Minor Changes

- [#55](https://github.com/eli0shin/repos/pull/55) [`9af22d6`](https://github.com/eli0shin/repos/commit/9af22d64425546a0d2296bb228c7d13506a49ea0) Thanks [@eli0shin](https://github.com/eli0shin)! - The `work` and `session` commands now automatically record a stack relationship with the default branch when creating new branches, enabling `restack`, `unstack`, `collapse`, and other stack operations on branches created via `work`/`session` (not just via `stack`). Fixes `restack` to correctly handle the parent-is-default-branch case in bare repos.

### Patch Changes

- [#56](https://github.com/eli0shin/repos/pull/56) [`eebd75e`](https://github.com/eli0shin/repos/commit/eebd75e081b16c7b59cdfa877bfb96d86ad84b0a) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix stale fork point detection in restack, rebase, and unstack operations. When a child branch is manually rebased outside the repos tool, the stored base ref becomes stale, causing rebase --onto to select the wrong commit range. refreshBaseRef now validates the stored ref against git merge-base and resyncs when needed, preventing conflicts especially in squash-merge scenarios where cherry detection cannot match individual commits against squashed ones.

## 0.11.1

### Patch Changes

- [#53](https://github.com/eli0shin/repos/pull/53) [`932adc4`](https://github.com/eli0shin/repos/commit/932adc451f884c1d5bb7b451f191008bf3a303b6) Thanks [@eli0shin](https://github.com/eli0shin)! - fix: use @ separator in tmux session names instead of : to avoid tmux interpreting it as a session:window separator

## 0.11.0

### Minor Changes

- [#46](https://github.com/eli0shin/repos/pull/46) [`53d15e6`](https://github.com/eli0shin/repos/commit/53d15e6c87428ed279301339c1fad6092aea7350) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `repos session` command that creates a worktree and opens a tmux session in it, with automatic switch-client when inside tmux or attach when outside.

- [#48](https://github.com/eli0shin/repos/pull/48) [`a1658fa`](https://github.com/eli0shin/repos/commit/a1658fa0a4aefe1fd668c72e186f6d4b862e6b05) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `repos main` command and `work-main` shell function to cd back to the main worktree without cleaning the current one.

### Patch Changes

- [#47](https://github.com/eli0shin/repos/pull/47) [`1163c03`](https://github.com/eli0shin/repos/commit/1163c0370b05b8c067b0333edb10d934ec52d446) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix unstack and rebase to handle squash/rebase-merged parent branches using fork point tracking, preventing conflicts when rebasing after a parent branch has been squash-merged into main.

- [#45](https://github.com/eli0shin/repos/pull/45) [`ec113c0`](https://github.com/eli0shin/repos/commit/ec113c0fd4caad9f9a978cf048af611262919ba5) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix editor freeze in `repos continue` by spawning `git rebase --continue` with inherited stdio, allowing the editor to open normally. Also set `stdin: 'ignore'` on piped git commands to prevent hangs if git unexpectedly invokes an editor.

## 0.10.1

### Patch Changes

- [#42](https://github.com/eli0shin/repos/pull/42) [`de991c7`](https://github.com/eli0shin/repos/commit/de991c7dc491da8b0369cd29f0f5a761d502e483) Thanks [@eli0shin](https://github.com/eli0shin)! - Add a new `work-clean` shell helper (bash/zsh/fish) that forwards to `repos clean` and changes directory using the returned path. Update `repos clean` to emit machine-readable parent-path output on successful non-dry-run cleanup while keeping status messaging on stderr, and make `rebase --continue` non-interactive so conflict-resolution flows complete reliably in tests.

## 0.10.0

### Minor Changes

- [#38](https://github.com/eli0shin/repos/pull/38) [`5d36917`](https://github.com/eli0shin/repos/commit/5d36917b193cfe6a1e300bbd68c1eb29d02c4e07) Thanks [@eli0shin](https://github.com/eli0shin)! - Add recursive restack and continue command

  **Problem**: When stacking branches (a → b → c) and rebasing branch `a` on `main`, the merge-base between `b` and `a` was lost. This caused conflicts when restacking `b` on `a` because git couldn't determine which commits belonged to `b` vs inherited from `a`.

  **Solution**: Store fork points in git refs (`refs/bases/<branch>`) and use `git rebase --onto` to rebase only the commits that belong to the child branch.
  - `restack` now uses `--onto` with stored fork points to avoid false conflicts after parent is rebased
  - `restack` recursively restacks all children branches (use `--only` to limit to current branch)
  - New `continue` command to resume a paused rebase and update fork point tracking
  - Fork points stored in git refs prevent garbage collection of orphan commits (works even after squashing parent)

## 0.9.0

### Minor Changes

- [#35](https://github.com/eli0shin/repos/pull/35) [`c9e063a`](https://github.com/eli0shin/repos/commit/c9e063ac7816883afd3e91538335e7d2e2ae9691) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `--dry-run` flag to `repos squash` command to preview commits that would be squashed without performing the operation. Shows commits to be squashed, the merge-base boundary commit, and all branches containing the merge-base.

### Patch Changes

- [#36](https://github.com/eli0shin/repos/pull/36) [`37e7e14`](https://github.com/eli0shin/repos/commit/37e7e14e142c683ba51324065539acb8833c4239) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix cleanup command to scope to current repo when run inside a tracked repo instead of cleaning all repos

## 0.8.0

### Minor Changes

- [#33](https://github.com/eli0shin/repos/pull/33) [`8599154`](https://github.com/eli0shin/repos/commit/859915486074b151de534dd0fa3d49e5cd90dbef) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `repos squash` command to squash all commits since the base branch into a single commit. Supports `-m` flag for inline message, `-f/--first` flag to use the first commit's message, or opens an editor by default. Works with both regular branches (squashes since default branch) and stacked branches (squashes since parent branch).

## 0.7.1

### Patch Changes

- [#31](https://github.com/eli0shin/repos/pull/31) [`e0d6644`](https://github.com/eli0shin/repos/commit/e0d66443ddc5a55ccf258d66dbbbd5dc8530a63a) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix rebase conflict handling to pause instead of auto-aborting, allowing users to resolve conflicts manually with `git rebase --continue`.

## 0.7.0

### Minor Changes

- [#29](https://github.com/eli0shin/repos/pull/29) [`f09c34b`](https://github.com/eli0shin/repos/commit/f09c34bcb9785482230df15346acb277b5a8747c) Thanks [@eli0shin](https://github.com/eli0shin)! - Make branch argument optional in `repos clean` command - when run from inside a worktree, it now cleans up the current worktree by default.

## 0.6.0

### Minor Changes

- [#27](https://github.com/eli0shin/repos/pull/27) [`bafb326`](https://github.com/eli0shin/repos/commit/bafb326dabd97657b8b827a24b72c639c04ff13f) Thanks [@eli0shin](https://github.com/eli0shin)! - Add stacked diffs workflow with `repos stack` and `repos restack` commands. The `stack` command creates a new worktree branching from the current branch (instead of main), recording the parent-child relationship in config. The `restack` command rebases the current branch on its parent branch, with automatic fallback to the default branch when the parent has been merged or deleted. Stack relationships are stored as an array of `{ parent, child }` objects inside each repo entry, enabling bidirectional lookups.

## 0.5.1

### Patch Changes

- [#23](https://github.com/eli0shin/repos/pull/23) [`5c609e0`](https://github.com/eli0shin/repos/commit/5c609e04ba32d397e52a29844c89be952734f450) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix `repos work` command failing when the branch already exists locally. Now correctly checks out existing local branches instead of attempting to create a new branch with the same name.

## 0.5.0

### Minor Changes

- [#21](https://github.com/eli0shin/repos/pull/21) [`1cc15de`](https://github.com/eli0shin/repos/commit/1cc15deae20bd7e32376a428bd9615007002e83c) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `repos cleanup` command to remove worktrees for branches that have been merged or deleted upstream. Detects regular merges, squash merges, and rebase merges using `git cherry` for accurate content-based comparison.

## 0.4.0

### Minor Changes

- [#19](https://github.com/eli0shin/repos/pull/19) [`4392d1b`](https://github.com/eli0shin/repos/commit/4392d1b2599d45791107487fc9d1c1f1a5bf3f44) Thanks [@eli0shin](https://github.com/eli0shin)! - Add configurable auto-update system that checks for updates in the background on every command (with 24-hour cooldown). Supports three modes: `auto` (silent install), `notify` (show message), and `off` (disabled), configurable via `config.updateBehavior` in repos.json.

## 0.3.3

### Patch Changes

- [#17](https://github.com/eli0shin/repos/pull/17) [`5908411`](https://github.com/eli0shin/repos/commit/5908411e3491cf99f2568adf8fb451603d5d91ad) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix worktree creation to not set upstream tracking to origin/main when creating a new branch that doesn't exist on the remote. New branches now have no tracking until pushed.

## 0.3.2

### Patch Changes

- [#15](https://github.com/eli0shin/repos/pull/15) [`635531c`](https://github.com/eli0shin/repos/commit/635531c19f1982a9c0d375dea1a9e166d081f46e) Thanks [@eli0shin](https://github.com/eli0shin)! - Add `--force` flag to `repos init` command that allows users to update their existing shell configuration when the init script changes, instead of requiring manual config file editing.

- [#15](https://github.com/eli0shin/repos/pull/15) [`635531c`](https://github.com/eli0shin/repos/commit/635531c19f1982a9c0d375dea1a9e166d081f46e) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix bare repository and worktree detection in the adopt command. Bare repos are now correctly identified and adopted with the `bare: true` flag, and worktrees are no longer incorrectly adopted as separate repositories. Also fixes the shell wrapper to properly cd into new worktrees by sending status messages to stderr.

## 0.3.1

### Patch Changes

- [#13](https://github.com/eli0shin/repos/pull/13) [`0660dee`](https://github.com/eli0shin/repos/commit/0660dee2c6cacd4f704c479f00a6b9dabd2a83b3) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix bare repository and worktree detection in the adopt command. Bare repos are now correctly identified and adopted with the `bare: true` flag, and worktrees are no longer incorrectly adopted as separate repositories. Also fixes the shell wrapper to properly cd into new worktrees by sending status messages to stderr.

## 0.3.0

### Minor Changes

- [#11](https://github.com/eli0shin/repos/pull/11) [`ae7bc4a`](https://github.com/eli0shin/repos/commit/ae7bc4a646c5978165c365040bafdc2cda1f2863) Thanks [@eli0shin](https://github.com/eli0shin)! - Add worktree management commands (`work`, `clean`, `rebase`, `init`) and bare repository support. Simplify config by removing per-repo branch tracking.

## 0.2.4

### Patch Changes

- [#8](https://github.com/eli0shin/repos/pull/8) [`67f68eb`](https://github.com/eli0shin/repos/commit/67f68eb0f17025df0ea59faf71cd74d95b022bbd) Thanks [@eli0shin](https://github.com/eli0shin)! - Refactor config and repo location handling to be flexible instead of hardcoded. Config now uses XDG-compliant path (`~/.config/repos/config.json`) with `XDG_CONFIG_HOME` support. Each repo entry stores its absolute path, and commands work relative to the current directory instead of assuming `~/code`.

## 0.2.3

### Patch Changes

- [#6](https://github.com/eli0shin/repos/pull/6) [`da59340`](https://github.com/eli0shin/repos/commit/da593401dd709c9486a503f7405872e2f001a3f1) Thanks [@eli0shin](https://github.com/eli0shin)! - Consolidate release workflow into single job to fix binary publishing. Binaries are now built and uploaded in the same workflow run after changesets creates a release, avoiding GitHub's limitation where GITHUB_TOKEN events don't trigger other workflows.

## 0.2.2

### Patch Changes

- [#4](https://github.com/eli0shin/repos/pull/4) [`544c4bf`](https://github.com/eli0shin/repos/commit/544c4bf36734a312f4c1b314bce8177683147bff) Thanks [@eli0shin](https://github.com/eli0shin)! - Add privatePackages configuration to enable changesets to create git tags for private packages, fixing GitHub release creation in the release workflow.

## 0.2.1

### Patch Changes

- [#2](https://github.com/eli0shin/repos/pull/2) [`7b2cb84`](https://github.com/eli0shin/repos/commit/7b2cb84811811af069d9c47e70b760c375a32cd3) Thanks [@eli0shin](https://github.com/eli0shin)! - Fix release workflow to actually publish binaries to GitHub releases. Split binary building into a separate workflow triggered by release events and use bun cross-compilation from a single Linux runner instead of a matrix build.

## 0.2.0

### Minor Changes

- [`77dab66`](https://github.com/eli0shin/repos/commit/77dab66760609c5b8c24f2bf3dde61c1d3003f84) Thanks [@eli0shin](https://github.com/eli0shin)! - Add GitHub Actions CI/CD workflows and bash install script for distributing the CLI via GitHub releases instead of npm.

- [`77dab66`](https://github.com/eli0shin/repos/commit/77dab66760609c5b8c24f2bf3dde61c1d3003f84) Thanks [@eli0shin](https://github.com/eli0shin)! - Add self-update command that downloads and installs the latest binary from GitHub releases, with platform detection for macOS and Linux.
