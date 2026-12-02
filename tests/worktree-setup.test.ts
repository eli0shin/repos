import {
  describe,
  expect,
  test,
  beforeEach,
  afterEach,
  spyOn,
  type Mock,
} from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { runGitCommand } from '../src/git/index.ts';
import { writeConfig, readConfig } from '../src/config.ts';
import { workCommand } from '../src/commands/work.ts';
import { stackCommand } from '../src/commands/stack.ts';
import type { ReposConfig } from '../src/types.ts';
import { createTempDir } from './helpers.ts';
import { mockProcessExit, type MockExit } from './utils.ts';
import * as workspaceManager from '../src/workspace-manager/index.ts';

async function createTestRepo(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await runGitCommand(['init', '-b', 'main'], dir);
  await Bun.write(join(dir, 'test.txt'), 'test');
  await runGitCommand(['add', '.'], dir);
  await runGitCommand(['commit', '-m', 'initial'], dir);
}

function captureOutput(stream: 'stdout' | 'stderr'): {
  output: string[];
  restore: () => void;
} {
  const output: string[] = [];
  const originalWrite = process[stream].write.bind(process[stream]);
  process[stream].write = (chunk: string | Uint8Array) => {
    output.push(
      typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk)
    );
    return true;
  };
  return { restore: () => (process[stream].write = originalWrite), output };
}

