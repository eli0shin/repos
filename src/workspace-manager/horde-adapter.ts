import { randomBytes } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { basename, resolve, sep } from 'node:path';
import { print, printError, printStatus } from '../output.ts';
import {
  CoreError,
  editLayout,
  findSpace,
  freshId,
  isRecord,
  layoutShowsTerminalSync,
  placeInNewSpace,
  readLayout,
  spacesOf,
  startShell,
  terminalsOfSpace,
  withCore,
  type CoreSettings,
  type Environment,
  type HerdrCore,
} from './herdr-core.ts';
import type {
  ClosureFocusIntent,
  ClosurePlanOptions,
  ManagedWorkspaceClosurePlan,
  ManagedWorkspaceTarget,
} from './index.ts';
import {
  getCollisionSafeManagedWorkspaceName,
  getManagedWorkspaceName,
} from './name.ts';

// A Managed Workspace is a space in herdr-core's layout document, which Horde
// shows. Repos finds, creates, renames and closes spaces in the document, and
// moves focus through terminal labels: only a Horde window whose shown tab
// holds the caller's terminal acts on them, on whatever device it runs.
type Space = {
  id: string;
  name: string;
  folder: string | null;
  terminals: string[];
  // What Horde calls it: its name, or for an unnamed space, its checkout.
  display: string;
};

type Context = {
  core: CoreSettings;
  currentTerminal?: string;
};

type PlannedClosure = {
  spaceId: string;
  name: string;
  targets: ManagedWorkspaceTarget[];
};

export type HordeAdapterDependencies = {
  environment?: NodeJS.ProcessEnv;
};

function definedEnvironment(source: NodeJS.ProcessEnv): Environment {
  return Object.fromEntries(
    Object.entries(source).filter(
      (entry): entry is [string, string] => entry[1] !== undefined
    )
  );
}

function commandContext(dependencies: HordeAdapterDependencies = {}): Context {
  const source = dependencies.environment ?? process.env;
  const environment = definedEnvironment(source);
  return {
    core: {
      binary: Bun.which('hc', { PATH: source.PATH }) ?? 'hc',
      environment,
    },
    currentTerminal: source.HC_TERMINAL_ID || undefined,
  };
}

// Inside the Workspace Manager means in a herdr-core terminal this machine's
// layout shows. Terminals on other machines, and terminals no space shows,
// carry the same marker but are outside it.
export function isInsideHorde(environment: NodeJS.ProcessEnv): boolean {
  const terminal = environment.HC_TERMINAL_ID;
  if (!terminal) return false;
  const binary = Bun.which('hc', { PATH: environment.PATH });
  if (!binary) return false;
  return layoutShowsTerminalSync(
    { binary, environment: definedEnvironment(environment) },
    terminal
  );
}

function fail(message: string): never {
  printError(`Error: ${message}`);
  process.exit(1);
}

function failOn(error: unknown): never {
  if (error instanceof CoreError) {
    if (error.kind === 'unavailable') {
      fail(`Cannot reach herdr-core (${error.message})`);
    }
    fail(error.message);
  }
  throw error;
}

async function listSpaces(core: HerdrCore): Promise<Space[]> {
  const { value } = await readLayout(core);
  return spacesOf(value).flatMap((raw) => {
    if (typeof raw.id !== 'string') return [];
    const name = typeof raw.name === 'string' ? raw.name : '';
    const folder =
      typeof raw.folder === 'string' && raw.folder ? raw.folder : null;
    return [
      {
        id: raw.id,
        name,
        folder,
        terminals: terminalsOfSpace(raw),
        display: name || basename(folder ?? '') || raw.id,
      },
    ];
  });
}

function spaceShowing(
  spaces: Space[],
  terminal: string | undefined
): Space | undefined {
  return terminal
    ? spaces.find((space) => space.terminals.includes(terminal))
    : undefined;
}

async function canonicalPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    return resolve(path);
  }
}

function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder + sep);
}

// A space belongs to a worktree by its folder. Among several, prefer the one
// repos named, so a space someone opened there by hand is only a fallback.
async function matchSpace(
  spaces: Space[],
  target: ManagedWorkspaceTarget,
  excludedSpaceIds = new Set<string>()
): Promise<Space | null> {
  const targetPath = await canonicalPath(target.worktreePath);
  const names = [
    getManagedWorkspaceName(target.repoName, target.branch),
    getCollisionSafeManagedWorkspaceName(target.repoName, target.branch),
  ];
  const candidates: Space[] = [];
  for (const space of spaces) {
    if (excludedSpaceIds.has(space.id) || !space.folder) continue;
    if ((await canonicalPath(space.folder)) === targetPath) {
      candidates.push(space);
    }
  }
  return (
    candidates.find((space) => names.includes(space.name)) ??
    candidates.at(0) ??
    null
  );
}

