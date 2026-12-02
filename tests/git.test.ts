import { describe, expect, test, beforeEach, afterEach } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  runGitCommand,
  getCurrentBranch,
  isGitRepo,
  findGitRepos,
  getRemoteUrl,
  cloneRepo,
  pullCurrentBranch,
  isBareRepo,
  getDefaultBranch,
  listWorktrees,
  createWorktree,
  createWorktreeFromBranch,
  removeWorktree,
  hasUncommittedChanges,
  fetchOrigin,
  rebaseOnBranch,
  rebaseOnRef,
  rebaseContinue,
  markRebaseOnly,
  shouldRebaseChildren,
  cloneBare,
  ensureRefspecConfig,
  localBranchExists,
} from '../src/git/index.ts';

import {
  anyString,
  arrayContaining,
  createTempDir,
  matchString,
} from './helpers.ts';

describe('runGitCommand', () => {
  test('runs git version successfully', async () => {
    expect(await runGitCommand(['--version'])).toEqual({
      stdout: matchString(/^git version \d+\.\d+\.\d+/),
      stderr: '',
      exitCode: 0,
    });
  });

  test('returns non-zero exit code for invalid command', async () => {
    const result = await runGitCommand(['invalid-command-that-does-not-exist']);
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toMatch(/not a git command/i);
  });
});

describe('isGitRepo', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-git');
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns true for a git repository', async () => {
    await runGitCommand(['init'], testDir);
    const result = await isGitRepo(testDir);
    expect(result).toBe(true);
  });

  test('returns false for a non-git directory', async () => {
    const result = await isGitRepo(testDir);
    expect(result).toBe(false);
  });

  test('returns false for non-existent directory', async () => {
    const result = await isGitRepo(join(root, 'does-not-exist'));
    expect(result).toBe(false);
  });
});

describe('getCurrentBranch', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-branch');
    await mkdir(testDir, { recursive: true });
    await runGitCommand(['init'], testDir);
    // Create initial commit so branch exists
    await Bun.write(join(testDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], testDir);
    await runGitCommand(['commit', '-m', 'initial'], testDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns current branch name', async () => {
    expect(await getCurrentBranch(testDir)).toSatisfy(
      (r: { success: boolean; data?: string }) =>
        r.success === true && (r.data === 'main' || r.data === 'master')
    );
  });

  test('returns branch name after checkout', async () => {
    await runGitCommand(['checkout', '-b', 'feature'], testDir);
    expect(await getCurrentBranch(testDir)).toEqual({
      success: true,
      data: 'feature',
    });
  });

  test('returns error for non-git directory', async () => {
    expect(await getCurrentBranch(root)).toEqual({
      success: false,
      error: matchString(/fatal|not a git repository/i),
    });
  });
});

describe('findGitRepos', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-find');
    await mkdir(testDir, { recursive: true });
    // Create two git repos and one regular directory
    await mkdir(join(testDir, 'repo1'), { recursive: true });
    await mkdir(join(testDir, 'repo2'), { recursive: true });
    await mkdir(join(testDir, 'not-a-repo'), { recursive: true });

    await runGitCommand(['init'], join(testDir, 'repo1'));
    await runGitCommand(['init'], join(testDir, 'repo2'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('finds all git repos in directory', async () => {
    const repos = await findGitRepos(testDir);
    expect(repos.sort()).toEqual(['repo1', 'repo2']);
  });

  test('does not include non-git directories', async () => {
    const repos = await findGitRepos(testDir);
    expect(repos.sort()).toEqual(['repo1', 'repo2']);
  });

  test('returns empty array for directory with no repos', async () => {
    await mkdir(join(testDir, 'empty'), { recursive: true });
    expect(await findGitRepos(join(testDir, 'empty'))).toEqual([]);
  });

  test('finds bare repos in directory', async () => {
    const bareDir = join(testDir, 'bare.git');
    await runGitCommand(['init', '--bare', bareDir]);
    const repos = await findGitRepos(testDir);
    expect(repos.sort()).toEqual(['bare.git', 'repo1', 'repo2']);
  });

  test('finds both bare and regular repos', async () => {
    const bareDir = join(testDir, 'project.git');
    await runGitCommand(['init', '--bare', bareDir]);
    const repos = await findGitRepos(testDir);
    expect(repos.sort()).toEqual(['project.git', 'repo1', 'repo2']);
  });
});

describe('getRemoteUrl', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-remote');
    await mkdir(testDir, { recursive: true });
    await runGitCommand(['init'], testDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns remote URL when set', async () => {
    await runGitCommand(
      ['remote', 'add', 'origin', 'git@github.com:user/repo.git'],
      testDir
    );
    expect(await getRemoteUrl(testDir)).toEqual({
      success: true,
      data: 'git@github.com:user/repo.git',
    });
  });

  test('returns error when no remote', async () => {
    expect(await getRemoteUrl(testDir)).toEqual({
      success: false,
      error: 'No remote origin found',
    });
  });
});

