import { describe, expect, test, beforeEach, afterEach } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  extractRepoName,
  getConfigPath,
  readConfig,
  writeConfig,
  addRepoToConfig,
  removeRepoFromConfig,
  findRepo,
  updateRepoInConfig,
  resolveRepoFromCwd,
} from '../src/config.ts';
import {
  getChildBranches,
  getParentBranch,
} from '../src/branch-stack/index.ts';
import {
  addStackEntry,
  removeStackEntry,
} from '../src/branch-stack/topology.ts';
import type { ReposConfig, RepoEntry } from '../src/types.ts';
import { createTempDir, createTestRepo, objectContaining } from './helpers.ts';
import { runGitCommand } from '../src/git/index.ts';
import { mockProcessExit, type MockExit } from './utils.ts';

describe('getConfigPath', () => {
  const originalXdgConfigHome = process.env.XDG_CONFIG_HOME;

  afterEach(() => {
    if (originalXdgConfigHome === undefined) {
      delete process.env.XDG_CONFIG_HOME;
    } else {
      process.env.XDG_CONFIG_HOME = originalXdgConfigHome;
    }
  });

  test('uses XDG_CONFIG_HOME when set', () => {
    process.env.XDG_CONFIG_HOME = '/custom/config';
    expect(getConfigPath()).toBe('/custom/config/repos/config.json');
  });

  test('falls back to ~/.config when XDG_CONFIG_HOME not set', () => {
    delete process.env.XDG_CONFIG_HOME;
    expect(getConfigPath()).toBe(
      join(homedir(), '.config', 'repos', 'config.json')
    );
  });
});

describe('extractRepoName', () => {
  test('extracts name from SSH URL with .git suffix', () => {
    expect(extractRepoName('git@github.com:user/my-repo.git')).toEqual({
      success: true,
      data: 'my-repo',
    });
  });

  test('extracts name from SSH URL without .git suffix', () => {
    expect(extractRepoName('git@github.com:user/my-repo')).toEqual({
      success: true,
      data: 'my-repo',
    });
  });

  test('extracts name from HTTPS URL with .git suffix', () => {
    expect(extractRepoName('https://github.com/user/my-repo.git')).toEqual({
      success: true,
      data: 'my-repo',
    });
  });

  test('extracts name from HTTPS URL without .git suffix', () => {
    expect(extractRepoName('https://github.com/user/my-repo')).toEqual({
      success: true,
      data: 'my-repo',
    });
  });

  test('extracts name from GitLab SSH URL', () => {
    expect(
      extractRepoName('git@gitlab.com:group/subgroup/project.git')
    ).toEqual({
      success: true,
      data: 'project',
    });
  });

  test('extracts name from self-hosted git URL', () => {
    expect(extractRepoName('git@git.company.com:team/service.git')).toEqual({
      success: true,
      data: 'service',
    });
  });

  test('returns error for empty URL', () => {
    expect(extractRepoName('')).toEqual({
      success: false,
      error: 'URL is empty',
    });
  });

  test('returns error for URL without repo name', () => {
    expect(extractRepoName('https://github.com/')).toEqual({
      success: false,
      error: 'Could not extract repo name from URL',
    });
  });
});