async function firstTerminalCwd(
  core: HerdrCore,
  space: Space
): Promise<string | null> {
  const terminal = space.terminals[0];
  if (!terminal) return null;
  try {
    const got = await core.call('terminal.get', { terminal });
    if (!isRecord(got)) return null;
    const foreground = got.foreground;
    if (isRecord(foreground) && typeof foreground.cwd === 'string') {
      return foreground.cwd;
    }
    return typeof got.cwd === 'string' ? got.cwd : null;
  } catch (error) {
    if (error instanceof CoreError && error.kind !== 'unavailable') {
      return null;
    }
    throw error;
  }
}

// A space opened by hand keeps the folder it started in. Unnamed, Horde
// calls it after the checkout its first terminal works in, so the main
// worktree's own space is often one whose first terminal works there, or one
// someone named after the worktree's folder.
async function matchSpaceNamedAfterFolder(
  core: HerdrCore,
  spaces: Space[],
  target: ManagedWorkspaceTarget,
  excludedSpaceIds: Set<string>
): Promise<Space | null> {
  const targetPath = await canonicalPath(target.worktreePath);
  const names = new Set([basename(target.worktreePath), basename(targetPath)]);
  for (const space of spaces) {
    if (excludedSpaceIds.has(space.id)) continue;
    if (space.name) {
      if (names.has(space.name)) return space;
      continue;
    }
    const cwd = await firstTerminalCwd(core, space);
    if (cwd && isWithin(await canonicalPath(cwd), targetPath)) {
      return { ...space, display: basename(target.worktreePath) };
    }
  }
  return null;
}

// The space's first terminal that still runs: the one a label can point a
// window at.
async function firstLiveTerminal(
  core: HerdrCore,
  space: Space
): Promise<string | null> {
  for (const terminal of space.terminals) {
    try {
      const got = await core.call('terminal.get', { terminal });
      if (isRecord(got) && got.state === 'live') return terminal;
    } catch (error) {
      if (!(error instanceof CoreError) || error.kind === 'unavailable') {
        throw error;
      }
    }
  }
  return null;
}

// A `herdr.focus_from` value on a terminal already placed: the caller's
// terminal and a fresh nonce, so asking again is still a change.
function focusRequest(callerTerminal: string): string {
  return `${callerTerminal}#${randomBytes(16).toString('hex')}`;
}

async function renameSpace(
  core: HerdrCore,
  spaceId: string,
  name: string
): Promise<void> {
  await editLayout(core, (value) => {
    const space = findSpace(value, spaceId);
    if (space) space.name = name;
  });
}

// Starts the space's shell labeled with new ids, then puts it into the
// layout, so the space exists whether or not a window is open. With
// `focusFrom`, a window showing that terminal shows the new space.
async function createSpace(
  core: HerdrCore,
  context: Context,
  name: string,
  folder: string,
  focusFrom: string | undefined
): Promise<Space> {
  const space = { id: freshId('sp'), tab: freshId('tb'), name, folder };
  const terminal = await startShell(context.core, folder, {
    'herdr.space': space.id,
    'herdr.tab': space.tab,
    'herdr.seen': '0',
    ...(focusFrom ? { 'herdr.focus_from': focusFrom } : {}),
  });
  await editLayout(core, (value) => placeInNewSpace(value, terminal, space));
  return { id: space.id, name, folder, terminals: [terminal], display: name };
}

function notShownFromHere(name: string): void {
  printStatus(
    `This terminal is not in a Horde space, so space "${name}" is not shown`
  );
}

function noLiveTerminal(name: string): void {
  printStatus(`Horde space "${name}" has no live terminal, so it is not shown`);
}

// Asks a window showing the caller's terminal to show an existing space, by
// labeling the space's first live terminal. A caller already in the space is
// left on its own pane. Refused, it is a warning: the space exists either way.
async function showExistingSpace(
  core: HerdrCore,
  space: Space,
  callerTerminal: string | undefined
): Promise<void> {
  const name = space.display;
  if (!callerTerminal) {
    notShownFromHere(name);
    return;
  }
  if (space.terminals.includes(callerTerminal)) {
    printStatus(`Showing existing Horde space "${name}"`);
    return;
  }
  const terminal = await firstLiveTerminal(core, space);
  if (!terminal) {
    noLiveTerminal(name);
    return;
  }
  try {
    await core.call('terminal.label', {
      terminal,
      labels: { 'herdr.focus_from': focusRequest(callerTerminal) },
    });
    printStatus(`Showing existing Horde space "${name}"`);
  } catch (error) {
    if (!(error instanceof CoreError) || error.kind === 'unavailable') {
      throw error;
    }
    printError(
      `Warning: could not show Horde space "${name}": ${error.message}`
    );
  }
}