describe('cloneRepo', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-clone');
    sourceDir = join(root, 'repos-test-clone-source');
    await mkdir(testDir, { recursive: true });
    // Create a source repo to clone from
    await mkdir(sourceDir, { recursive: true });
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('clones a repository successfully', async () => {
    const targetDir = join(testDir, 'cloned');
    const result = await cloneRepo(sourceDir, targetDir);
    expect(result).toSatisfy(
      (r: { success: boolean; data?: { branch: string } }) =>
        r.success === true &&
        (r.data?.branch === 'main' || r.data?.branch === 'master')
    );
    expect(await isGitRepo(targetDir)).toBe(true);
  });

  test('returns error when target already exists', async () => {
    const targetDir = join(testDir, 'existing');
    await mkdir(targetDir, { recursive: true });
    await Bun.write(join(targetDir, 'file.txt'), 'exists');

    expect(await cloneRepo(sourceDir, targetDir)).toEqual({
      success: false,
      error: 'Target directory already exists and is not empty',
    });
  });
});

describe('pullCurrentBranch', () => {
  let root: string;
  let testDir: string;
  let remoteDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-pull');
    remoteDir = join(root, 'repos-test-pull-remote');
    // Create a "remote" repo
    await mkdir(remoteDir, { recursive: true });
    await runGitCommand(['init', '--bare'], remoteDir);

    // Clone it to create local repo
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('pulls successfully when up to date', async () => {
    // Clone the bare repo
    const localDir = join(testDir, 'local');
    await runGitCommand(['clone', remoteDir, localDir]);

    // Create initial commit and push
    await Bun.write(join(localDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], localDir);
    await runGitCommand(['commit', '-m', 'initial'], localDir);
    await runGitCommand(['push', '-u', 'origin', 'HEAD'], localDir);

    expect(await pullCurrentBranch(localDir)).toEqual({
      success: true,
      data: { updated: false },
    });
  });

  test('returns error for non-git directory', async () => {
    expect(await pullCurrentBranch(testDir)).toEqual({
      success: false,
      error: matchString(/fatal|not a git repository/i),
    });
  });
});

describe('isBareRepo', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-bare');
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns true for bare repository', async () => {
    const bareDir = join(testDir, 'bare.git');
    await runGitCommand(['init', '--bare', bareDir]);
    expect(await isBareRepo(bareDir)).toBe(true);
  });

  test('returns false for non-bare repository', async () => {
    const repoDir = join(testDir, 'repo');
    await mkdir(repoDir, { recursive: true });
    await runGitCommand(['init'], repoDir);
    expect(await isBareRepo(repoDir)).toBe(false);
  });

  test('returns false for non-git directory', async () => {
    expect(await isBareRepo(testDir)).toBe(false);
  });
});

describe('getDefaultBranch', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-default-branch');
    await mkdir(testDir, { recursive: true });
    await runGitCommand(['init'], testDir);
    await Bun.write(join(testDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], testDir);
    await runGitCommand(['commit', '-m', 'initial'], testDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns default branch from local HEAD', async () => {
    const result = await getDefaultBranch(testDir);
    expect(result).toSatisfy(
      (r: { success: boolean; data?: string }) =>
        r.success === true && (r.data === 'main' || r.data === 'master')
    );
  });
});