describe('resolveRepoFromCwd', () => {
  let testDir: string;
  let configPath: string;
  let repoDir: string;
  let nestedDir: string;
  let originalCwd: string;
  let exit: MockExit | undefined;

  beforeEach(async () => {
    originalCwd = process.cwd();
    testDir = await createTempDir();
    configPath = join(testDir, 'config.json');
    repoDir = join(testDir, 'repo');
    nestedDir = join(repoDir, 'src', 'commands');
    await createTestRepo(repoDir);
    await mkdir(nestedDir, { recursive: true });
    await runGitCommand(
      ['remote', 'add', 'origin', 'git@github.com:user/repo.git'],
      repoDir
    );
    await writeConfig(configPath, { repos: [] });
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    exit?.mockRestore();
    exit = undefined;
    await rm(testDir, { recursive: true, force: true });
  });

  test('auto-adopts the current git repo from a nested directory', async () => {
    process.chdir(nestedDir);

    const config = await readConfig(configPath);
    expect(config).toEqual({ success: true, data: { repos: [] } });
    if (!config.success) throw new Error('config read failed');

    const result = await resolveRepoFromCwd(configPath, config.data);
    const repo = {
      name: 'repo',
      url: 'git@github.com:user/repo.git',
      path: realpathSync(repoDir),
    };

    expect(result).toEqual({
      repo,
      config: { repos: [repo] },
    });
    expect(await readConfig(configPath)).toEqual({
      success: true,
      data: {
        repos: [repo],
      },
    });
  });

  test('fails when auto-adopted repo name is already tracked elsewhere', async () => {
    exit = mockProcessExit();
    process.chdir(nestedDir);
    await writeConfig(configPath, {
      repos: [
        {
          name: 'repo',
          url: 'git@github.com:user/other.git',
          path: '/tmp/other/repo',
        },
      ],
    });

    const config = await readConfig(configPath);
    expect(config).toEqual({
      success: true,
      data: {
        repos: [
          {
            name: 'repo',
            url: 'git@github.com:user/other.git',
            path: '/tmp/other/repo',
          },
        ],
      },
    });
    if (!config.success) throw new Error('config read failed');

    await expect(resolveRepoFromCwd(configPath, config.data)).rejects.toThrow(
      'process.exit(1)'
    );
  });

  test('fails when current git repo has no origin remote', async () => {
    exit = mockProcessExit();
    process.chdir(nestedDir);
    await runGitCommand(['remote', 'remove', 'origin'], repoDir);

    const config = await readConfig(configPath);
    expect(config).toEqual({ success: true, data: { repos: [] } });
    if (!config.success) throw new Error('config read failed');

    await expect(resolveRepoFromCwd(configPath, config.data)).rejects.toThrow(
      'process.exit(1)'
    );
  });

  test('fails when cwd is not inside a git repo', async () => {
    exit = mockProcessExit();
    process.chdir(testDir);

    const config = await readConfig(configPath);
    expect(config).toEqual({ success: true, data: { repos: [] } });
    if (!config.success) throw new Error('config read failed');

    await expect(resolveRepoFromCwd(configPath, config.data)).rejects.toThrow(
      'process.exit(1)'
    );
  });

  test('fails when cwd is inside an untracked linked worktree', async () => {
    exit = mockProcessExit();
    const worktreeDir = join(testDir, 'repo-feature');
    await runGitCommand(
      ['worktree', 'add', '-b', 'feature', worktreeDir],
      repoDir
    );
    process.chdir(worktreeDir);

    const config = await readConfig(configPath);
    expect(config).toEqual({ success: true, data: { repos: [] } });
    if (!config.success) throw new Error('config read failed');

    await expect(resolveRepoFromCwd(configPath, config.data)).rejects.toThrow(
      'process.exit(1)'
    );
  });
});

describe('config manipulation functions', () => {
  const sampleRepo = {
    name: 'test-repo',
    url: 'git@github.com:user/test-repo.git',
    path: '/home/user/code/test-repo',
  } satisfies RepoEntry;

  describe('addRepoToConfig', () => {
    test('adds repo to empty config', () => {
      const emptyConfig = { repos: [] } satisfies ReposConfig;
      expect(addRepoToConfig(emptyConfig, sampleRepo)).toEqual({
        repos: [sampleRepo],
      });
    });

    test('adds repo to existing config', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      const newRepo = {
        name: 'another-repo',
        url: 'git@github.com:user/another-repo.git',
        path: '/home/user/code/another-repo',
      } satisfies RepoEntry;
      expect(addRepoToConfig(configWithRepo, newRepo)).toEqual({
        repos: [sampleRepo, newRepo],
      });
    });

    test('does not mutate original config', () => {
      const emptyConfig = { repos: [] } satisfies ReposConfig;
      addRepoToConfig(emptyConfig, sampleRepo);
      expect(emptyConfig).toEqual({ repos: [] });
    });
  });

  describe('removeRepoFromConfig', () => {
    test('removes repo by name', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      expect(removeRepoFromConfig(configWithRepo, 'test-repo')).toEqual({
        repos: [],
      });
    });

    test('returns unchanged config if repo not found', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      expect(removeRepoFromConfig(configWithRepo, 'nonexistent')).toEqual({
        repos: [sampleRepo],
      });
    });

    test('does not mutate original config', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      removeRepoFromConfig(configWithRepo, 'test-repo');
      expect(configWithRepo).toEqual({ repos: [sampleRepo] });
    });
  });

  describe('findRepo', () => {
    test('finds repo by name', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      const result = findRepo(configWithRepo, 'test-repo');
      expect(result).toEqual(sampleRepo);
    });

    test('returns undefined if not found', () => {
      const configWithRepo = { repos: [sampleRepo] } satisfies ReposConfig;
      const result = findRepo(configWithRepo, 'nonexistent');
      expect(result).toBeUndefined();
    });
  });
});

