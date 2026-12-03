import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { writeConfig } from '../src/config.ts';
import { cloneRepo, runGitCommand } from '../src/git/index.ts';
import { isInsideHorde } from '../src/workspace-manager/horde-adapter.ts';
import { getCollisionSafeManagedWorkspaceName } from '../src/workspace-manager/name.ts';
import {
  createFakeHerdrCore,
  fakeSpace,
  liveTerminal,
  readFakeHerdrCoreState,
  updateFakeHerdrCoreState,
  type FakeHerdrCoreState,
} from './fake-herdr-core.ts';
import { createTempDir, createTestRepo, matchString } from './helpers.ts';

const root = import.meta.dir.replace('/tests', '');
const SPACE_ID = /^sp[0-9a-f]{32}$/;
const TAB_ID = /^tb[0-9a-f]{32}$/;
const PANE_ID = /^p[0-9a-f]{32}$/;

let tempRoot: string;
let testDir: string;
let fakeDir: string;
let seedPath: string;
let remotePath: string;
let repoPath: string;
let configHome: string;
let parentPath: string;
let childPath: string;
let statePath: string;
let homeSpace: SpaceSummary;

type SpaceSummary = {
  id: string;
  name: string;
  folder: string;
  terminals: string[];
};

beforeEach(async () => {
  tempRoot = await createTempDir();
  testDir = join(tempRoot, 'repos-test-horde-cli');
  fakeDir = join(testDir, 'bin');
  seedPath = join(testDir, 'seed');
  remotePath = join(testDir, 'remote.git');
  repoPath = join(testDir, 'repo');
  configHome = join(testDir, 'config');
  parentPath = join(testDir, 'repo-parent');
  childPath = join(testDir, 'repo-child');
  homeSpace = {
    id: 'sp0',
    name: 'home',
    folder: testDir,
    terminals: ['t-home'],
  };
});

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true });
});