describe('hasUncommittedChanges', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-changes');
    await mkdir(testDir, { recursive: true });
    await runGitCommand(['init'], testDir);
    await Bun.write(join(testDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], testDir);
    await runGitCommand(['commit', '-m', 'initial'], testDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns false when working tree is clean', async () => {
    expect(await hasUncommittedChanges(testDir)).toEqual({
      success: true,
      data: false,
    });
  });

  test('returns true when there are uncommitted changes', async () => {
    await Bun.write(join(testDir, 'new-file.txt'), 'new content');
    expect(await hasUncommittedChanges(testDir)).toEqual({
      success: true,
      data: true,
    });
  });

  test('returns true when there are staged changes', async () => {
    await Bun.write(join(testDir, 'staged.txt'), 'staged');
    await runGitCommand(['add', 'staged.txt'], testDir);
    expect(await hasUncommittedChanges(testDir)).toEqual({
      success: true,
      data: true,
    });
  });
});

describe('cloneBare', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-clone-bare');
    sourceDir = join(root, 'repos-test-clone-bare-source');
    await mkdir(testDir, { recursive: true });
    await mkdir(sourceDir, { recursive: true });
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('clones a repository as bare', async () => {
    const targetDir = join(testDir, 'cloned.git');
    const result = await cloneBare(sourceDir, targetDir);
    expect(result).toEqual({ success: true, data: undefined });
    expect(await isBareRepo(targetDir)).toBe(true);
  });

  test('returns error when target already exists', async () => {
    const targetDir = join(testDir, 'existing');
    await mkdir(targetDir, { recursive: true });
    await Bun.write(join(targetDir, 'file.txt'), 'exists');

    expect(await cloneBare(sourceDir, targetDir)).toEqual({
      success: false,
      error: 'Target directory already exists and is not empty',
    });
  });
});

describe('listWorktrees', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-worktrees');
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('lists worktrees for a regular repo', async () => {
    const repoDir = join(testDir, 'repo');
    await mkdir(repoDir, { recursive: true });
    await runGitCommand(['init'], repoDir);
    await Bun.write(join(repoDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], repoDir);
    await runGitCommand(['commit', '-m', 'initial'], repoDir);

    const result = await listWorktrees(repoDir);
    // On macOS, /tmp is symlinked to /private/tmp, so check end of path
    expect(result).toEqual({
      success: true,
      data: [
        {
          path: matchString(/repos-test-worktrees\/repo$/),
          branch: anyString(),
          isMain: true,
        },
      ],
    });
  });

  test('lists worktrees for a bare repo with worktree', async () => {
    // Create source repo
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);

    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);

    // Add a worktree
    const worktreeDir = join(testDir, 'worktree-feature');
    await runGitCommand(
      ['worktree', 'add', '-b', 'feature', worktreeDir],
      bareDir
    );

    const result = await listWorktrees(bareDir);
    // On macOS, /tmp is symlinked to /private/tmp, so check end of path
    expect(result).toEqual({
      success: true,
      data: arrayContaining([
        {
          path: anyString(),
          branch: anyString(),
          isMain: true,
        },
        {
          path: matchString(/repos-test-worktrees\/worktree-feature$/),
          branch: 'feature',
          isMain: false,
        },
      ]),
    });
  });
});