describe('config file operations', () => {
  let testDir: string;
  let testConfigPath: string;

  beforeEach(async () => {
    testDir = await createTempDir();
    testConfigPath = join(testDir, 'repos.json');
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  describe('readConfig', () => {
    test('returns empty config if file does not exist', async () => {
      expect(await readConfig(testConfigPath)).toEqual({
        success: true,
        data: { repos: [] },
      });
    });

    test('reads existing config file', async () => {
      const config = {
        repos: [
          {
            name: 'test',
            url: 'git@github.com:user/test.git',
            path: '/home/user/code/test',
          },
        ],
      } satisfies ReposConfig;
      await Bun.write(testConfigPath, JSON.stringify(config, null, 2));

      expect(await readConfig(testConfigPath)).toEqual({
        success: true,
        data: config,
      });
    });

    test('reads config with legacy branch field (backwards compatible)', async () => {
      const legacyConfig = {
        repos: [
          {
            name: 'test',
            url: 'git@github.com:user/test.git',
            branch: 'main',
            path: '/home/user/code/test',
          },
        ],
      };
      await Bun.write(testConfigPath, JSON.stringify(legacyConfig, null, 2));

      const result = await readConfig(testConfigPath);
      expect(result).toEqual({
        success: true,
        data: {
          repos: [
            objectContaining({
              name: 'test',
              url: 'git@github.com:user/test.git',
              path: '/home/user/code/test',
            }),
          ],
        },
      });
    });

    test('reads config with bare repo', async () => {
      const config = {
        repos: [
          {
            name: 'test',
            url: 'git@github.com:user/test.git',
            path: '/home/user/code/test',
            bare: true,
          },
        ],
      } satisfies ReposConfig;
      await Bun.write(testConfigPath, JSON.stringify(config, null, 2));

      expect(await readConfig(testConfigPath)).toEqual({
        success: true,
        data: config,
      });
    });

    test('accepts Herdr, the Herdr app, and an absent Workspace Manager setting', async () => {
      for (const workspaceManager of [
        undefined,
        'herdr',
        'herdr-app',
      ] as const) {
        const config = {
          repos: [],
          config: workspaceManager === undefined ? {} : { workspaceManager },
        } satisfies ReposConfig;
        await Bun.write(testConfigPath, JSON.stringify(config));
        expect(await readConfig(testConfigPath)).toEqual({
          success: true,
          data: config,
        });
      }
    });

    test('rejects an unsupported Workspace Manager setting, including tmux', async () => {
      for (const workspaceManager of ['tmux', 'zellij']) {
        await Bun.write(
          testConfigPath,
          JSON.stringify({ repos: [], config: { workspaceManager } })
        );

        expect(await readConfig(testConfigPath)).toEqual({
          success: false,
          error: 'Invalid config file format',
        });
      }
    });

    test('returns error for invalid JSON', async () => {
      await Bun.write(testConfigPath, 'not valid json');

      expect(await readConfig(testConfigPath)).toEqual({
        success: false,
        error: 'Failed to parse config file',
      });
    });
  });

  describe('writeConfig', () => {
    test('creates parent directories if they do not exist', async () => {
      const nestedPath = join(testDir, 'nested', 'deep', 'config.json');
      const config = {
        repos: [{ name: 'test', url: 'u', path: '/p/test' }],
      } satisfies ReposConfig;

      expect(await writeConfig(nestedPath, config)).toEqual({
        success: true,
        data: undefined,
      });

      expect(await readConfig(nestedPath)).toEqual({
        success: true,
        data: config,
      });
    });

    test('writes config to file', async () => {
      const config = {
        repos: [
          {
            name: 'test',
            url: 'git@github.com:user/test.git',
            path: '/home/user/code/test',
          },
        ],
      } satisfies ReposConfig;

      expect(await writeConfig(testConfigPath, config)).toEqual({
        success: true,
        data: undefined,
      });

      expect(await readConfig(testConfigPath)).toEqual({
        success: true,
        data: config,
      });
    });

    test('overwrites existing config', async () => {
      const config1 = {
        repos: [{ name: 'old', url: 'u', path: '/p/old' }],
      } satisfies ReposConfig;
      const config2 = {
        repos: [{ name: 'new', url: 'u', path: '/p/new' }],
      } satisfies ReposConfig;

      await writeConfig(testConfigPath, config1);
      await writeConfig(testConfigPath, config2);

      expect(await readConfig(testConfigPath)).toEqual({
        success: true,
        data: config2,
      });
    });
  });
});

describe('branch stack helpers', () => {
  const baseRepo = {
    name: 'myrepo',
    url: 'u',
    path: '/p/myrepo',
  } satisfies RepoEntry;

  describe('getParentBranch', () => {
    test('returns undefined when no stacks exist', () => {
      expect(getParentBranch(baseRepo, 'feature')).toBeUndefined();
    });

    test('returns undefined when branch has no parent', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'other' }],
      } satisfies RepoEntry;
      expect(getParentBranch(repo, 'feature')).toBeUndefined();
    });

    test('returns parent branch when configured', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'feature' }],
      } satisfies RepoEntry;
      expect(getParentBranch(repo, 'feature')).toBe('main');
    });
  });

  describe('getChildBranches', () => {
    test('returns empty array when no stacks exist', () => {
      expect(getChildBranches(baseRepo, 'main')).toEqual([]);
    });

    test('returns empty array when no children exist', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'other', child: 'feature' }],
      } satisfies RepoEntry;
      expect(getChildBranches(repo, 'main')).toEqual([]);
    });

    test('returns all children of a parent', () => {
      const repo = {
        ...baseRepo,
        stacks: [
          { parent: 'main', child: 'feature-1' },
          { parent: 'main', child: 'feature-2' },
          { parent: 'other', child: 'feature-3' },
        ],
      } satisfies RepoEntry;
      expect(getChildBranches(repo, 'main')).toEqual([
        'feature-1',
        'feature-2',
      ]);
    });
  });

  describe('addStackEntry', () => {
    test('creates stacks array when none exists', () => {
      const result = addStackEntry(baseRepo, 'main', 'feature');
      expect(result).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
        stacks: [{ parent: 'main', child: 'feature' }],
      });
    });

    test('adds to existing stacks array', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'existing' }],
      } satisfies RepoEntry;
      const result = addStackEntry(repo, 'main', 'feature');
      expect(result).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
        stacks: [
          { parent: 'main', child: 'existing' },
          { parent: 'main', child: 'feature' },
        ],
      });
    });

    test('does not mutate original repo', () => {
      const original = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'existing' }],
      } satisfies RepoEntry;
      addStackEntry(original, 'main', 'feature');
      expect(original).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
        stacks: [{ parent: 'main', child: 'existing' }],
      });
    });
  });

  describe('removeStackEntry', () => {
    test('returns unchanged repo when no stacks exist', () => {
      const result = removeStackEntry(baseRepo, 'feature');
      expect(result).toEqual(baseRepo);
    });

    test('returns unchanged repo when child not in stacks', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'other' }],
      } satisfies RepoEntry;
      const result = removeStackEntry(repo, 'feature');
      expect(result).toEqual(repo);
    });

    test('removes stack entry by child', () => {
      const repo = {
        ...baseRepo,
        stacks: [
          { parent: 'main', child: 'feature' },
          { parent: 'main', child: 'other' },
        ],
      } satisfies RepoEntry;
      const result = removeStackEntry(repo, 'feature');
      expect(result).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
        stacks: [{ parent: 'main', child: 'other' }],
      });
    });

    test('removes stacks property when empty', () => {
      const repo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'feature' }],
      } satisfies RepoEntry;
      const result = removeStackEntry(repo, 'feature');
      expect(result).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
      });
    });

    test('does not mutate original repo', () => {
      const original = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'feature' }],
      } satisfies RepoEntry;
      removeStackEntry(original, 'feature');
      expect(original).toEqual({
        name: 'myrepo',
        url: 'u',
        path: '/p/myrepo',
        stacks: [{ parent: 'main', child: 'feature' }],
      });
    });
  });

  describe('updateRepoInConfig', () => {
    test('updates repo in config by name', () => {
      const config = {
        repos: [baseRepo, { name: 'other', url: 'u2', path: '/p/other' }],
      } satisfies ReposConfig;
      const updatedRepo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'feature' }],
      } satisfies RepoEntry;
      const result = updateRepoInConfig(config, updatedRepo);
      expect(result).toEqual({
        repos: [
          {
            name: 'myrepo',
            url: 'u',
            path: '/p/myrepo',
            stacks: [{ parent: 'main', child: 'feature' }],
          },
          { name: 'other', url: 'u2', path: '/p/other' },
        ],
      });
    });

    test('does not mutate original config', () => {
      const config = {
        repos: [baseRepo],
      } satisfies ReposConfig;
      const updatedRepo = {
        ...baseRepo,
        stacks: [{ parent: 'main', child: 'feature' }],
      } satisfies RepoEntry;
      updateRepoInConfig(config, updatedRepo);
      expect(config).toEqual({
        repos: [{ name: 'myrepo', url: 'u', path: '/p/myrepo' }],
      });
    });
  });
});