// Finds or creates the target's space. With `focus`, a window showing the
// caller's terminal shows it; a caller in no space this machine's layout
// shows gets a status line instead.
async function ensureSpace(
  core: HerdrCore,
  context: Context,
  target: ManagedWorkspaceTarget,
  options: { focus: boolean; excluded?: Set<string> }
): Promise<{ space: Space; existed: boolean }> {
  const excluded = options.excluded ?? new Set<string>();
  const spaces = await listSpaces(core);
  const callerTerminal = spaceShowing(spaces, context.currentTerminal)
    ? context.currentTerminal
    : undefined;
  const canonicalName = getManagedWorkspaceName(target.repoName, target.branch);
  const collisionSafeName = getCollisionSafeManagedWorkspaceName(
    target.repoName,
    target.branch
  );
  const matched = await matchSpace(spaces, target, excluded);
  const canonicalTaken = spaces.some(
    (space) =>
      space.name === canonicalName &&
      space.id !== matched?.id &&
      !excluded.has(space.id)
  );
  const name =
    matched?.name === collisionSafeName || canonicalTaken
      ? collisionSafeName
      : canonicalName;

  if (matched) {
    if (matched.name !== name) await renameSpace(core, matched.id, name);
    const space = { ...matched, name, display: name };
    if (options.focus) await showExistingSpace(core, space, callerTerminal);
    return { space, existed: true };
  }

  // Reused under the name it has, which keeps following its checkout.
  const namedAfterFolder = await matchSpaceNamedAfterFolder(
    core,
    spaces,
    target,
    excluded
  );
  if (namedAfterFolder) {
    if (options.focus) {
      await showExistingSpace(core, namedAfterFolder, callerTerminal);
    }
    return { space: namedAfterFolder, existed: true };
  }

  const created = await createSpace(
    core,
    context,
    name,
    target.worktreePath,
    options.focus ? callerTerminal : undefined
  );
  printStatus(`Opened Horde space "${name}"`);
  if (options.focus && !callerTerminal) notShownFromHere(name);
  return { space: created, existed: false };
}

export async function openWithHorde(
  target: ManagedWorkspaceTarget,
  focus: boolean,
  dependencies: HordeAdapterDependencies = {}
): Promise<void> {
  const context = commandContext(dependencies);
  try {
    await withCore(context.core, (core) =>
      ensureSpace(core, context, target, { focus })
    );
  } catch (error) {
    failOn(error);
  }
}

// Kills the space's terminals, then removes it: a live terminal labeled with
// the space would be adopted back. The current terminal is unlabeled instead
// and killed last, since that ends this command. Labeled `herdr.close_to` in
// the same call, it sends a window showing it to that terminal once the
// space goes.
async function closeSpace(
  core: HerdrCore,
  spaceId: string,
  currentTerminal: string | undefined,
  closeTo: string | undefined,
  closed: () => void
): Promise<void> {
  const space = findSpace((await readLayout(core)).value, spaceId);
  if (!space) {
    closed();
    return;
  }
  const terminals = terminalsOfSpace(space);
  const kill = async (terminal: string): Promise<void> => {
    try {
      await core.call('terminal.kill', { terminal });
    } catch (error) {
      if (
        !(error instanceof CoreError) ||
        !['not_found', 'finished'].includes(error.kind)
      ) {
        throw error;
      }
    }
  };
  const own =
    currentTerminal && terminals.includes(currentTerminal)
      ? currentTerminal
      : undefined;
  for (const terminal of terminals) {
    if (terminal !== own) await kill(terminal);
  }
  if (own) {
    await core.call('terminal.label', {
      terminal: own,
      labels: {
        'herdr.space': '',
        'herdr.tab': '',
        ...(closeTo ? { 'herdr.close_to': closeTo } : {}),
      },
    });
  }
  await editLayout(core, (value) => {
    value.spaces = spacesOf(value).filter(
      (candidate) => candidate.id !== spaceId
    );
  });
  closed();
  if (own) await kill(own);
}

function includesTarget(
  completedTargets: ManagedWorkspaceTarget[] | undefined,
  target: ManagedWorkspaceTarget
): boolean {
  return (
    completedTargets === undefined ||
    completedTargets.some(
      (completed) =>
        completed.repoName === target.repoName &&
        completed.branch === target.branch &&
        completed.worktreePath === target.worktreePath
    )
  );
}