describe('createWorktree and removeWorktree', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-worktree-ops');
    sourceDir = join(root, 'repos-test-worktree-ops-source');
    await mkdir(testDir, { recursive: true });
    // Create source repo
    await mkdir(sourceDir, { recursive: true });
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('creates and removes a worktree', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);

    // Ensure refspec is configured (normally done by command layer)
    await ensureRefspecConfig(bareDir);

    // Create worktree
    const worktreeDir = join(testDir, 'worktree-test');
    const createResult = await createWorktree(
      bareDir,
      worktreeDir,
      'test-branch'
    );
    expect(createResult).toEqual({ success: true, data: undefined });

    // Verify worktree exists
    expect(await isGitRepo(worktreeDir)).toBe(true);
    const branchResult = await getCurrentBranch(worktreeDir);
    expect(branchResult).toEqual({ success: true, data: 'test-branch' });

    // Remove worktree
    const removeResult = await removeWorktree(bareDir, worktreeDir);
    expect(removeResult).toEqual({ success: true, data: undefined });

    // Verify worktree is gone
    expect(await isGitRepo(worktreeDir)).toBe(false);
  });

  test('removes a worktree that contains gitignored files', async () => {
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    const worktreeDir = join(testDir, 'worktree-ignored');
    await createWorktree(bareDir, worktreeDir, 'feature');

    // Commit a .gitignore that ignores build/, then drop a build artifact.
    // Ignored files are not reported by `git status --porcelain` so they
    // pass cleanliness checks but block `git worktree remove`'s rmdir
    // with "Directory not empty".
    await Bun.write(join(worktreeDir, '.gitignore'), 'build/\n');
    await runGitCommand(['add', '.gitignore'], worktreeDir);
    await runGitCommand(['commit', '-m', 'add gitignore'], worktreeDir);
    await mkdir(join(worktreeDir, 'build'), { recursive: true });
    await Bun.write(join(worktreeDir, 'build', 'artifact.txt'), 'output');

    const result = await removeWorktree(bareDir, worktreeDir);

    expect(result).toEqual({ success: true, data: undefined });
    expect(existsSync(worktreeDir)).toBe(false);
    const list = await listWorktrees(bareDir);
    expect(
      list.success && list.data.some((wt) => wt.path === worktreeDir)
    ).toBe(false);
  });

  test('refuses to remove a worktree with a paused rebase', async () => {
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Resolve the source's default branch (CI may default to "master",
    // local dev to "main") so the rebase target is portable.
    const defaultBranchResult = await getDefaultBranch(bareDir);
    expect(defaultBranchResult.success).toBe(true);
    const defaultBranch = defaultBranchResult.success
      ? defaultBranchResult.data
      : 'main';

    // Worktree on a feature branch with a conflicting commit
    const worktreeDir = join(testDir, 'worktree-rebase');
    await createWorktree(bareDir, worktreeDir, 'feature');
    await Bun.write(join(worktreeDir, 'conflict.txt'), 'feature version');
    await runGitCommand(['add', 'conflict.txt'], worktreeDir);
    await runGitCommand(['commit', '-m', 'feature change'], worktreeDir);

    // Make a conflicting commit on the source's default branch and fetch it.
    await Bun.write(join(sourceDir, 'conflict.txt'), 'main version');
    await runGitCommand(['add', 'conflict.txt'], sourceDir);
    await runGitCommand(['commit', '-m', 'main change'], sourceDir);
    await runGitCommand(['fetch', 'origin'], bareDir);

    // Start a rebase that conflicts and pauses.
    const rebaseResult = await runGitCommand(
      ['rebase', `origin/${defaultBranch}`],
      worktreeDir
    );
    expect(rebaseResult.exitCode).not.toBe(0);

    // Resolve and stage the conflict so `git status --porcelain` is clean.
    // The rebase remains paused (not continued), which is the case
    // `hasUncommittedChanges` doesn't catch.
    await runGitCommand(['checkout', '--theirs', 'conflict.txt'], worktreeDir);
    await runGitCommand(['add', 'conflict.txt'], worktreeDir);

    // Sanity-check the test setup: rebase state should exist on disk.
    const gitDirResult = await runGitCommand(
      ['rev-parse', '--absolute-git-dir'],
      worktreeDir
    );
    expect(gitDirResult.exitCode).toBe(0);
    const gitDir = gitDirResult.stdout.trim();
    const rebaseStateExists =
      existsSync(join(gitDir, 'rebase-merge')) ||
      existsSync(join(gitDir, 'rebase-apply'));
    expect(rebaseStateExists).toBe(true);

    const result = await removeWorktree(bareDir, worktreeDir);

    expect(result.success).toBe(false);
    expect(existsSync(worktreeDir)).toBe(true);

    await runGitCommand(['rebase', '--abort'], worktreeDir);
  });

  test('refuses to remove a locked worktree', async () => {
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    const worktreeDir = join(testDir, 'worktree-locked');
    await createWorktree(bareDir, worktreeDir, 'feature');
    await runGitCommand(['worktree', 'lock', worktreeDir], bareDir);

    const result = await removeWorktree(bareDir, worktreeDir);

    expect(result.success).toBe(false);
    expect(existsSync(worktreeDir)).toBe(true);

    await runGitCommand(['worktree', 'unlock', worktreeDir], bareDir);
  });

  test('force-removes a worktree with uncommitted changes', async () => {
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    const worktreeDir = join(testDir, 'worktree-dirty');
    await createWorktree(bareDir, worktreeDir, 'feature');
    await Bun.write(join(worktreeDir, 'dirty.txt'), 'unsaved');

    // Without force, git refuses dirty worktrees.
    const refuseResult = await removeWorktree(bareDir, worktreeDir);
    expect(refuseResult.success).toBe(false);
    expect(existsSync(worktreeDir)).toBe(true);

    // With force, git removes anyway. This is what `cleanup` and `remove`
    // use after their own merged/intentional-delete checks.
    const forceResult = await removeWorktree(bareDir, worktreeDir, {
      force: true,
    });
    expect(forceResult).toEqual({ success: true, data: undefined });
    expect(existsSync(worktreeDir)).toBe(false);
  });

  test('new branch worktree does not track origin/main', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);

    // Ensure refspec is configured
    await ensureRefspecConfig(bareDir);

    // Create worktree for a branch that doesn't exist on remote
    const worktreeDir = join(testDir, 'worktree-new-branch');
    const createResult = await createWorktree(
      bareDir,
      worktreeDir,
      'new-feature-branch'
    );
    expect(createResult).toEqual({ success: true, data: undefined });

    // Verify the branch has no upstream tracking
    const trackingResult = await runGitCommand(
      ['config', 'branch.new-feature-branch.remote'],
      worktreeDir
    );
    // Should fail or return empty - no tracking configured
    expect(trackingResult.exitCode).not.toBe(0);
  });
});

