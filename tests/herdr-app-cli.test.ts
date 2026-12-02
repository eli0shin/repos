import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { writeConfig } from '../src/config.ts';
import { cloneRepo, runGitCommand } from '../src/git/index.ts';
import type { WorkspaceManagerProvider } from '../src/types.ts';
import { resolveWorkspaceManagerProvider } from '../src/workspace-manager/index.ts';
import { getCollisionSafeManagedWorkspaceName } from '../src/workspace-manager/name.ts';
import {
  createFakeHerdrApp,
  fakeSpace,
  readFakeHerdrAppState,
  type FakeHerdrAppSpace,
  type FakeHerdrAppState,
} from './fake-herdr-app.ts';
import { createTempDir, createTestRepo } from './helpers.ts';

const root = import.meta.dir.replace('/tests', '');
let tempRoot: string;
let testDir: string;
let fakeDir: string;
let seedPath: string;
let remotePath: string;
let repoPath: string;
let configHome: string;
let configPath: string;
let frontendPath: string;
let parentPath: string;
let childPath: string;
let home: FakeHerdrAppSpace;
let homeSpace: { id: string; name: string; folder: string };
let statePath: string;

beforeEach(async () => {
  tempRoot = await createTempDir();
  testDir = join(tempRoot, 'repos-test-herdr-app-cli');
  fakeDir = join(testDir, 'bin');
  seedPath = join(testDir, 'seed');
  remotePath = join(testDir, 'remote.git');
  repoPath = join(testDir, 'repo');
  configHome = join(testDir, 'config');
  configPath = join(configHome, 'repos', 'config.json');
  // The frontend setting lives in the test's XDG_CONFIG_HOME.
  frontendPath = join(configHome, 'horde', 'frontend');
  parentPath = join(testDir, 'repo-parent');
  childPath = join(testDir, 'repo-child');
  home = fakeSpace('sp0', 'home', testDir);
  homeSpace = { id: 'sp0', name: 'home', folder: testDir };
});

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true });
});

async function setup(
  initial: Partial<FakeHerdrAppState> = {},
  workspaceManager: WorkspaceManagerProvider = 'herdr-app'
): Promise<void> {
  await createTestRepo(seedPath);
  await runGitCommand(['branch', '-M', 'main'], seedPath);
  await runGitCommand(['init', '--bare', remotePath], testDir);
  await runGitCommand(['symbolic-ref', 'HEAD', 'refs/heads/main'], remotePath);
  await runGitCommand(['remote', 'add', 'origin', remotePath], seedPath);
  await runGitCommand(['push', '-u', 'origin', 'main'], seedPath);
  const cloned = await cloneRepo(remotePath, repoPath);
  if (!cloned.success) throw new Error(cloned.error);
  await writeConfig(configPath, {
    repos: [{ name: 'repo', url: remotePath, path: repoPath }],
    config: { updateBehavior: 'off', workspaceManager },
  });
  ({ statePath } = await createFakeHerdrApp(fakeDir, {
    spaces: [home],
    selectedSpace: 'sp0',
    focusedPane: 'pa-sp0',
    ...initial,
  }));
}

