# repos User Guide

Complete documentation for the repos CLI - a portable git repository manager.

## Table of Contents

- [Introduction](#introduction)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Core Concepts](#core-concepts)
- [Commands Reference](#commands-reference)
  - [Repository Management](#repository-management)
  - [Worktree Management](#worktree-management)
  - [CLI Maintenance](#cli-maintenance)
- [Configuration](#configuration)
- [Workflows](#workflows)
- [Troubleshooting](#troubleshooting)

## Introduction

`repos` helps developers manage multiple git repositories. It's designed for:

- **Multi-machine development** - Track your repos in a config file and clone them anywhere
- **Parallel feature work** - Use git worktrees to work on multiple branches simultaneously
- **Batch operations** - Pull all repos at once, clean up stale worktrees across projects

### What repos does

1. **Tracks repositories** in `~/.config/repos/config.json`
2. **Clones repositories** from config to new machines
3. **Manages git worktrees** for branch-based development
4. **Batch operations** across all tracked repos

## Installation

### Quick Install (macOS/Linux)

```bash
curl -fsSL https://raw.githubusercontent.com/eli0shin/repos/main/install.sh | bash
```

This downloads the binary for your platform and adds it to your PATH.

### Manual Installation

1. Download the binary for your platform from [GitHub Releases](https://github.com/eli0shin/repos/releases)
2. Make it executable: `chmod +x repos`
3. Move it to your PATH: `mv repos /usr/local/bin/`

### Verify Installation

```bash
repos --version
```

## Quick Start

### Track existing repositories

```bash
cd ~/code
repos adopt
```

This scans the directory for git repositories and adds them to your config.

### Set up on a new machine

```bash
# Copy your config file from another machine, then:
repos clone
```

### Pull all repositories

```bash
repos latest
```

### Start using worktrees

```bash
# One-time shell setup
repos init

# From inside a tracked repo
cd ~/code/my-project
work feature-branch

# You're now in ~/code/my-project-feature-branch
```

## Core Concepts

### The Config File

repos stores all tracked repositories in `~/.config/repos/config.json`. This file is portable - copy it between machines to maintain the same repository setup.

### Regular vs Bare Repositories

- **Regular repositories** have a working directory with your files
- **Bare repositories** contain only git data (no working directory)

Use bare repositories when you primarily work with worktrees. The bare repo stores git history while worktrees provide working directories for each branch.

### Git Worktrees

Git worktrees let you check out multiple branches simultaneously in different directories. Instead of:

```bash
git stash
git checkout feature-branch
# work
git checkout main
git stash pop
```

You can:

```bash
work feature-branch
# Now ~/code/project-feature-branch exists alongside ~/code/project
```

repos creates worktrees in a sibling directory with the branch name appended.

## Commands Reference

### Repository Management

---

#### `repos list`

Lists all tracked repositories with their status.

```bash
repos list
```

**Output includes:**

- Repository name
- Clone status: ✓ (cloned) or ✗ (missing)
- `[bare]` indicator for bare repositories
- Worktrees associated with the repository
- Semantic colors for worktree indexes, branch names, and pull request statuses

Colors are shown when output is connected to a terminal. Set `NO_COLOR=1` to disable them or `FORCE_COLOR=1` to preserve them when piping output.

**Example output:**

```
Tracked repositories:

  api-server ✓
    /Users/you/code/api-server
      ↳ feature-auth: /Users/you/code/api-server-feature-auth
      ↳ bugfix-login: /Users/you/code/api-server-bugfix-login

  frontend ✓ [bare]
    /Users/you/code/frontend

  docs ✗
    Not cloned
```

---

#### `repos add <url> [--bare]`

Clone a repository and add it to tracking.

```bash
repos add https://github.com/user/repo.git
repos add git@github.com:user/repo.git
repos add https://github.com/user/repo.git --bare
```

**Arguments:**

- `<url>` (required) - Git repository URL (HTTPS or SSH)

**Options:**

- `--bare` - Clone as a bare repository

**Behavior:**

- Extracts repository name from URL automatically
- Clones into current directory
- Adds entry to config file
- Fails if repository name is already tracked

**URL formats supported:**

- `https://github.com/user/repo.git`
- `https://github.com/user/repo`
- `git@github.com:user/repo.git`
- `git@github.com:user/repo`

---

#### `repos clone [name]`

Clone repositories from your config.

```bash
repos clone           # Clone all missing repos
repos clone my-repo   # Clone specific repo
```

**Arguments:**

- `[name]` (optional) - Specific repository name to clone

**Behavior:**

- Skips repositories that already exist locally
- Handles both regular and bare clones based on config
- Reports success/skip status for each repository

---

#### `repos remove <name> [-d, --delete]`

Remove a repository from tracking.

```bash
repos remove my-repo           # Remove from config only
repos remove my-repo -d        # Also delete directory
repos remove my-repo --delete  # Also delete directory
```

**Arguments:**

- `<name>` (required) - Repository name to remove

**Options:**

- `-d, --delete` - Also delete the local directory

**Behavior:**

- Removes entry from config file
- Optionally deletes directory if it exists
- Fails if repository is not in config

---

#### `repos latest`

Pull latest changes for all tracked repositories in parallel.

```bash
repos latest
```

**Behavior:**

- Pulls current branch in each repository
- Runs in parallel for speed
- Reports status for each repository

**Status indicators:**

- `✓ repo-name: updated` - Successfully pulled changes
- `✓ repo-name: up to date` - Already at latest
- `✗ repo-name: not cloned` - Repository doesn't exist locally
- `✗ repo-name: failed` - Pull failed (conflicts, etc.)

**Example output:**

```
Pulling 4 repo(s) in parallel...

  ✓ api-server: updated
  ✓ frontend: up to date
  ✓ docs: up to date
  ✗ legacy-app: not cloned

Pulled 3 repo(s), 1 failed
```

---

#### `repos adopt`

Add existing git repositories to tracking.

```bash
# Inside a git repository
repos adopt

# Inside a directory containing git repos
cd ~/code
repos adopt
```

**Behavior when inside a git repo:**

- Adopts just that repository

**Behavior when inside a directory:**

- Scans for all git repositories
- Excludes worktrees that belong to bare repositories
- Detects remote URLs automatically
- Identifies both regular and bare repositories
- Reports which repos were adopted

**Example output:**

```
Scanning for repos...

  ✓ adopted api-server
  ✓ adopted frontend
  - already tracked: docs
  - skipped api-server-feature (worktree of api-server)

Adopted 2 repo(s)
```

---

#### `repos sync`

Adopt existing repositories and clone missing ones.

```bash
cd ~/code
repos sync
```

**Behavior:**

1. Scans current directory for untracked git repos
2. Adds them to config (like `repos adopt`)
3. Clones any configured repos not in current directory

**Example output:**

```
Scanning for untracked repos...

  ✓ adopted local-project

Cloning missing repos...

  Cloning cloud-service...
  ✓ cloned cloud-service

Sync complete: adopted 1, cloned 1
```

---

### Worktree Management

---

#### `repos init [--print] [--force]`

Configure your shell for the `work` command.

```bash
repos init          # Install shell function
repos init --print  # Print function without installing
repos init --force  # Update existing configuration
```

**Options:**

- `--print` - Output shell function to stdout (don't modify shell config)
- `--force` - Update existing configuration if present

**Supported shells:**

- bash (modifies `~/.bashrc` or `~/.bash_profile`)
- zsh (modifies `~/.zshrc`)
- fish (modifies `~/.config/fish/config.fish`)

**What it installs:**

For bash/zsh:

```bash
work() {
  local path
  path=$(repos work "$@")
  local exit_code=$?
  if [ $exit_code -eq 0 ] && [ -d "$path" ]; then
    cd "$path"
  else
    return $exit_code
  fi
}

work-clean() {
  local path
  path=$(repos clean "$@")
  local exit_code=$?
  if [ $exit_code -eq 0 ] && [ -d "$path" ]; then
    cd "$path"
  else
    return $exit_code
  fi
}
```

For fish:

```fish
function work
  set -l path (repos work $argv)
  set -l exit_code $status
  if test $exit_code -eq 0; and test -d "$path"
    cd $path
  else
    return $exit_code
  end
end

function work-clean
  set -l path (repos clean $argv)
  set -l exit_code $status
  if test $exit_code -eq 0; and test -d "$path"
    cd $path
  else
    return $exit_code
  end
end
```

After installation, restart your shell or run `source ~/.zshrc` (or equivalent).

---

#### `repos work <branch> [repo-name]`

Create or navigate to a worktree for a branch.

```bash
repos work feature-x              # Inside a tracked repo
repos work feature-x my-repo      # Specify repo explicitly
```

**Arguments:**

- `<branch>` (required) - Branch name for the worktree
- `[repo-name]` (optional) - Repository name. Auto-detected if inside a tracked repo.

**Branch handling:**

- **Local branch exists** - Creates worktree with existing branch
- **Remote branch exists** - Creates local tracking branch from remote
- **Neither exists** - Creates new branch from default branch (main/master)

**Worktree location:**
Worktrees are created as siblings to the main repository:

```
~/code/my-repo/              # Main repository
~/code/my-repo-feature-x/    # Worktree for feature-x
~/code/my-repo-bugfix-y/     # Worktree for bugfix-y
```

**Branch name handling:**
Slashes in branch names are converted to dashes:

- `feature/auth` → `my-repo-feature-auth`
- `bugfix/login-issue` → `my-repo-bugfix-login-issue`

**Workspace Manager options:**

- `--tmux` creates or reuses the worktree's Managed Workspace and focuses it. The flag keeps its historical name and controls the Workspace Manager.
- `--no-tmux` disables Workspace Manager behavior.
- `--no-focus` creates or reuses the Managed Workspace without focusing or attaching, including when run outside a managed environment. It prints the worktree path to stdout and cannot be combined with `--no-tmux`.

**Output:**
Prints the worktree path to stdout when Workspace Manager behavior is disabled or `--no-focus` is used. Use with the `work` shell function to automatically `cd` into it.

**Repo-local setup:**
If `.repos/worktree.json` is present for the repo, `repos work` copies any configured files and runs the setup command before printing the path. Setup only runs when creating a new worktree, not when reusing an existing one. If setup fails, the worktree is left in place for manual recovery and no stdout path is printed.

---

#### `work <branch>` (Shell Function)

Create worktree and change directory into it.

```bash
cd ~/code/my-project
work feature-auth
# Now in ~/code/my-project-feature-auth
```

**Prerequisite:** Run `repos init` first to install the shell function.

This is a convenience wrapper around `repos work` that automatically `cd`s into the created worktree.

---

#### `work-clean [args...]` (Shell Function)

Remove a worktree and change directory to its logical parent destination.

```bash
cd ~/code/my-project-feature-auth
work-clean
# Worktree removed, now in ~/code
```

**Behavior:**

- Wraps `repos clean` and forwards arguments (for example `work-clean --force`)
- Uses the destination path returned by `repos clean` and `cd`s there on success
  - Stacked branch: parent branch worktree path (when present)
  - Otherwise: main worktree path (or bare repo directory)
- In `--dry-run`, does not change directories

**Prerequisite:** Run `repos init` first to install the shell function.

---

#### `repos stack <branch>`

Create a stacked worktree from the current branch.

```bash
repos stack feature-part-2    # Inside a worktree
```

**Arguments:**

- `<branch>` (required) - New branch name for the stacked worktree

**Prerequisites:**

- Must be run from inside an existing worktree (not the bare repo or main checkout)

**Behavior:**

1. Detects the current branch from your working directory
2. Creates a new worktree with a new branch based on the current branch
3. Records the parent-child relationship in your config file
4. Applies repo-local worktree setup from `.repos/worktree.json`, if configured

If setup fails, the new worktree is left in place for manual recovery and no stdout path is printed.

**Use case:**
When working on a feature that depends on another in-progress feature, stack branches to maintain the dependency chain.

**Example:**

```bash
cd ~/code/my-project-feature-auth
work feature-auth              # Working on auth feature
# ... make commits ...

repos stack feature-profile    # Stack profile feature on top of auth
# Now ~/code/my-project-feature-profile exists, based on feature-auth
```

**Output:**
Prints the worktree path to stdout when Workspace Manager behavior is disabled or `--no-focus` is used.

Use `--no-focus` to create or reuse the new worktree's Managed Workspace without focusing or attaching a client. This works inside and outside a managed environment and cannot be combined with `--no-tmux`.

---

#### `repos restack [--only]` (deprecated)

Deprecated alias for `repos rebase`. It accepts the same `--only` option but prints a deprecation warning. Use `repos rebase` in new workflows.

---

#### `repos continue`

Continue a `repos rebase` operation after resolving conflicts.

```bash
repos continue    # Inside a worktree with a paused rebase
```

**Prerequisites:**

- Must be run from inside a worktree where `repos rebase` encountered conflicts
- All conflicts must be resolved and staged

**Behavior:**

1. Runs `git rebase --continue` to complete the rebase
2. Updates the fork point ref to the new parent HEAD
3. Unless the rebase used `--only`, continues rebasing child branches

**Use case:**
When `repos rebase` encounters merge conflicts, it pauses and lets you resolve them. After resolving and staging the files, use `repos continue` to complete the operation.

**Example:**

```bash
cd ~/code/my-project-feature-profile
repos rebase
# Error: Rebase conflicts in file.ts

# Resolve conflicts in your editor
git add file.ts
repos continue
# Rebase completes, fork point is updated
```

**Why not just `git rebase --continue`?**
Using `repos continue` ensures the fork point ref is updated correctly and child branches are rebased when needed. If you use raw `git rebase --continue`, that bookkeeping is skipped.

---

#### `repos unstack`

Intentionally unstack a branch - rebase it onto the default branch and remove its stack relationship.

```bash
repos unstack    # Inside a stacked worktree
```

**Prerequisites:**

- Must be run from inside a stacked worktree
- Branch must have a recorded parent relationship

**Behavior:**

1. Rebases current branch onto `origin/<default-branch>`
2. Removes the stack entry from config
3. Branch becomes independent (no longer stacked)

**Use cases:**

- When you want to make a stacked branch independent before the parent is merged
- When you decide a feature should be based on main instead of another feature
- When you want to submit a PR directly to main rather than the parent branch

**Example:**

```bash
# You have feature-b stacked on feature-a
cd ~/code/my-project-feature-b
repos unstack
# feature-b is now rebased on main and independent
```

---

#### `repos squash [-m, --message <message>] [-f, --first] [--dry-run]`

Squash all commits since the base branch into a single commit.

```bash
repos squash                    # Opens editor for commit message
repos squash -m "Add feature"   # Use provided message
repos squash --first            # Use first commit's message
repos squash -f                 # Short form of --first
repos squash --dry-run          # Preview what would be squashed
```

**Options:**

- `-m, --message <message>` - Commit message for the squashed commit
- `-f, --first` - Use the first commit's message as the squash commit message
- `--dry-run` - Preview commits that would be squashed without performing the squash

**Base branch determination:**

- **Stacked branches** - Uses the parent branch as base (from `repos stack`)
- **Non-stacked branches** - Uses `origin/<default-branch>` as base

**Prerequisites:**

- Must be inside a tracked repo or worktree
- Working directory must be clean (no uncommitted changes)
- At least 2 commits since base branch (single commit = nothing to squash)

**Behavior:**

1. Determines the base branch (parent for stacked, default branch otherwise)
2. Counts commits since base
3. Soft resets to base, keeping all changes staged
4. Creates a single new commit with the squashed changes

**Use cases:**

- Clean up work-in-progress commits before creating a PR
- Combine multiple small commits into a single logical change
- Prepare a stacked branch for merge after parent is merged

**Example:**

```bash
# You have 5 WIP commits on feature branch
cd ~/code/api-server-feature-auth
git log --oneline
# abc1234 WIP: fix tests
# def5678 WIP: add validation
# ghi9012 WIP: initial attempt
# jkl3456 Add auth endpoint
# mno7890 Setup auth module

repos squash -m "Add user authentication"
# All 5 commits are now squashed into one

git log --oneline
# xyz9999 Add user authentication
```

**With stacked branches:**

```bash
# feature-profile is stacked on feature-auth
cd ~/code/api-server-feature-profile
repos squash -m "Add user profile endpoint"
# Squashes commits since feature-auth (not since main)
```

**Using first commit message:**

```bash
repos squash --first
# Uses the message from your first commit after the base
# Useful when your first commit has a good descriptive message
```

**Previewing with dry-run:**

```bash
repos squash --dry-run
# Shows what would be squashed without making changes
```

**Example dry-run output:**

```
Squashing commits since "main"...
Found 3 commits to squash.

Dry run: 3 commit(s) would be squashed

Commits to be squashed:
  ghi9012 Add logout endpoint (Bob, 3 hours ago)
  def5678 Add login endpoint (Alice, 1 day ago)
  abc1234 Add user authentication (Alice, 2 days ago)

Merge base (boundary commit):
  xyz7890 Initial commit
  Base ref: origin/main

Branches containing merge-base:
  main
  feature-other
```

---

#### `repos clean <branch> [repo-name]`

Remove a worktree.

```bash
repos clean feature-x              # Inside a tracked repo
repos clean feature-x my-repo      # Specify repo explicitly
repos clean -i 2                   # Use a worktree index from repos list
repos clean -i 2 my-repo           # Use an index for a specific repo
repos clean parent --force         # Discard changes or remove a parent with children
```

**Arguments:**

- `<branch>` (required unless `--index` is used) - Branch name of the worktree to remove
- `[repo-name]` (optional) - Repository name. Auto-detected if inside a tracked repo.

**Options:**

- `-i, --index <index>` - Use a worktree index from `repos list` instead of a branch name. Focus moves to the main worktree only when the command runs in the Managed Workspace it closes; otherwise it stays where it is
- `--force` - Force removal when the worktree has uncommitted changes or the branch has stacked children
- `--no-focus` - Close the worktree's Managed Workspace without changing focus; prints the logical destination path
- `--no-tmux` - Disable Workspace Manager behavior entirely

**Safety checks:**

- Cannot remove the main worktree
- Blocks removal if uncommitted changes exist (use `--force` to discard them)
- Blocks removal if branch has stacked children (use `--force` to override)

**Stacked children:**

When cleaning a branch that has stacked children, the command will fail by default:

```
Error: Branch "parent" has stacked children: child-1, child-2
Use --force to remove anyway (children will become independent).
```

Using `--force` discards uncommitted changes. It also removes the parent worktree and makes child branches independent (removes their Branch Stack relationships).

**Example error:**

```
Error: Cannot remove worktree with uncommitted changes
```

**Output behavior:**

- Human-readable status is written to stderr
- On successful non-dry-run cleanup without Workspace Manager focus, stdout prints a logical destination path for `work-clean`
  (stack parent worktree when available, otherwise main worktree or bare repo directory)
- With `--no-focus`, cleanup is rejected before removing the worktree when the target Managed Workspace is active
- `--no-focus` works inside and outside a managed environment and cannot be combined with `--no-tmux`

---

#### `repos rebase [branch] [repo-name]`

Update the default branch from origin, or rebase another worktree branch on its recorded parent and then recursively rebase its children.

```bash
repos rebase feature-x my-repo     # Specify branch and repo
repos rebase feature-x             # Inside repo, specify branch
repos rebase -i 2                  # Use a worktree index from repos list
repos rebase -i 2 my-repo          # Use an index for a specific repo
repos rebase                       # Inside worktree, auto-detect
repos rebase --only                # Update or rebase only the selected branch
```

**Arguments:**

- `[branch]` (optional) - Branch to update or rebase. Auto-detected if inside a worktree, or replaced by `--index`.
- `[repo-name]` (optional) - Repository name. Auto-detected if inside a tracked repo.

**Options:**

- `-i, --index <index>` - Use a worktree index from `repos list` instead of a branch name
- `--only` - Update or rebase only the selected branch, without rebasing its children

**Behavior:**

1. Fetches the latest refs from origin and detects the remote default branch
2. When updating the default branch or rebasing onto it, compares its local head with `origin/<default>` by commit ancestry. Keeps local when it is ahead; updates local to upstream when it is behind or the histories have diverged. On divergence, local-only default-branch commits are not replayed
3. Rebases feature branches onto the updated local default head (or upstream if no local default exists). Non-default parents always use their local head, without pulling their upstream changes
4. Recursively rebases child branches onto their updated parents unless `--only` is used. Updating the default worktree is still required when it is the selected branch's base

Default-branch updates also update its checked-out files. If an update is needed, uncommitted changes or an in-progress Git operation in that worktree block the update rather than being overwritten.

**On conflicts:**
Resolve and stage the conflicts, then run `repos continue`. If the rebase started with `--only`, that choice is preserved until the rebase completes or is aborted.

---

#### `repos cleanup [--dry-run]`

Remove worktrees for branches that are merged or deleted on remote.

```bash
repos cleanup           # Remove stale worktrees
repos cleanup --dry-run # Preview without removing
```

**Options:**

- `--dry-run` - Show what would be removed without actually removing
- `--tmux` - Close matching Managed Workspaces for removed worktrees. The flag keeps its historical name and controls the Workspace Manager.
- `--no-tmux` - Leave Managed Workspaces open.

Automatic cleanup closes all matching stale-worktree workspaces, the current one last. When it closes the space it runs in, the window showing that space goes to the main worktree's space, which cleanup opens first if needed. Dry-run reports the exact workspace labels without opening, focusing, attaching, or closing them.

**A worktree is cleaned up if:**

1. The remote branch was deleted (upstream gone), OR
2. The branch is fully merged into the default branch

**Merge detection:**
Uses content-based comparison (`git cherry`) to detect merges. Works with:

- Regular merges
- Squash merges
- Rebase merges
- Cherry-picks

**Safety:**

- Skips worktrees with uncommitted changes (reports them)
- Never removes the main worktree

**Example output:**

```
Fetching all repositories...

Checking worktrees...

  Removed api-server/feature-auth (merged)
  Removed api-server/old-experiment (upstream deleted)
  Skipped frontend/wip-feature: uncommitted changes (merged)

Removed 2 worktree(s) (1 merged, 1 upstream deleted)
Skipped 1 worktree(s) with uncommitted changes
```

---

### CLI Maintenance

---

#### `repos update`

Update repos CLI to the latest version.

```bash
repos update
```

**Behavior:**

- Checks GitHub releases for latest version
- Compares with current version
- Downloads and installs if update available
- Reports if already on latest

---

#### `repos -v, --version`

Display current version.

```bash
repos --version
repos -v
```

---

## Configuration

### Config File Location

```
~/.config/repos/config.json
```

If `XDG_CONFIG_HOME` is set, uses `$XDG_CONFIG_HOME/repos/config.json` instead.

### Config File Format

```json
{
  "repos": [
    {
      "name": "api-server",
      "url": "https://github.com/myorg/api-server.git",
      "path": "/Users/you/code/api-server",
      "bare": false,
      "stacks": [{ "parent": "feature-auth", "child": "feature-profile" }]
    },
    {
      "name": "frontend",
      "url": "git@github.com:myorg/frontend.git",
      "path": "/Users/you/code/frontend",
      "bare": true
    }
  ],
  "config": {
    "updateBehavior": "auto",
    "updateCheckIntervalHours": 24
  }
}
```

### Repository Entry Fields

| Field  | Type    | Required | Description                           |
| ------ | ------- | -------- | ------------------------------------- |
| `name` | string  | Yes      | Unique repository identifier          |
| `url`  | string  | Yes      | Git remote URL (HTTPS or SSH)         |
| `path` | string  | Yes      | Absolute filesystem path              |
| `bare` | boolean | No       | Whether repo is bare (default: false) |

### Global Settings

| Setting                    | Type   | Default | Description                                               |
| -------------------------- | ------ | ------- | --------------------------------------------------------- |
| `updateBehavior`           | string | `auto`  | `auto`: auto-install, `notify`: warn only, `off`: disable |
| `updateCheckIntervalHours` | number | `24`    | Hours between update checks                               |

The retired `workspaceManager` setting is ignored.

### Workspace Manager

The Workspace Manager is Horde, with its terminals in herdr-core (`hc`). Repos needs `hc` on `PATH`; it never calls the `horde` CLI. It supports nothing else: legacy Herdr (`HERDR_ENV`), tmux, and the Herdr app are gone.

Workspace management is automatic inside Horde: `HC_TERMINAL_ID` is set and this machine's layout shows that terminal. Terminals no space shows, such as hidden workers or terminals on another machine, are outside it. Elsewhere, use `--tmux` or `--no-focus` to enable it, and `--no-tmux` to disable it. These flags keep their historical names.

Repos creates and removes all Git worktrees. The Workspace Manager only opens, focuses, reuses, and closes the associated Managed Workspace, a space whose folder is the worktree. Managed Workspaces use the canonical `repo@branch` name; slashes in branch names become dashes. If that name already belongs to a different worktree, repos adds a stable hash suffix to keep the names distinct.

Spaces live in herdr-core's `herdr-app` layout document, which Horde mirrors live, so repos opens, renames, and closes them whether or not Horde is running:

- Opening starts this machine's login shell in the worktree with `hc run --bg`, labeled with a new space and tab, and adds the space to the layout. With `--no-focus` it never moves focus.
- A space opened by hand keeps the folder it started in, and an unnamed space is called after the checkout its first terminal works in. When no space has the worktree's folder, repos also reuses a space whose first terminal works in the worktree, or one named after the worktree's folder, and leaves its name alone.
- Closing ends the space's terminals and then removes it. When repos runs in the space it closes, its own terminal is taken out of the space first and ends last.
- Writes are compare-and-set against the version read and retried when another client wrote first, and fields repos doesn't know survive.

Repos moves focus with herdr-core terminal labels, never through Horde's CLI. Only a Horde window whose shown tab holds the terminal repos runs in acts on them, on whichever device it runs, so nothing moves windows elsewhere:

- Opening a new space with focus labels its shell `herdr.focus_from=<your terminal>`, and that window shows the new space.
- Showing an existing space labels its first live terminal `herdr.focus_from=<your terminal>#<nonce>`, with a new nonce each time, and that window moves to it.
- When `repos clean` or `repos cleanup` closes the space repos runs in, its own terminal is labeled `herdr.close_to=<terminal>` with the first live terminal of the main worktree's space, which repos opens first if needed. The window showing it goes there when the space closes.

From a terminal no space shows, such as one outside Horde, a focused command opens or reuses the space and prints a status line saying it is not shown. No window has to be open. When herdr-core can't be reached, commands that open a space fail, and closing commands warn and close nothing while Git worktree removal still proceeds.

### Stacks

The `stacks` field inside each repo entry tracks parent-child relationships between stacked branches. It's automatically managed by `repos stack` and `repos rebase` commands.

```json
"stacks": [
  { "parent": "feature-auth", "child": "feature-profile" },
  { "parent": "feature-profile", "child": "feature-settings" }
]
```

- Created when you run `repos stack`
- Used by `repos rebase` to determine rebase target
- Enables bidirectional lookups: find parent of a child, or find all children of a parent
- Cleaned up when parent branch is gone or worktree is removed with `repos clean`

### Fork Point Refs

In addition to the config file, repos stores fork point information as git refs in `refs/bases/<branch>`. These refs track the exact commit where a child branch was created from its parent.

**Why fork points matter:**
When you squash or amend commits on a parent branch, the original commits become orphaned. Without fork point tracking, `git rebase` would try to replay commits that are now part of the parent's history, causing conflicts.

**How it works:**

1. When you run `repos stack child-branch`, repos stores the parent's current HEAD as `refs/bases/child-branch`
2. When you run `repos rebase`, repos uses `git rebase --onto <parent> <fork-point>` to replay only the child's unique commits
3. After a successful rebase, the fork point is updated to the parent's new HEAD

**Inspecting fork points:**

```bash
# View fork point for a branch
git show-ref refs/bases/feature-profile

# View the commit
git log -1 refs/bases/feature-profile
```

**Fork points are:**

- Created by `repos stack`
- Updated by `repos rebase` and `repos continue`
- Deleted by `repos clean` and `repos unstack`
- Stored in the git repository (not the config file), so they survive garbage collection

### Editing Config Manually

You can edit the config file directly. repos will pick up changes on next command. Make sure to use absolute paths and valid JSON.

### Repo-local Worktree Setup

In addition to the global config file, repos can load per-repository worktree setup from `.repos/worktree.json`.

**Location:**

- Regular repo: `<main-checkout>/.repos/worktree.json`
- Bare repo: `<tracked-bare-repo>/.repos/worktree.json`

**Format:**

```json
{
  "setup": {
    "copy": [".env", ".env.local"],
    "command": "npm install"
  }
}
```

**Fields:**

| Field           | Type       | Description                                                                                                              |
| --------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `setup.copy`    | `string[]` | Paths to copy; each entry is joined onto the main repo path for the source and the new worktree path for the destination |
| `setup.command` | `string`   | Shell command to run after copying, with the new worktree as the current working directory                               |

**Behavior:**

- Applied by `repos work` and `repos stack` when they create a new worktree
- `repos work` skips setup when the target worktree already exists
- Files are copied before the setup command runs
- Setup command output is written to stderr so stdout still only contains the final worktree path
- If setup fails, the created worktree is left in place for manual recovery

**Command context:**

- `$1` = main repo path
- `$2` = new worktree path
- `REPOS_MAIN_WORKTREE` = main repo path
- `REPOS_WORKTREE` = new worktree path

**Example:**

```json
{
  "setup": {
    "copy": [".env.local", ".npmrc"],
    "command": "npm install"
  }
}
```

This is useful for copying local env files into new worktrees and installing dependencies automatically.

## Workflows

### New Machine Setup

**Option A: Restore from existing config**

```bash
# Install repos
curl -fsSL https://raw.githubusercontent.com/eli0shin/repos/main/install.sh | bash

# Copy config from backup/other machine
mkdir -p ~/.config/repos
cp /path/to/backup/config.json ~/.config/repos/

# Clone all repositories
cd ~/code
repos clone
```

**Option B: Start fresh**

```bash
# Install repos
curl -fsSL https://raw.githubusercontent.com/eli0shin/repos/main/install.sh | bash

# Add repositories manually
cd ~/code
repos add git@github.com:myorg/project1.git
repos add git@github.com:myorg/project2.git

# Or adopt existing repos
repos adopt
```

### Daily Development Workflow

```bash
# Morning: pull all updates
repos latest

# Start feature work
cd ~/code/api-server
work feature-new-endpoint

# Work on the feature...
# Main branch still available at ~/code/api-server

# Need to review a PR? Create another worktree
work pr-review-123

# End of day: clean up merged branches
repos cleanup
```

### Worktree-First Development

For heavy use of worktrees, use bare repositories:

```bash
# Clone as bare
repos add git@github.com:myorg/big-monorepo.git --bare

# The bare repo has no working directory
cd ~/code/big-monorepo
ls  # Shows git internal files only

# Create worktree for main branch
work main
# Now ~/code/big-monorepo-main has your files

# Create feature worktree
work feature-x
# ~/code/big-monorepo-feature-x

# List all worktrees
repos list
```

### Team Synchronization

Share your config with teammates:

```bash
# Export config
cp ~/.config/repos/config.json ./team-repos.json
# Commit to team wiki/docs

# Teammate imports
cp team-repos.json ~/.config/repos/config.json
repos clone
```

### Keeping Config in Sync

Back up your config to dotfiles:

```bash
# In your dotfiles repo
ln -s ~/.config/repos/config.json ~/dotfiles/repos-config.json

# Or copy periodically
cp ~/.config/repos/config.json ~/dotfiles/
```

### Stacked Diffs Workflow

Use stacked branches when a feature depends on another in-progress feature:

```bash
# Start with a feature branch
cd ~/code/api-server
work feature-auth
# ... implement auth, make commits ...

# Stack a dependent feature on top
repos stack feature-profile
# Now in ~/code/api-server-feature-profile, based on feature-auth

# ... implement profile feature ...

# When auth gets new commits, sync profile
cd ~/code/api-server-feature-profile
repos rebase
# profile is now rebased on latest auth

# After auth is merged, remove its worktree while preserving profile's fork point
repos cleanup

# Then sync profile
repos rebase
# Automatically detects auth is gone, rebases profile on main
```

**Benefits:**

- Work on dependent features without waiting for PR merges
- Keep child branches in sync with parent changes
- Automatically rebase children onto main after parent branches are merged

**Tips:**

- Create separate PRs for each branch in the stack
- Rebase after making changes to parent branches
- Use `repos cleanup` to remove merged stacked branches

## Troubleshooting

### "Repository not found" when running commands

Make sure you're inside a tracked repository or specify the repo name:

```bash
# Check tracked repos
repos list

# Specify repo explicitly
repos work feature-x my-repo
```

### "Cannot create worktree" errors

Check that:

1. The repository is cloned
2. No worktree exists for that branch already
3. The branch name is valid

```bash
# List existing worktrees
git -C /path/to/repo worktree list
```

### Worktree has uncommitted changes

`repos cleanup` and `repos clean` won't remove worktrees with uncommitted changes:

```bash
cd ~/code/my-repo-feature-x
git status  # Check what's uncommitted
git stash   # or commit changes
repos clean feature-x
```

### Config file location issues

If repos can't find your config:

```bash
# Check XDG_CONFIG_HOME
echo $XDG_CONFIG_HOME

# Config should be at:
ls ~/.config/repos/config.json
# or
ls $XDG_CONFIG_HOME/repos/config.json
```

### Shell function not working

After `repos init`, restart your shell:

```bash
exec $SHELL
# or
source ~/.zshrc  # for zsh
source ~/.bashrc # for bash
```

### Rebase conflicts

When `repos rebase` fails due to conflicts:

```bash
cd ~/code/my-repo-feature-x
git status           # See conflicting files
git rebase --abort   # Cancel and return to previous state
# or resolve conflicts manually
```

### Rebase conflicts

When `repos rebase` fails due to conflicts:

```bash
cd ~/code/my-repo-feature-x
git status           # See conflicting files

# Option 1: Resolve and continue
# Edit conflicting files to resolve
git add <resolved-files>
repos continue       # Complete the rebase (updates fork point)

# Option 2: Abort
git rebase --abort   # Cancel and return to previous state
```

**Important:** Always use `repos continue` instead of `git rebase --continue`. This ensures fork-point tracking and child rebases are handled correctly.

### Update check disabled

If auto-update isn't working:

```bash
# Check config
cat ~/.config/repos/config.json | grep updateBehavior

# Set to auto
# Edit config and change "updateBehavior": "auto"
```

---

## Command Quick Reference

| Command                                       | Description                                  |
| --------------------------------------------- | -------------------------------------------- |
| `repos list`                                  | List tracked repos and worktrees             |
| `repos add <url> [--bare]`                    | Clone and track a repository                 |
| `repos clone [name]`                          | Clone repos from config                      |
| `repos remove <name> [-d]`                    | Remove repo from tracking                    |
| `repos latest`                                | Pull all repos in parallel                   |
| `repos adopt`                                 | Add existing repos to config                 |
| `repos sync`                                  | Adopt + clone missing repos                  |
| `repos init [--print] [--force]`              | Set up shell for work command                |
| `repos work <branch> [repo] [--no-focus]`     | Create worktree for branch                   |
| `repos stack <branch> [--no-focus]`           | Create stacked worktree from current branch  |
| `repos restack [--only]`                      | Deprecated alias for `repos rebase`          |
| `repos continue`                              | Continue rebase after resolving conflicts    |
| `repos unstack`                               | Unstack branch onto default branch           |
| `repos squash [-m] [-f] [--dry-run]`          | Squash commits since base into one commit    |
| `repos clean <branch> [repo]` / `-i <index>`  | Remove a worktree (`--no-focus` supported)   |
| `repos rebase [branch] [repo]` / `-i <index>` | Update default or rebase branch and children |
| `repos cleanup [--dry-run]`                   | Remove merged/deleted worktrees              |
| `repos update`                                | Update CLI to latest version                 |
| `repos -v`                                    | Show version                                 |
| `work <branch>`                               | Create worktree and cd into it (shell fn)    |
| `work-clean [args...]`                        | Clean worktree and cd to parent (shell fn)   |