describe('fetchOrigin', () => {
  let root: string;
  let testDir: string;
  let remoteDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-fetch');
    remoteDir = join(root, 'repos-test-fetch-remote');
    // Create a "remote" repo
    await mkdir(remoteDir, { recursive: true });
    await runGitCommand(['init', '--bare'], remoteDir);

    // Create local clone
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('fetches from origin successfully', async () => {
    const localDir = join(testDir, 'local');
    await runGitCommand(['clone', remoteDir, localDir]);

    // Create initial commit and push
    await Bun.write(join(localDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], localDir);
    await runGitCommand(['commit', '-m', 'initial'], localDir);
    await runGitCommand(['push', '-u', 'origin', 'HEAD'], localDir);

    const result = await fetchOrigin(localDir);
    expect(result).toEqual({ success: true, data: undefined });
  });
});

describe('rebaseOnBranch', () => {
  let root: string;
  let testDir: string;
  let remoteDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-rebase');
    remoteDir = join(root, 'repos-test-rebase-remote');
    // Create a "remote" repo
    await mkdir(remoteDir, { recursive: true });
    await runGitCommand(['init', '--bare'], remoteDir);

    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('rebases branch on target successfully', async () => {
    const localDir = join(testDir, 'local');
    await runGitCommand(['clone', remoteDir, localDir]);

    // Create initial commit on main and push
    await Bun.write(join(localDir, 'test.txt'), 'initial');
    await runGitCommand(['add', '.'], localDir);
    await runGitCommand(['commit', '-m', 'initial'], localDir);
    await runGitCommand(['push', '-u', 'origin', 'HEAD'], localDir);

    // Set origin/HEAD so getDefaultBranch works after cloning empty repos
    await runGitCommand(['remote', 'set-head', 'origin', '--auto'], localDir);

    // Create feature branch with a commit
    await runGitCommand(['checkout', '-b', 'feature'], localDir);
    await Bun.write(join(localDir, 'feature.txt'), 'feature');
    await runGitCommand(['add', '.'], localDir);
    await runGitCommand(['commit', '-m', 'feature'], localDir);

    // Fetch to have origin/main or origin/master available
    await fetchOrigin(localDir);

    // Get the default branch name
    const defaultBranchResult = await getDefaultBranch(localDir);
    if (!defaultBranchResult.success) {
      throw new Error('Could not get default branch');
    }

    const result = await rebaseOnBranch(localDir, defaultBranchResult.data);
    expect(result).toEqual({ success: true, data: undefined });
  });
});