async function runCli(
  args: string[],
  cwd = root,
  overrides: Record<string, string | undefined> = {}
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const environment = Object.fromEntries(
    Object.entries({
      ...process.env,
      XDG_CONFIG_HOME: configHome,
      PATH: `${fakeDir}:${process.env.PATH}`,
      HERDR_ENV: undefined,
      HC_TERMINAL_ID: undefined,
      ...overrides,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
  const proc = Bun.spawn(['bun', 'run', join(root, 'src/cli.ts'), ...args], {
    cwd,
    env: environment,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

async function window(path = statePath): Promise<
  Pick<
    FakeHerdrAppState,
    'selectedSpace' | 'focusedPane' | 'focusHistory' | 'raised'
  > & {
    spaces: { id: string; name: string; folder: string }[];
  }
> {
  const state = await readFakeHerdrAppState(path);
  return {
    spaces: state.spaces.map(({ id, name, folder }) => ({ id, name, folder })),
    selectedSpace: state.selectedSpace,
    focusedPane: state.focusedPane,
    focusHistory: state.focusHistory,
    raised: state.raised,
  };
}

describe('Herdr app provider resolution', () => {
  test('the Herdr app ranks above legacy Herdr and config, and needs this window to show the terminal', async () => {
    const remote = {
      ...fakeSpace('vps/sp1', 'remote', '/srv', 'vps/t2'),
      machine: 'vps',
    };
    const spaces = [fakeSpace('sp0', 'home', testDir, 't1'), remote];
    await createFakeHerdrApp(fakeDir, { spaces });
    const app = {
      HC_TERMINAL_ID: 't1',
      PATH: fakeDir,
      XDG_CONFIG_HOME: configHome,
    };
    expect([
      resolveWorkspaceManagerProvider('herdr', app),
      resolveWorkspaceManagerProvider('herdr-app', app),
      resolveWorkspaceManagerProvider('herdr-app', {}),
      // Herdr launched herdr-core, so the app's terminal inherits HERDR_ENV.
      resolveWorkspaceManagerProvider('herdr', { ...app, HERDR_ENV: '1' }),
      resolveWorkspaceManagerProvider(undefined, {
        ...app,
        HC_TERMINAL_ID: 't2',
        HERDR_ENV: '1',
      }),
      // A terminal on another machine has the same markers; this window
      // shows it only under that machine.
      resolveWorkspaceManagerProvider('herdr', {
        ...app,
        HC_TERMINAL_ID: 't2',
      }),
      resolveWorkspaceManagerProvider(undefined, {
        ...app,
        PATH: '/nonexistent',
      }),
    ]).toEqual([
      'herdr-app',
      'herdr-app',
      'herdr-app',
      'herdr-app',
      'herdr',
      'herdr',
      // Outside a legacy Herdr pane, legacy Herdr is never the fallback.
      'herdr-app',
    ]);

    await createFakeHerdrApp(fakeDir, { spaces, window: false });
    expect([
      resolveWorkspaceManagerProvider(undefined, app),
      resolveWorkspaceManagerProvider('herdr', app),
    ]).toEqual(['herdr-app', 'herdr']);
  });

  test('the frontend setting picks the window that must show the terminal', async () => {
    await createFakeHerdrApp(fakeDir, {
      spaces: [fakeSpace('sp0', 'home', testDir, 'in-app')],
    });
    await createFakeHerdrApp(
      fakeDir,
      { spaces: [fakeSpace('sp0', 'home', testDir, 'in-frontend')] },
      'horde'
    );
    const managedTerminals = (
      location: NodeJS.ProcessEnv = { XDG_CONFIG_HOME: configHome }
    ): string[] =>
      ['in-app', 'in-frontend'].filter(
        (terminal) =>
          resolveWorkspaceManagerProvider('herdr', {
            HC_TERMINAL_ID: terminal,
            PATH: fakeDir,
            ...location,
          }) === 'herdr-app'
      );
    const select = async (setting: string): Promise<string[]> => {
      await rm(frontendPath, { recursive: true, force: true });
      await Bun.write(frontendPath, setting);
      return managedTerminals();
    };

    const missing = managedTerminals();
    // Neither the herdr TUI's config directory nor herdr-frontend's, from
    // before the app was named Horde, holds the setting any more.
    await Bun.write(join(configHome, 'herdr', 'frontend'), 'herdr-frontend');
    await Bun.write(
      join(configHome, 'herdr-frontend', 'frontend'),
      'herdr-frontend'
    );
    const oldPath = managedTerminals();
    const frontend = await select('herdr-frontend\n');
    const app = await select('herdr-app');
    const unrecognized = await select('herdr-frontend-nightly');
    // A directory where the file should be can't be read.
    await rm(frontendPath, { force: true });
    await mkdir(frontendPath, { recursive: true });
    const unreadable = managedTerminals();
    // An empty XDG_CONFIG_HOME counts as unset, so HOME's .config holds it.
    const userHome = join(testDir, 'home');
    await Bun.write(
      join(userHome, '.config', 'horde', 'frontend'),
      'herdr-frontend'
    );
    const emptyXdg = managedTerminals({ XDG_CONFIG_HOME: '', HOME: userHome });
    expect({
      missing,
      oldPath,
      frontend,
      app,
      unrecognized,
      unreadable,
      emptyXdg,
    }).toEqual({
      missing: ['in-app'],
      oldPath: ['in-app'],
      frontend: ['in-frontend'],
      app: ['in-app'],
      unrecognized: ['in-app'],
      unreadable: ['in-app'],
      emptyXdg: ['in-frontend'],
    });
  });
});

describe.serial('Herdr app CLI worktree workflow', () => {
  test('work and stack open spaces without ever moving focus, and show them on request', async () => {
    await setup();
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: `${parentPath}\n`,
      stderr:
        'Creating worktree for "parent"...\nCreated worktree "repo-parent"\nOpened Herdr app space "repo@parent"\n',
      exitCode: 0,
    });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: `${parentPath}\n`,
      stderr: '',
      exitCode: 0,
    });
    const parentSpace = { id: 'sp1', name: 'repo@parent', folder: parentPath };
    expect(await window()).toEqual({
      spaces: [homeSpace, parentSpace],
      selectedSpace: 'sp0',
      focusedPane: 'pa-sp0',
      focusHistory: [],
      raised: 0,
    });

    expect(await runCli(['work', '-t', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr: 'Showing existing Herdr app space "repo@parent"\n',
      exitCode: 0,
    });
    expect(await window()).toEqual({
      spaces: [homeSpace, parentSpace],
      selectedSpace: 'sp1',
      focusedPane: 'pa1',
      focusHistory: ['pa1'],
      raised: 1,
    });

    expect(await runCli(['stack', '--no-focus', 'child'], parentPath)).toEqual({
      stdout: `${childPath}\n`,
      stderr:
        'Creating stacked branch "child" from "parent"...\nCreated stacked worktree "repo-child"\nOpened Herdr app space "repo@child"\n',
      exitCode: 0,
    });
    expect(await window()).toEqual({
      spaces: [
        homeSpace,
        parentSpace,
        { id: 'sp2', name: 'repo@child', folder: childPath },
      ],
      selectedSpace: 'sp1',
      focusedPane: 'pa1',
      focusHistory: ['pa1'],
      raised: 1,
    });
  });

  test('inside the Herdr app, work shows a new space by default over a Herdr setting', async () => {
    await setup({}, 'herdr');
    const featurePath = join(testDir, 'repo-feature');
    expect(
      await runCli(['work', 'feature', 'repo'], root, {
        HC_TERMINAL_ID: 't-sp0',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "feature"...\nCreated worktree "repo-feature"\nOpened Herdr app space "repo@feature"\n',
      exitCode: 0,
    });
    expect(await window()).toEqual({
      spaces: [
        homeSpace,
        { id: 'sp1', name: 'repo@feature', folder: featurePath },
      ],
      selectedSpace: 'sp1',
      focusedPane: 'pa1',
      focusHistory: ['pa1'],
      raised: 0,
    });
    // A terminal this window doesn't show, such as one on another machine,
    // stays unmanaged.
    const otherPath = join(testDir, 'repo-other');
    expect(
      await runCli(['work', 'other', 'repo'], root, { HC_TERMINAL_ID: 't7' })
    ).toEqual({
      stdout: `${otherPath}\n`,
      stderr:
        'Creating worktree for "other"...\nCreated worktree "repo-other"\n',
      exitCode: 0,
    });
    expect((await window()).spaces).toHaveLength(2);
  });

  test('clean keeps the active space with --no-focus, and otherwise moves to the destination first', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);
    const inParentSpace = { HC_TERMINAL_ID: 't1' };

    expect(
      await runCli(
        ['clean', '--no-focus', 'parent', 'repo'],
        parentPath,
        inParentSpace
      )
    ).toEqual({
      stdout: '',
      stderr:
        'Error: Cannot clean the active Herdr app space "repo@parent" with --no-focus.\n',
      exitCode: 1,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(true);

    expect(
      await runCli(['clean', 'parent', 'repo'], parentPath, inParentSpace)
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\nOpened Herdr app space "repo@main"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
    expect(await window()).toEqual({
      spaces: [homeSpace, { id: 'sp2', name: 'repo@main', folder: repoPath }],
      selectedSpace: 'sp2',
      focusedPane: 'pa2',
      focusHistory: ['pa2'],
      raised: 0,
    });
  });

  // A space opened by hand keeps the folder it started in, and the app names
  // it after the checkout its terminal works in.
  let repoSpace: FakeHerdrAppSpace;
  let repoSpaceInWindow: { id: string; name: string; folder: string };

  beforeEach(() => {
    repoSpace = fakeSpace('sp9', 'repo', configHome, 't9');
    repoSpaceInWindow = { id: 'sp9', name: 'repo', folder: configHome };
  });

  test('an indexed clean from another space keeps focus where it is', async () => {
    await setup({
      spaces: [home, repoSpace],
      selectedSpace: 'sp9',
      focusedPane: 'pa-sp9',
    });
    await runCli(['work', '--no-focus', 'parent', 'repo']);

    expect(
      await runCli(['clean', '-i', '1', 'repo'], repoPath, {
        HC_TERMINAL_ID: 't9',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
    expect(await window()).toEqual({
      spaces: [homeSpace, repoSpaceInWindow],
      selectedSpace: 'sp9',
      focusedPane: 'pa-sp9',
      focusHistory: [],
      raised: 0,
    });
  });

  test('leaving the cleaned space shows the space the app named after the main worktree', async () => {
    await setup({ spaces: [home, repoSpace] });
    await runCli(['work', '--no-focus', 'parent', 'repo']);

    expect(
      await runCli(['clean', '-i', '1', 'repo'], parentPath, {
        HC_TERMINAL_ID: 't1',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\nShowing existing Herdr app space "repo"\n',
      exitCode: 0,
    });
    expect(await window()).toEqual({
      spaces: [homeSpace, repoSpaceInWindow],
      selectedSpace: 'sp9',
      focusedPane: 'pa-sp9',
      focusHistory: ['pa-sp9'],
      raised: 0,
    });
  });

  test('cleanup previews and closes the stale-worktree space', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);
    await runGitCommand(['push', '-u', 'origin', 'parent'], parentPath);
    await runGitCommand(['push', 'origin', '--delete', 'parent'], repoPath);

    expect(await runCli(['cleanup', '--dry-run', '--tmux'], repoPath)).toEqual({
      stdout:
        'Would remove repo/parent (upstream deleted)\n\nWould remove 1 worktree(s) (1 upstream deleted)\nWould close Herdr app space "repo@parent"\n',
      stderr: '',
      exitCode: 0,
    });
    expect((await window()).spaces).toHaveLength(2);

    expect(await runCli(['cleanup', '--tmux'], repoPath)).toEqual({
      stdout:
        'Removed repo/parent (upstream deleted)\n\nRemoved 1 worktree(s) (1 upstream deleted)\nClosed Herdr app space "repo@parent"\n',
      stderr: '',
      exitCode: 0,
    });
    expect(await window()).toEqual({
      spaces: [homeSpace],
      selectedSpace: 'sp0',
      focusedPane: 'pa-sp0',
      focusHistory: [],
      raised: 0,
    });
  });

  test('keeps colliding branch spaces distinct', async () => {
    await setup();
    const slashPath = join(testDir, 'repo-feature-x');
    await runGitCommand(['checkout', '-b', 'feature-x'], repoPath);
    expect(
      await runCli(['work', '--no-focus', 'feature-x', 'repo'], repoPath)
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr: 'Opened Herdr app space "repo@feature-x"\n',
      exitCode: 0,
    });
    expect(
      await runCli(['work', '--no-focus', 'feature/x', 'repo'], repoPath)
    ).toEqual({
      stdout: `${slashPath}\n`,
      stderr:
        'Creating worktree for "feature/x"...\n' +
        'Created worktree "repo-feature-x"\n' +
        `Opened Herdr app space "${getCollisionSafeManagedWorkspaceName('repo', 'feature/x')}"\n`,
      exitCode: 0,
    });
    expect((await window()).spaces).toEqual([
      homeSpace,
      { id: 'sp1', name: 'repo@feature-x', folder: repoPath },
      {
        id: 'sp2',
        name: getCollisionSafeManagedWorkspaceName('repo', 'feature/x'),
        folder: slashPath,
      },
    ]);
  });

  test('opening without focus fails clearly when the window refuses the space', async () => {
    await setup({
      failure: {
        command: 'space.new',
        error: 'space.new: unknown argument(s): focus',
      },
    });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\n' +
        'Created worktree "repo-parent"\n' +
        'Error: space.new: unknown argument(s): focus\n',
      exitCode: 1,
    });
    expect(await window()).toEqual({
      spaces: [homeSpace],
      selectedSpace: 'sp0',
      focusedPane: 'pa-sp0',
      focusHistory: [],
      raised: 0,
    });
  });

  test('without a window, opening fails clearly and cleaning still removes the worktree', async () => {
    await setup({ window: false });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\n' +
        'Created worktree "repo-parent"\n' +
        'Error: The Herdr app is not open. Open it and retry (herdr-app: no Herdr window at /fake/herdr-app.sock: No such file or directory (os error 2))\n',
      exitCode: 1,
    });

    expect(
      await runCli(['clean', '--no-focus', 'parent', 'repo'], parentPath)
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr:
        'Warning: the Herdr app is not open, so no Herdr app spaces were closed\n' +
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
  });
});

describe.serial('Horde CLI worktree workflow', () => {
  let frontendStatePath: string;

  // Both apps are installed and `$XDG_CONFIG_HOME/horde/frontend` selects
  // herdr-frontend, the app now named Horde and run as `horde`.
  async function setupFrontend(
    initial: Partial<FakeHerdrAppState> = {},
    workspaceManager: WorkspaceManagerProvider = 'herdr-app'
  ): Promise<void> {
    await setup({}, workspaceManager);
    ({ statePath: frontendStatePath } = await createFakeHerdrApp(
      fakeDir,
      {
        spaces: [home],
        selectedSpace: 'sp0',
        focusedPane: 'pa-sp0',
        ...initial,
      },
      'horde'
    ));
    await Bun.write(frontendPath, 'herdr-frontend\n');
  }

  async function herdrAppCalls(): Promise<string[][]> {
    return (await readFakeHerdrAppState(statePath)).calls;
  }

  test('inside Horde, work and clean drive its window and leave the Herdr app alone', async () => {
    await setupFrontend({}, 'herdr');
    expect(
      await runCli(['work', 'parent', 'repo'], root, {
        HC_TERMINAL_ID: 't-sp0',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\nCreated worktree "repo-parent"\nOpened Herdr app space "repo@parent"\n',
      exitCode: 0,
    });
    expect(await window(frontendStatePath)).toEqual({
      spaces: [
        homeSpace,
        { id: 'sp1', name: 'repo@parent', folder: parentPath },
      ],
      selectedSpace: 'sp1',
      focusedPane: 'pa1',
      focusHistory: ['pa1'],
      raised: 0,
    });

    expect(
      await runCli(['clean', 'parent', 'repo'], parentPath, {
        HC_TERMINAL_ID: 't1',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\nOpened Herdr app space "repo@main"\n',
      exitCode: 0,
    });
    expect(await window(frontendStatePath)).toEqual({
      spaces: [homeSpace, { id: 'sp2', name: 'repo@main', folder: repoPath }],
      selectedSpace: 'sp2',
      focusedPane: 'pa2',
      focusHistory: ['pa1', 'pa2'],
      raised: 0,
    });
    expect(await herdrAppCalls()).toEqual([]);
  });

  test('from outside, a focused work brings the Horde window forward', async () => {
    await setupFrontend();
    expect(await runCli(['work', '-t', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\nCreated worktree "repo-parent"\nOpened Herdr app space "repo@parent"\n',
      exitCode: 0,
    });
    expect(await window(frontendStatePath)).toEqual({
      spaces: [
        homeSpace,
        { id: 'sp1', name: 'repo@parent', folder: parentPath },
      ],
      selectedSpace: 'sp1',
      focusedPane: 'pa1',
      focusHistory: ['pa1'],
      raised: 1,
    });
    expect(await herdrAppCalls()).toEqual([]);
  });

  test('without a Horde window, opening fails clearly though the Herdr app is open', async () => {
    await setupFrontend({ window: false });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\n' +
        'Created worktree "repo-parent"\n' +
        'Error: The Herdr app is not open. Open it and retry (horde: no Herdr window at /fake/horde.sock: No such file or directory (os error 2))\n',
      exitCode: 1,
    });

    expect(
      await runCli(['clean', '--no-focus', 'parent', 'repo'], parentPath)
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr:
        'Warning: the Herdr app is not open, so no Herdr app spaces were closed\n' +
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await herdrAppCalls()).toEqual([]);
  });
});