describe('worktree setup integration', () => {
  let root: string;
  let testDir: string;
  let sourceDir: string;
  let configPath: string;
  let originalCwd: string;
  let mockExit: MockExit;
  let openWorkspaceSpy: Mock<typeof workspaceManager.openManagedWorkspace>;

  beforeEach(async () => {
    root = await createTempDir();
    testDir = join(root, 'repos-test-worktree-setup');
    sourceDir = join(root, 'repos-test-worktree-setup-source');
    configPath = join(root, 'repos-test-worktree-setup-config', 'config.json');
    originalCwd = process.cwd();
    mockExit = mockProcessExit();
    openWorkspaceSpy = spyOn(
      workspaceManager,
      'openManagedWorkspace'
    ).mockResolvedValue(undefined);
    await mkdir(testDir, { recursive: true });
    await createTestRepo(sourceDir);
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    mockExit.mockRestore();
    openWorkspaceSpy.mockRestore();
    await rm(root, { recursive: true, force: true });
  });

  async function setupRegularRepo(): Promise<{ repoDir: string }> {
    const repoDir = join(testDir, 'repo');
    await runGitCommand(['clone', sourceDir, repoDir]);
    const config = {
      repos: [{ name: 'repo', url: sourceDir, path: repoDir }],
    } satisfies ReposConfig;
    await writeConfig(configPath, config);
    return { repoDir };
  }

  test('work copies files and runs setup command in new worktree', async () => {
    const { repoDir } = await setupRegularRepo();
    await Bun.write(join(repoDir, '.env'), 'SECRET=1\n');
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            copy: ['.env'],
            command:
              'printf "%s\\n%s\\n%s\\n" "$1" "$2" "$PWD" > setup-result.txt',
          },
        },
        null,
        2
      )
    );

    await workCommand({ configPath }, 'feature', 'repo');

    const worktreePath = join(testDir, 'repo-feature');
    expect(await Bun.file(join(worktreePath, '.env')).text()).toBe(
      'SECRET=1\n'
    );
    expect(await Bun.file(join(worktreePath, 'setup-result.txt')).text()).toBe(
      `${realpathSync(repoDir)}\n${worktreePath}\n${realpathSync(worktreePath)}\n`
    );
  });

  test('work does not rerun setup for an existing worktree', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command: 'echo ran >> setup-count.txt',
          },
        },
        null,
        2
      )
    );

    await workCommand({ configPath }, 'feature', 'repo');
    await workCommand({ configPath }, 'feature', 'repo');

    const worktreePath = join(testDir, 'repo-feature');
    expect(await Bun.file(join(worktreePath, 'setup-count.txt')).text()).toBe(
      'ran\n'
    );
  });

  test('work setup command output stays off stdout', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command: 'echo setup-output',
          },
        },
        null,
        2
      )
    );

    const stdout = captureOutput('stdout');
    const stderr = captureOutput('stderr');

    await workCommand({ configPath }, 'feature', 'repo');

    stdout.restore();
    stderr.restore();

    expect(stdout.output.join('')).toBe(join(testDir, 'repo-feature') + '\n');
    expect(stderr.output.join('')).toContain('setup-output');
  });

  test('work with a Managed Workspace keeps setup command output off stdout', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command: 'echo setup-output',
          },
        },
        null,
        2
      )
    );

    const stdout = captureOutput('stdout');
    const stderr = captureOutput('stderr');

    await workCommand({ configPath }, 'feature', 'repo', { workspace: true });

    stdout.restore();
    stderr.restore();

    expect(stdout.output).toEqual([]);
    expect(stderr.output.join('')).toContain('setup-output');
    expect(openWorkspaceSpy).toHaveBeenCalledWith(
      {
        repoName: 'repo',
        branch: 'feature',
        worktreePath: join(testDir, 'repo-feature'),
      },
      { focus: true, provider: undefined }
    );
  });

  test('work warns and still prints stdout path when setup command fails', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command: 'echo boom && exit 2',
          },
        },
        null,
        2
      )
    );

    const stdout = captureOutput('stdout');
    const stderr = captureOutput('stderr');

    await workCommand({ configPath }, 'feature', 'repo');

    stdout.restore();
    stderr.restore();

    expect(stdout.output.join('')).toBe(join(testDir, 'repo-feature') + '\n');
    expect(stderr.output.join('')).toContain('boom');
    expect(stderr.output.join('')).toContain(
      'Warning: Setup command failed with exit code 2'
    );
    expect(existsSync(join(testDir, 'repo-feature'))).toBe(true);
    expect(mockExit).not.toHaveBeenCalled();
  });

  test('work warns for missing setup copy paths and continues setup', async () => {
    const { repoDir } = await setupRegularRepo();
    await Bun.write(join(repoDir, '.env'), 'SECRET=1\n');
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            copy: ['.missing', '.env'],
            command: 'echo ran > setup-ran.txt',
          },
        },
        null,
        2
      )
    );

    const stdout = captureOutput('stdout');
    const stderr = captureOutput('stderr');

    await workCommand({ configPath }, 'feature', 'repo');

    stdout.restore();
    stderr.restore();

    const worktreePath = join(testDir, 'repo-feature');
    expect(stdout.output.join('')).toBe(worktreePath + '\n');
    expect(stderr.output.join('')).toContain(
      'Warning: Failed to copy setup path ".missing":'
    );
    expect(await Bun.file(join(worktreePath, '.env')).text()).toBe(
      'SECRET=1\n'
    );
    expect(await Bun.file(join(worktreePath, 'setup-ran.txt')).text()).toBe(
      'ran\n'
    );
    expect(mockExit).not.toHaveBeenCalled();
  });

  test('work copies setup directories recursively', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, 'config', 'nested'), { recursive: true });
    await Bun.write(join(repoDir, 'config', 'app.env'), 'A=1\n');
    await Bun.write(
      join(repoDir, 'config', 'nested', 'flags.json'),
      '{"x":1}\n'
    );
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            copy: ['config'],
          },
        },
        null,
        2
      )
    );

    await workCommand({ configPath }, 'feature', 'repo');

    const worktreePath = join(testDir, 'repo-feature');
    expect(await Bun.file(join(worktreePath, 'config', 'app.env')).text()).toBe(
      'A=1\n'
    );
    expect(
      await Bun.file(
        join(worktreePath, 'config', 'nested', 'flags.json')
      ).text()
    ).toBe('{"x":1}\n');
    expect(mockExit).not.toHaveBeenCalled();
  });

  test('stack runs setup for the new stacked worktree', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command:
              'printf "%s\\n%s\\n%s\\n" "$1" "$2" "$PWD" > stack-setup.txt',
          },
        },
        null,
        2
      )
    );

    const parentPath = join(testDir, 'repo-parent');
    await runGitCommand(
      ['worktree', 'add', '-b', 'parent', parentPath],
      repoDir
    );
    await Bun.write(join(parentPath, 'parent.txt'), 'parent');
    await runGitCommand(['add', '.'], parentPath);
    await runGitCommand(['commit', '-m', 'parent commit'], parentPath);
    process.chdir(parentPath);

    await stackCommand({ configPath }, 'child');

    const childPath = join(testDir, 'repo-child');
    expect(await Bun.file(join(childPath, 'stack-setup.txt')).text()).toBe(
      `${realpathSync(repoDir)}\n${childPath}\n${realpathSync(childPath)}\n`
    );

    expect(await readConfig(configPath)).toEqual({
      success: true,
      data: {
        repos: [
          {
            name: 'repo',
            url: sourceDir,
            path: repoDir,
            stacks: [{ parent: 'parent', child: 'child' }],
          },
        ],
      },
    });
  });

  test('stack warns and succeeds when setup command fails', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            command: 'echo boom && exit 2',
          },
        },
        null,
        2
      )
    );

    const parentPath = join(testDir, 'repo-parent');
    await runGitCommand(
      ['worktree', 'add', '-b', 'parent', parentPath],
      repoDir
    );
    process.chdir(parentPath);

    const stdout = captureOutput('stdout');
    const stderr = captureOutput('stderr');

    await stackCommand({ configPath }, 'child');

    stdout.restore();
    stderr.restore();

    const childPath = join(testDir, 'repo-child');
    expect(stdout.output.join('')).toBe(childPath + '\n');
    expect(stderr.output.join('')).toContain('boom');
    expect(stderr.output.join('')).toContain(
      'Warning: Setup command failed with exit code 2'
    );
    expect(existsSync(childPath)).toBe(true);
    expect(await readConfig(configPath)).toEqual({
      success: true,
      data: {
        repos: [
          {
            name: 'repo',
            url: sourceDir,
            path: repoDir,
            stacks: [{ parent: 'parent', child: 'child' }],
          },
        ],
      },
    });
    expect(mockExit).not.toHaveBeenCalled();
  });

  test('stack copies setup directories recursively', async () => {
    const { repoDir } = await setupRegularRepo();
    await mkdir(join(repoDir, 'config', 'nested'), { recursive: true });
    await Bun.write(join(repoDir, 'config', 'app.env'), 'A=1\n');
    await Bun.write(
      join(repoDir, 'config', 'nested', 'flags.json'),
      '{"x":1}\n'
    );
    await mkdir(join(repoDir, '.repos'), { recursive: true });
    await Bun.write(
      join(repoDir, '.repos', 'worktree.json'),
      JSON.stringify(
        {
          setup: {
            copy: ['config'],
          },
        },
        null,
        2
      )
    );

    const parentPath = join(testDir, 'repo-parent');
    await runGitCommand(
      ['worktree', 'add', '-b', 'parent', parentPath],
      repoDir
    );
    process.chdir(parentPath);

    await stackCommand({ configPath }, 'child');

    const childPath = join(testDir, 'repo-child');
    expect(await Bun.file(join(childPath, 'config', 'app.env')).text()).toBe(
      'A=1\n'
    );
    expect(
      await Bun.file(join(childPath, 'config', 'nested', 'flags.json')).text()
    ).toBe('{"x":1}\n');
    expect(mockExit).not.toHaveBeenCalled();
  });
});