// Without herdr-core, closing warns and closes nothing, so Git worktree
// removal still proceeds.
async function listSpacesForClosure(
  context: Context,
  options: ClosurePlanOptions
): Promise<{ spaces: Space[]; reachable: boolean }> {
  try {
    return {
      spaces: await withCore(context.core, listSpaces),
      reachable: true,
    };
  } catch (error) {
    if (!(error instanceof CoreError) || error.kind !== 'unavailable') {
      failOn(error);
    }
    if (options.mode !== 'preview') {
      printError(
        `Warning: herdr-core is not reachable, so no Horde spaces were closed (${error.message})`
      );
    }
    return { spaces: [], reachable: false };
  }
}

export async function planHordeClosure(
  targets: ManagedWorkspaceTarget[],
  focus: ClosureFocusIntent,
  options: ClosurePlanOptions = {},
  dependencies: HordeAdapterDependencies = {}
): Promise<ManagedWorkspaceClosurePlan> {
  const context = commandContext(dependencies);
  const { spaces, reachable } = await listSpacesForClosure(context, options);

  const closures: PlannedClosure[] = [];
  for (const target of targets) {
    const matched = await matchSpace(spaces, target);
    if (!matched) continue;
    const existing = closures.find((closure) => closure.spaceId === matched.id);
    if (existing) existing.targets.push(target);
    else
      closures.push({
        spaceId: matched.id,
        name: matched.display,
        targets: [target],
      });
  }

  const current = spaceShowing(spaces, context.currentTerminal);
  const currentSpaceId = current?.id;
  const activeClosure = closures.find(
    (closure) => closure.spaceId === currentSpaceId
  );
  if (
    options.mode !== 'preview' &&
    focus.kind === 'preserve' &&
    activeClosure
  ) {
    fail(
      `Cannot clean the active Horde space "${activeClosure.name}" with --no-focus.`
    );
  }

  return {
    async preview(): Promise<void> {
      for (const closure of closures) {
        print(`Would close Horde space "${closure.name}"`);
      }
    },

    async execute(completedTargets): Promise<void> {
      if (options.mode === 'preview') {
        fail('Cannot execute a preview-only Workspace Manager plan');
      }

      const executing = closures.filter((closure) =>
        closure.targets.some((target) =>
          includesTarget(completedTargets, target)
        )
      );
      // Closing the current space ends this command's terminal, so that
      // closure goes last.
      const ordered = [
        ...executing.filter((closure) => closure.spaceId !== currentSpaceId),
        ...executing.filter((closure) => closure.spaceId === currentSpaceId),
      ];

      const workingDirectory =
        focus.kind === 'preserve'
          ? focus.destination.path
          : focus.kind === 'destination'
            ? focus.target.worktreePath
            : focus.candidates[0]?.worktreePath;
      if (workingDirectory) process.chdir(workingDirectory);

      const leaving = executing.find(
        (closure) => closure.spaceId === currentSpaceId
      );
      // Where a window showing this command's terminal goes when its space
      // closes: the main worktree's space of the repo it belongs to.
      const returnTarget = !leaving
        ? undefined
        : focus.kind === 'destination'
          ? focus.target
          : focus.kind === 'automatic'
            ? focus.candidates.find((candidate) =>
                leaving.targets.some(
                  (target) => target.repoName === candidate.repoName
                )
              )
            : undefined;
      // Staying in a space that remains, a focused clean still shows the
      // destination.
      const showDestination =
        focus.kind === 'destination' && !focus.onlyWhenLeaving && !leaving;
      if (!reachable || (ordered.length === 0 && !showDestination)) return;

      try {
        await withCore(context.core, async (core) => {
          const excluded = new Set(executing.map((closure) => closure.spaceId));
          let closeTo: string | undefined;
          if (returnTarget) {
            const destination = await ensureSpace(core, context, returnTarget, {
              focus: false,
              excluded,
            });
            const name = destination.space.display;
            closeTo =
              (await firstLiveTerminal(core, destination.space)) ?? undefined;
            if (!closeTo) noLiveTerminal(name);
            else if (destination.existed) {
              printStatus(`Showing existing Horde space "${name}"`);
            }
          } else if (focus.kind === 'destination' && showDestination) {
            await ensureSpace(core, context, focus.target, {
              focus: true,
              excluded,
            });
          }

          for (const closure of ordered) {
            try {
              await closeSpace(
                core,
                closure.spaceId,
                context.currentTerminal,
                closeTo,
                () => {
                  if (focus.kind === 'automatic') {
                    print(`Closed Horde space "${closure.name}"`);
                  }
                }
              );
            } catch (error) {
              if (!(error instanceof CoreError)) throw error;
              printError(
                `Warning: Failed to close Horde space "${closure.name}": ${error.message}`
              );
            }
          }
        });
      } catch (error) {
        failOn(error);
      }
    },
  };
}