describe('localBranchExists', () => {
  let root: string;
  let testDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-local-branch-exists');
    await mkdir(testDir, { recursive: true });
    await runGitCommand(['init'], testDir);
    await Bun.write(join(testDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], testDir);
    await runGitCommand(['commit', '-m', 'initial'], testDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('returns true for existing branch', async () => {
    await runGitCommand(['checkout', '-b', 'feature-branch'], testDir);
    expect(await localBranchExists(testDir, 'feature-branch')).toBe(true);
  });

  test('returns false for non-existing branch', async () => {
    expect(await localBranchExists(testDir, 'nonexistent-branch')).toBe(false);
  });
});

describe('createWorktree with existing local branch', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-worktree-existing-branch');
    sourceDir = join(root, 'repos-test-worktree-existing-branch-source');
    await mkdir(testDir, { recursive: true });
    // Create source repo
    await mkdir(sourceDir, { recursive: true });
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'test.txt'), 'test');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('creates worktree for branch that already exists locally', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create a branch via worktree first
    const tempWorktreeDir = join(testDir, 'temp-worktree');
    await createWorktree(bareDir, tempWorktreeDir, 'existing-branch');

    // Remove the worktree but keep the branch
    await removeWorktree(bareDir, tempWorktreeDir);

    // Verify branch exists locally
    expect(await localBranchExists(bareDir, 'existing-branch')).toBe(true);

    // Now try to create a worktree for the same branch - this should succeed
    const worktreeDir = join(testDir, 'worktree-existing');
    const createResult = await createWorktree(
      bareDir,
      worktreeDir,
      'existing-branch'
    );
    expect(createResult).toEqual({ success: true, data: undefined });

    // Verify worktree exists and is on correct branch
    expect(await isGitRepo(worktreeDir)).toBe(true);
    const branchResult = await getCurrentBranch(worktreeDir);
    expect(branchResult).toEqual({ success: true, data: 'existing-branch' });
  });
});

describe('createWorktreeFromBranch', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-worktree-from-branch');
    sourceDir = join(root, 'repos-test-source-from-branch');
    await mkdir(testDir, { recursive: true });
    await mkdir(sourceDir, { recursive: true });

    // Create a source repo with commits
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'file.txt'), 'initial');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('creates worktree based on parent branch', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');

    // Add a commit to parent branch
    await Bun.write(join(parentWorktreeDir, 'parent.txt'), 'parent content');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(['commit', '-m', 'parent commit'], parentWorktreeDir);

    // Create child worktree from parent branch
    const childWorktreeDir = join(testDir, 'child-worktree');
    const result = await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'child-branch',
      'parent-branch'
    );

    expect(result).toEqual({ success: true, data: undefined });

    // Verify child worktree exists and is on correct branch
    expect(await isGitRepo(childWorktreeDir)).toBe(true);
    expect(await getCurrentBranch(childWorktreeDir)).toEqual({
      success: true,
      data: 'child-branch',
    });

    // Verify child has parent's commit
    const logResult = await runGitCommand(
      ['log', '--oneline', '-1'],
      childWorktreeDir
    );
    expect(logResult.stdout).toContain('parent commit');
  });

  test('fails when new branch already exists locally', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');

    // Create an existing branch
    const existingWorktreeDir = join(testDir, 'existing-worktree');
    await createWorktree(bareDir, existingWorktreeDir, 'existing-branch');

    // Try to create worktree with existing branch name
    const childWorktreeDir = join(testDir, 'child-worktree');
    const result = await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'existing-branch',
      'parent-branch'
    );

    expect(result).toEqual({
      success: false,
      error: 'Branch "existing-branch" already exists locally',
    });
  });
});