async function setup(
  initial: Parameters<typeof createFakeHerdrCore>[1] = {}
): Promise<void> {
  await createTestRepo(seedPath);
  await runGitCommand(['branch', '-M', 'main'], seedPath);
  await runGitCommand(['init', '--bare', remotePath], testDir);
  await runGitCommand(['symbolic-ref', 'HEAD', 'refs/heads/main'], remotePath);
  await runGitCommand(['remote', 'add', 'origin', remotePath], seedPath);
  await runGitCommand(['push', '-u', 'origin', 'main'], seedPath);
  const cloned = await cloneRepo(remotePath, repoPath);
  if (!cloned.success) throw new Error(cloned.error);
  await writeConfig(join(configHome, 'repos', 'config.json'), {
    repos: [{ name: 'repo', url: remotePath, path: repoPath }],
    config: { updateBehavior: 'off' },
  });
  ({ statePath } = await createFakeHerdrCore(fakeDir, {
    layout: { spaces: [fakeSpace('sp0', 'home', testDir, 't-home')] },
    terminals: { 't-home': liveTerminal(testDir, 'sp0') },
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function terminalsUnder(node: unknown): string[] {
  if (!isRecord(node)) return [];
  const content = node.content;
  const own =
    isRecord(content) && typeof content.terminal === 'string'
      ? [content.terminal]
      : [];
  const children = Array.isArray(node.children) ? node.children : [];
  return [...own, ...children.flatMap(terminalsUnder)];
}

function summarize(layout: unknown): SpaceSummary[] {
  if (!isRecord(layout) || !Array.isArray(layout.spaces)) return [];
  return layout.spaces.filter(isRecord).map((space) => ({
    id: String(space.id),
    name: String(space.name),
    folder: String(space.folder),
    terminals: (Array.isArray(space.tabs) ? space.tabs : []).flatMap((tab) =>
      isRecord(tab) ? terminalsUnder(tab.root) : []
    ),
  }));
}

async function world(): Promise<{
  spaces: SpaceSummary[];
  horde: FakeHerdrCoreState['horde'];
}> {
  const state = await readFakeHerdrCoreState(statePath);
  return { spaces: summarize(state.layout), horde: state.horde };
}

async function spaceNamed(name: string): Promise<SpaceSummary> {
  const space = (await world()).spaces.find(
    (candidate) => candidate.name === name
  );
  if (!space) throw new Error(`no space ${name}`);
  return space;
}

const notShown = { running: true, selected: null, raised: 0, misses: 0 };

describe('inside the Workspace Manager', () => {
  test('needs a terminal this machine’s layout shows', async () => {
    await createFakeHerdrCore(fakeDir, {
      layout: { spaces: [fakeSpace('sp0', 'home', testDir, 't1')] },
    });
    const inside = (environment: NodeJS.ProcessEnv): boolean =>
      isInsideHorde({ PATH: fakeDir, ...environment });
    expect([
      inside({ HC_TERMINAL_ID: 't1' }),
      // A terminal no space shows, such as a hidden worker or one on another
      // machine, has the same marker.
      inside({ HC_TERMINAL_ID: 't2' }),
      inside({}),
      inside({ HC_TERMINAL_ID: 't1', PATH: '/nonexistent' }),
      // Legacy Herdr's marker means nothing.
      inside({ HERDR_ENV: '1' }),
    ]).toEqual([true, false, false, false, false]);

    await createFakeHerdrCore(fakeDir, { unreachable: true });
    expect(inside({ HC_TERMINAL_ID: 't1' })).toBe(false);
  });
});

describe.serial('Horde worktree workflow', () => {
  test('work and stack open spaces in the layout without moving focus, and show them on request', async () => {
    await setup();
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: `${parentPath}\n`,
      stderr:
        'Creating worktree for "parent"...\nCreated worktree "repo-parent"\nOpened Horde space "repo@parent"\n',
      exitCode: 0,
    });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: `${parentPath}\n`,
      stderr: '',
      exitCode: 0,
    });
    const state = await readFakeHerdrCoreState(statePath);
    const parent = await spaceNamed('repo@parent');
    expect({
      layout: state.layout,
      terminal: state.terminals.t1,
      calls: state.calls,
      horde: state.horde,
    }).toEqual({
      layout: {
        spaces: [
          fakeSpace('sp0', 'home', testDir, 't-home'),
          {
            id: matchString(SPACE_ID),
            name: 'repo@parent',
            folder: parentPath,
            tabs: [
              {
                id: matchString(TAB_ID),
                name: '',
                root: {
                  id: matchString(TAB_ID),
                  type: 'row',
                  children: [
                    {
                      id: matchString(PANE_ID),
                      type: 'block',
                      content: { terminal: 't1' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      terminal: {
        cwd: parentPath,
        labels: {
          'herdr.space': parent.id,
          'herdr.tab': matchString(TAB_ID),
          'herdr.seen': '0',
        },
        state: 'live',
      },
      calls: [
        `run --bg --json --no-parent --keep --cwd ${parentPath} --label herdr.space=${parent.id} --label herdr.tab=${String(state.terminals.t1.labels['herdr.tab'])} --label herdr.seen=0`,
        'doc.set',
      ],
      horde: notShown,
    });

    expect(await runCli(['work', '-t', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr: 'Showing existing Horde space "repo@parent"\n',
      exitCode: 0,
    });
    // From outside the window, it comes forward.
    expect((await world()).horde).toEqual({
      ...notShown,
      selected: parent.id,
      raised: 1,
    });

    expect(await runCli(['stack', '--no-focus', 'child'], parentPath)).toEqual({
      stdout: `${childPath}\n`,
      stderr:
        'Creating stacked branch "child" from "parent"...\nCreated stacked worktree "repo-child"\nOpened Horde space "repo@child"\n',
      exitCode: 0,
    });
    expect(await world()).toEqual({
      spaces: [
        homeSpace,
        parent,
        {
          id: matchString(SPACE_ID),
          name: 'repo@child',
          folder: childPath,
          terminals: ['t2'],
        },
      ],
      horde: { ...notShown, selected: parent.id, raised: 1 },
    });
  });

  test('inside Horde, work shows a new space by default; a terminal no space shows stays unmanaged', async () => {
    await setup({ horde: { misses: 1 } });
    const featurePath = join(testDir, 'repo-feature');
    expect(
      await runCli(['work', 'feature', 'repo'], root, {
        HC_TERMINAL_ID: 't-home',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "feature"...\nCreated worktree "repo-feature"\nOpened Horde space "repo@feature"\n',
      exitCode: 0,
    });
    const feature = await spaceNamed('repo@feature');
    // Horde had not read the new layout yet the first time.
    expect(await world()).toEqual({
      spaces: [
        homeSpace,
        {
          id: matchString(SPACE_ID),
          name: 'repo@feature',
          folder: featurePath,
          terminals: ['t1'],
        },
      ],
      horde: { ...notShown, selected: feature.id },
    });

    const otherPath = join(testDir, 'repo-other');
    expect(
      await runCli(['work', 'other', 'repo'], root, { HC_TERMINAL_ID: 't7' })
    ).toEqual({
      stdout: `${otherPath}\n`,
      stderr:
        'Creating worktree for "other"...\nCreated worktree "repo-other"\n',
      exitCode: 0,
    });
    expect((await world()).spaces).toHaveLength(2);
  });

  test('a write that loses to another client is redone on the fresh layout, keeping fields repos does not know', async () => {
    const extra = { keep: ['me'] };
    const home = { ...fakeSpace('sp0', 'home', testDir, 't-home'), extra };
    const other = fakeSpace('sp5', 'other', '/elsewhere', 't5');
    await setup({
      layout: { spaces: [home], extra },
      interference: { spaces: [home, other], extra },
    });
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: `${parentPath}\n`,
      stderr:
        'Creating worktree for "parent"...\nCreated worktree "repo-parent"\nOpened Horde space "repo@parent"\n',
      exitCode: 0,
    });
    const state = await readFakeHerdrCoreState(statePath);
    expect({
      extra: isRecord(state.layout) ? state.layout.extra : undefined,
      home:
        isRecord(state.layout) && Array.isArray(state.layout.spaces)
          ? state.layout.spaces[0]
          : undefined,
      spaces: summarize(state.layout).map(({ id, name }) => ({ id, name })),
      calls: state.calls.filter((call) => call === 'doc.set'),
    }).toEqual({
      extra,
      home,
      spaces: [
        { id: 'sp0', name: 'home' },
        { id: 'sp5', name: 'other' },
        { id: matchString(SPACE_ID), name: 'repo@parent' },
      ],
      calls: ['doc.set', 'doc.set'],
    });
  });

  test('clean keeps the active space with --no-focus, and otherwise shows the destination, then closes it last', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);
    const parent = await spaceNamed('repo@parent');
    // A second pane in the space, and the one this command runs in.
    await updateFakeHerdrCoreState(statePath, (state) => {
      const layout = state.layout;
      if (!isRecord(layout) || !Array.isArray(layout.spaces)) return;
      const space: unknown = layout.spaces[1];
      if (!isRecord(space) || !Array.isArray(space.tabs)) return;
      const tab: unknown = space.tabs[0];
      if (!isRecord(tab) || !isRecord(tab.root)) return;
      const children = Array.isArray(tab.root.children)
        ? tab.root.children
        : [];
      tab.root.children = [
        ...children,
        { id: 'p-agent', type: 'block', content: { terminal: 't-agent' } },
      ];
      state.terminals['t-agent'] = liveTerminal(parentPath, parent.id);
      state.calls = [];
    });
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
        'Error: Cannot clean the active Horde space "repo@parent" with --no-focus.\n',
      exitCode: 1,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(true);

    expect(
      await runCli(['clean', 'parent', 'repo'], parentPath, inParentSpace)
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\nOpened Horde space "repo@main"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
    const main = await spaceNamed('repo@main');
    const state = await readFakeHerdrCoreState(statePath);
    expect({
      ...(await world()),
      calls: state.calls,
      own: state.terminals.t1,
    }).toEqual({
      spaces: [
        homeSpace,
        {
          id: matchString(SPACE_ID),
          name: 'repo@main',
          folder: repoPath,
          terminals: ['t2'],
        },
      ],
      // Inside the window, it is not raised.
      horde: { ...notShown, selected: main.id },
      calls: [
        matchString(/^run --bg .* --cwd \S+\/repo --label herdr\.space=/),
        'doc.set',
        `horde do space.select {"id":"${main.id}"}`,
        'terminal.kill t-agent',
        // The command's own terminal is taken out of the space so no window
        // adopts it back, and ends last.
        'terminal.label t1 herdr.space= herdr.tab=',
        'doc.set',
        'terminal.kill t1',
      ],
      own: {
        cwd: parentPath,
        labels: { 'herdr.seen': '0' },
        state: 'finished',
      },
    });
  });

  test('an indexed clean from another space keeps focus where it is', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);

    expect(
      await runCli(['clean', '-i', '1', 'repo'], repoPath, {
        HC_TERMINAL_ID: 't-home',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
    expect(await world()).toEqual({ spaces: [homeSpace], horde: notShown });
  });

  test('leaving the cleaned space shows the unnamed space whose first terminal works in the main worktree', async () => {
    // Opened by hand from home, so its folder is home, and Horde calls it
    // after the checkout its terminal works in.
    const byHand = fakeSpace('sp9', '', testDir, 't9');
    await setup({
      layout: {
        spaces: [fakeSpace('sp0', 'home', testDir, 't-home'), byHand],
      },
      terminals: {
        't-home': liveTerminal(testDir, 'sp0'),
        t9: liveTerminal(join(repoPath, 'src'), 'sp9'),
      },
      nextTerminal: 1,
    });
    await runCli(['work', '--no-focus', 'parent', 'repo']);

    expect(
      await runCli(['clean', '-i', '1', 'repo'], parentPath, {
        HC_TERMINAL_ID: 't1',
      })
    ).toEqual({
      stdout: '',
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\nShowing existing Horde space "repo"\n',
      exitCode: 0,
    });
    expect(await world()).toEqual({
      spaces: [
        homeSpace,
        { id: 'sp9', name: '', folder: testDir, terminals: ['t9'] },
      ],
      horde: { ...notShown, selected: 'sp9' },
    });
  });

  test('cleanup previews and closes the stale-worktree space', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);
    await runGitCommand(['push', '-u', 'origin', 'parent'], parentPath);
    await runGitCommand(['push', 'origin', '--delete', 'parent'], repoPath);

    expect(await runCli(['cleanup', '--dry-run', '--tmux'], repoPath)).toEqual({
      stdout:
        'Would remove repo/parent (upstream deleted)\n\nWould remove 1 worktree(s) (1 upstream deleted)\nWould close Horde space "repo@parent"\n',
      stderr: '',
      exitCode: 0,
    });
    expect((await world()).spaces).toHaveLength(2);

    expect(await runCli(['cleanup', '--tmux'], repoPath)).toEqual({
      stdout:
        'Removed repo/parent (upstream deleted)\n\nRemoved 1 worktree(s) (1 upstream deleted)\nClosed Horde space "repo@parent"\n',
      stderr: '',
      exitCode: 0,
    });
    const state = await readFakeHerdrCoreState(statePath);
    expect({
      ...(await world()),
      parentShell: state.terminals.t1.state,
    }).toEqual({
      spaces: [homeSpace],
      horde: notShown,
      parentShell: 'finished',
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
      stderr: 'Opened Horde space "repo@feature-x"\n',
      exitCode: 0,
    });
    const collisionSafe = getCollisionSafeManagedWorkspaceName(
      'repo',
      'feature/x'
    );
    expect(
      await runCli(['work', '--no-focus', 'feature/x', 'repo'], repoPath)
    ).toEqual({
      stdout: `${slashPath}\n`,
      stderr:
        'Creating worktree for "feature/x"...\n' +
        'Created worktree "repo-feature-x"\n' +
        `Opened Horde space "${collisionSafe}"\n`,
      exitCode: 0,
    });
    expect(
      (await world()).spaces.map(({ name, folder }) => ({ name, folder }))
    ).toEqual([
      { name: 'home', folder: testDir },
      { name: 'repo@feature-x', folder: repoPath },
      { name: collisionSafe, folder: slashPath },
    ]);
  });

  test('without Horde running, spaces still open and close, and showing one is a status line', async () => {
    await setup({ horde: { running: false } });
    expect(await runCli(['work', '-t', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\n' +
        'Created worktree "repo-parent"\n' +
        'Opened Horde space "repo@parent"\n' +
        'Horde is not running, so space "repo@parent" is not shown\n',
      exitCode: 0,
    });
    const parent = await spaceNamed('repo@parent');
    expect((await world()).spaces).toEqual([
      homeSpace,
      {
        id: parent.id,
        name: 'repo@parent',
        folder: parentPath,
        terminals: ['t1'],
      },
    ]);

    expect(
      await runCli(['clean', '--no-focus', 'parent', 'repo'], parentPath)
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr:
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
    expect((await world()).spaces).toEqual([homeSpace]);
  });

  test('without herdr-core, opening fails clearly and cleaning still removes the worktree', async () => {
    await setup({ unreachable: true });
    const unreachable =
      'hc connect ended before answering doc.get: hc: cannot reach the herdr-core server';
    const warning = `Warning: herdr-core is not reachable, so no Horde spaces were closed (${unreachable})\n`;
    expect(await runCli(['work', '--no-focus', 'parent', 'repo'])).toEqual({
      stdout: '',
      stderr:
        'Creating worktree for "parent"...\n' +
        'Created worktree "repo-parent"\n' +
        `Error: Cannot reach herdr-core (${unreachable})\n`,
      exitCode: 1,
    });

    expect(
      await runCli(['clean', '--no-focus', 'parent', 'repo'], parentPath)
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr:
        warning +
        'Removing worktree for "parent"...\nRemoved worktree "repo-parent"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);

    // A focused clean doesn't try to show the main worktree's space either.
    // No workspace flags outside Horde: only the worktree.
    await runCli(['work', 'other', 'repo']);
    const otherPath = join(testDir, 'repo-other');
    expect(await runCli(['clean', '-t', 'other', 'repo'], otherPath)).toEqual({
      stdout: '',
      stderr:
        warning +
        'Removing worktree for "other"...\nRemoved worktree "repo-other"\n',
      exitCode: 0,
    });
    expect(await Bun.file(join(otherPath, 'test.txt')).exists()).toBe(false);
  });

  test('without hc on PATH, cleaning warns and still prints where to go', async () => {
    await setup();
    await runCli(['work', '--no-focus', 'parent', 'repo']);
    const gitOnly = join(testDir, 'git-only');
    await Bun.write(join(gitOnly, '.keep'), '');
    const git = Bun.which('git');
    if (!git) throw new Error('git is not on PATH');
    await symlink(git, join(gitOnly, 'git'));
    await symlink(process.execPath, join(gitOnly, 'bun'));

    expect(
      await runCli(['clean', '--no-focus', 'parent', 'repo'], parentPath, {
        PATH: gitOnly,
      })
    ).toEqual({
      stdout: `${repoPath}\n`,
      stderr: matchString(
        /^Warning: herdr-core is not reachable, so no Horde spaces were closed \(cannot run "hc connect": [^\n]+\)\nRemoving worktree for "parent"\.\.\.\nRemoved worktree "repo-parent"\n$/
      ),
      exitCode: 0,
    });
    expect(await Bun.file(join(parentPath, 'test.txt')).exists()).toBe(false);
  });
});