describe('rebaseOnRef', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-rebase-ref');
    sourceDir = join(root, 'repos-test-source-rebase-ref');
    await mkdir(testDir, { recursive: true });
    await mkdir(sourceDir, { recursive: true });

    // Create a source repo with commits
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'file.txt'), 'initial');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('rebases on local branch ref', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree and add commit
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');
    await Bun.write(join(parentWorktreeDir, 'parent.txt'), 'parent content');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(['commit', '-m', 'parent commit'], parentWorktreeDir);

    // Create child worktree from parent
    const childWorktreeDir = join(testDir, 'child-worktree');
    await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'child-branch',
      'parent-branch'
    );

    // Add commit to child
    await Bun.write(join(childWorktreeDir, 'child.txt'), 'child content');
    await runGitCommand(['add', '.'], childWorktreeDir);
    await runGitCommand(['commit', '-m', 'child commit'], childWorktreeDir);

    // Add another commit to parent
    await Bun.write(join(parentWorktreeDir, 'parent2.txt'), 'parent2 content');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(['commit', '-m', 'parent commit 2'], parentWorktreeDir);

    // Rebase child on parent branch (local ref)
    const result = await rebaseOnRef(childWorktreeDir, 'parent-branch');
    expect(result).toEqual({ success: true, data: undefined });

    // Verify child now has parent's second commit
    const logResult = await runGitCommand(
      ['log', '--oneline'],
      childWorktreeDir
    );
    expect(logResult.stdout).toContain('parent commit 2');
    expect(logResult.stdout).toContain('child commit');
  });

  test('returns conflict error and does not abort when conflicts occur', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree and modify file.txt
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');
    await Bun.write(join(parentWorktreeDir, 'file.txt'), 'parent content');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(
      ['commit', '-m', 'parent changes file'],
      parentWorktreeDir
    );

    // Create child worktree from parent (same starting point)
    const childWorktreeDir = join(testDir, 'child-worktree');
    await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'child-branch',
      'parent-branch'
    );

    // Reset child to before parent's change, then make conflicting change
    await runGitCommand(['reset', '--hard', 'HEAD~1'], childWorktreeDir);
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'child content');
    await runGitCommand(['add', '.'], childWorktreeDir);
    await runGitCommand(
      ['commit', '-m', 'child changes file'],
      childWorktreeDir
    );

    // Attempt to rebase child on parent - should conflict
    const result = await rebaseOnRef(childWorktreeDir, 'parent-branch');

    // Should return failure with conflict message
    expect(result).toEqual({
      success: false,
      error:
        'Rebase paused due to conflicts.\n\n' +
        'To resolve:\n' +
        '  1. Fix conflicts in the affected files\n' +
        '  2. Stage resolved files: git add <file>\n' +
        '  3. Continue rebase: repos continue\n\n' +
        'To abort: git rebase --abort',
    });

    // Verify rebase is NOT aborted - git status should show rebase in progress
    const statusResult = await runGitCommand(['status'], childWorktreeDir);
    expect(statusResult.stdout).toContain('rebase in progress');

    // Clean up: abort the rebase so afterEach can delete the directory
    await runGitCommand(['rebase', '--abort'], childWorktreeDir);
  });
});

describe('rebaseContinue', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;
  let originalGitEditor: string | undefined;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-rebase-continue');
    sourceDir = join(root, 'repos-test-source-rebase-continue');
    await mkdir(testDir, { recursive: true });
    await mkdir(sourceDir, { recursive: true });

    // Save and set GIT_EDITOR=true to prevent editor from blocking tests
    originalGitEditor = process.env.GIT_EDITOR;
    process.env.GIT_EDITOR = 'true';

    // Create a source repo with initial commit
    await runGitCommand(['init'], sourceDir);
    await Bun.write(join(sourceDir, 'file.txt'), 'initial');
    await runGitCommand(['add', '.'], sourceDir);
    await runGitCommand(['commit', '-m', 'initial'], sourceDir);
  });

  afterEach(async () => {
    // Restore GIT_EDITOR
    if (originalGitEditor === undefined) {
      delete process.env.GIT_EDITOR;
    } else {
      process.env.GIT_EDITOR = originalGitEditor;
    }

    await rm(root, { recursive: true, force: true });
  });

  test('succeeds after conflict resolution with GIT_EDITOR=true', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree and modify file.txt
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');
    await Bun.write(join(parentWorktreeDir, 'file.txt'), 'parent content');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(
      ['commit', '-m', 'parent changes file'],
      parentWorktreeDir
    );

    // Create child worktree from parent
    const childWorktreeDir = join(testDir, 'child-worktree');
    await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'child-branch',
      'parent-branch'
    );

    // Reset child to before parent's change, then make conflicting change
    await runGitCommand(['reset', '--hard', 'HEAD~1'], childWorktreeDir);
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'child content');
    await runGitCommand(['add', '.'], childWorktreeDir);
    await runGitCommand(
      ['commit', '-m', 'child changes file'],
      childWorktreeDir
    );

    // Attempt to rebase child on parent - should conflict
    const rebaseResult = await rebaseOnRef(childWorktreeDir, 'parent-branch');
    expect(rebaseResult.success).toBe(false);
    expect(await markRebaseOnly(childWorktreeDir)).toEqual({
      success: true,
      data: undefined,
    });
    expect(await shouldRebaseChildren(childWorktreeDir)).toBe(false);

    // Resolve the conflict by accepting child's version
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'resolved content');
    await runGitCommand(['add', 'file.txt'], childWorktreeDir);

    // Continue the rebase - this would have frozen before the fix
    // because git opens an editor for the commit message
    const result = await rebaseContinue(childWorktreeDir);
    expect(result).toEqual({ success: true, data: undefined });
    expect(await shouldRebaseChildren(childWorktreeDir)).toBe(true);

    // Verify rebase completed - log should contain both commits
    const logResult = await runGitCommand(
      ['log', '--oneline'],
      childWorktreeDir
    );
    expect(logResult.stdout).toContain('parent changes file');
    expect(logResult.stdout).toContain('child changes file');
  });

  test('returns conflict error when new conflicts arise during continue', async () => {
    // Clone as bare
    const bareDir = join(testDir, 'bare.git');
    await cloneBare(sourceDir, bareDir);
    await ensureRefspecConfig(bareDir);

    // Create parent branch worktree with two commits modifying file.txt
    const parentWorktreeDir = join(testDir, 'parent-worktree');
    await createWorktree(bareDir, parentWorktreeDir, 'parent-branch');
    await Bun.write(join(parentWorktreeDir, 'file.txt'), 'parent v1');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(['commit', '-m', 'parent commit 1'], parentWorktreeDir);
    await Bun.write(join(parentWorktreeDir, 'file.txt'), 'parent v2');
    await runGitCommand(['add', '.'], parentWorktreeDir);
    await runGitCommand(['commit', '-m', 'parent commit 2'], parentWorktreeDir);

    // Create child worktree from parent (at parent commit 2)
    const childWorktreeDir = join(testDir, 'child-worktree');
    await createWorktreeFromBranch(
      bareDir,
      childWorktreeDir,
      'child-branch',
      'parent-branch'
    );

    // Reset child to before both parent commits, then make two conflicting commits
    await runGitCommand(['reset', '--hard', 'HEAD~2'], childWorktreeDir);
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'child v1');
    await runGitCommand(['add', '.'], childWorktreeDir);
    await runGitCommand(['commit', '-m', 'child commit 1'], childWorktreeDir);
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'child v2');
    await runGitCommand(['add', '.'], childWorktreeDir);
    await runGitCommand(['commit', '-m', 'child commit 2'], childWorktreeDir);

    // Exercise marker cleanup with Git's alternate rebase state directory.
    await runGitCommand(
      ['config', 'rebase.backend', 'apply'],
      childWorktreeDir
    );

    // Attempt to rebase child on parent - should conflict on first commit
    const rebaseResult = await rebaseOnRef(childWorktreeDir, 'parent-branch');
    expect(rebaseResult.success).toBe(false);
    expect(await markRebaseOnly(childWorktreeDir)).toEqual({
      success: true,
      data: undefined,
    });

    // Resolve first conflict
    await Bun.write(join(childWorktreeDir, 'file.txt'), 'resolved v1');
    await runGitCommand(['add', 'file.txt'], childWorktreeDir);

    // Continue - should hit second conflict
    const result = await rebaseContinue(childWorktreeDir);
    expect(result).toEqual({
      success: false,
      error:
        'Rebase paused due to conflicts.\n\n' +
        'To resolve:\n' +
        '  1. Fix conflicts in the affected files\n' +
        '  2. Stage resolved files: git add <file>\n' +
        '  3. Continue rebase: repos continue\n\n' +
        'To abort: git rebase --abort',
    });

    expect(await shouldRebaseChildren(childWorktreeDir)).toBe(false);

    // Aborting removes Git's rebase state and the repos marker with it.
    await runGitCommand(['rebase', '--abort'], childWorktreeDir);
    expect(await shouldRebaseChildren(childWorktreeDir)).toBe(true);
  });
});
