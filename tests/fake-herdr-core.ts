import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// A fake of herdr-core's `hc` (`connect` and `run`) that keeps its state in
// one file the tests read.

export type FakeTerminal = {
  cwd: string;
  labels: Record<string, string>;
  state: 'live' | 'finished';
};

export type FakeHerdrCoreState = {
  // herdr-core's `herdr-app` document.
  layout: unknown;
  version: number;
  terminals: Record<string, FakeTerminal>;
  nextTerminal: number;
  // `hc connect` fails as when herdr-core can't be reached.
  unreachable: boolean;
  // Written just before the next doc.set, as another client would.
  interference: unknown;
  // Every command and API method, in order: `run` with its argv,
  // `doc.set`, `terminal.kill t1`, `terminal.label t1 k=v`.
  calls: string[];
};

// Runs after `const statePath`, which createFakeHerdrCore writes above it.
const FAKE_HC_SOURCE = String.raw`
const args = process.argv.slice(2);
const load = async () => Bun.file(statePath).json();
const save = (state) => Bun.write(statePath, JSON.stringify(state));

if (args[0] === 'run') {
  const state = await load();
  state.calls.push(['run', ...args.slice(1)].join(' '));
  const labels = {};
  let cwd = process.cwd();
  for (let i = 1; i < args.length; i += 1) {
    if (args[i] === '--label') {
      const [key, ...value] = args[++i].split('=');
      labels[key] = value.join('=');
    } else if (args[i] === '--cwd') cwd = args[++i];
  }
  const address = 't' + state.nextTerminal++;
  state.terminals[address] = { cwd, labels, state: 'live' };
  await save(state);
  console.log(JSON.stringify({ address, cwd, state: 'live' }));
  process.exit(0);
}
if (args[0] !== 'connect') {
  console.error('fake hc: unsupported ' + args.join(' '));
  process.exit(2);
}
if ((await load()).unreachable) {
  console.error('hc: cannot reach the herdr-core server');
  process.exit(1);
}

const failure = (id, kind, message) => ({ jsonrpc: '2.0', id, error: { code: -32000, message, data: { kind } } });
for await (const line of console) {
  if (!line.trim()) continue;
  const { id, method, params } = JSON.parse(line);
  const state = await load();
  let reply;
  if (method === 'doc.get') {
    reply = { jsonrpc: '2.0', id, result: { value: state.layout, version: state.version } };
  } else if (method === 'doc.set') {
    state.calls.push('doc.set');
    if (state.interference !== null) {
      state.layout = state.interference;
      state.interference = null;
      state.version += 1;
    }
    if (params.version !== state.version) {
      reply = failure(id, 'conflict', 'document "herdr-app" is at version ' + state.version + ', not ' + params.version);
    } else {
      state.layout = params.value;
      state.version += 1;
      reply = { jsonrpc: '2.0', id, result: { version: state.version } };
    }
  } else if (method === 'terminal.get' || method === 'terminal.kill' || method === 'terminal.label') {
    const terminal = state.terminals[params.terminal];
    if (method !== 'terminal.get') {
      const labels = Object.entries(params.labels ?? {}).map(([k, v]) => k + '=' + v);
      state.calls.push([method, params.terminal, ...labels].join(' '));
    }
    if (!terminal) {
      reply = failure(id, 'not_found', 'no terminal "' + params.terminal + '"');
    } else if (method === 'terminal.kill' && terminal.state === 'finished') {
      reply = failure(id, 'finished', params.terminal + ' has finished');
    } else {
      if (method === 'terminal.kill') terminal.state = 'finished';
      if (method === 'terminal.label') {
        for (const [key, value] of Object.entries(params.labels)) {
          if (value === '') delete terminal.labels[key];
          else terminal.labels[key] = value;
        }
      }
      reply = {
        jsonrpc: '2.0',
        id,
        result: { address: params.terminal, cwd: terminal.cwd, state: terminal.state, labels: terminal.labels, foreground: terminal.state === 'live' ? { cwd: terminal.cwd, name: 'zsh', argv: ['zsh'], pid: 1 } : null },
      };
    }
  } else {
    reply = failure(id, 'unknown_method', 'unknown method ' + method);
  }
  await save(state);
  // An event first, which a client must skip.
  console.log(JSON.stringify({ jsonrpc: '2.0', method: 'event', params: {} }));
  console.log(JSON.stringify(reply));
}
`;

export async function createFakeHerdrCore(
  directory: string,
  initial: Partial<FakeHerdrCoreState> = {}
): Promise<{ statePath: string }> {
  await mkdir(directory, { recursive: true });
  const statePath = join(directory, 'herdr-core-state.json');
  const state = {
    layout: initial.layout ?? null,
    version: initial.version ?? (initial.layout === undefined ? 0 : 1),
    terminals: initial.terminals ?? {},
    nextTerminal: initial.nextTerminal ?? 1,
    unreachable: initial.unreachable ?? false,
    interference: initial.interference ?? null,
    calls: initial.calls ?? [],
  } satisfies FakeHerdrCoreState;
  const binary = join(directory, 'hc');
  await Bun.write(
    binary,
    `#!${process.execPath}\nconst statePath = ${JSON.stringify(statePath)};` +
      FAKE_HC_SOURCE
  );
  await chmod(binary, 0o755);
  await Bun.write(statePath, JSON.stringify(state));
  return { statePath };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFakeHerdrCoreState(value: unknown): value is FakeHerdrCoreState {
  return (
    isRecord(value) &&
    typeof value.version === 'number' &&
    isRecord(value.terminals) &&
    Array.isArray(value.calls)
  );
}

export async function readFakeHerdrCoreState(
  statePath: string
): Promise<FakeHerdrCoreState> {
  const state: unknown = await Bun.file(statePath).json();
  if (!isFakeHerdrCoreState(state)) {
    throw new Error('Invalid fake herdr-core state');
  }
  return state;
}

export async function updateFakeHerdrCoreState(
  statePath: string,
  change: (state: FakeHerdrCoreState) => void
): Promise<void> {
  const state = await readFakeHerdrCoreState(statePath);
  change(state);
  await Bun.write(statePath, JSON.stringify(state));
}

// A space as the layout document holds it: one tab showing one terminal.
export function fakeSpace(
  id: string,
  name: string,
  folder: string,
  terminal = `t-${id}`
): Record<string, unknown> {
  return {
    id,
    name,
    folder,
    tabs: [
      {
        id: `tb-${id}`,
        name: '',
        root: {
          id: `tb-${id}`,
          type: 'row',
          children: [{ id: `p-${id}`, type: 'block', content: { terminal } }],
        },
      },
    ],
  };
}

export function liveTerminal(cwd: string, spaceId?: string): FakeTerminal {
  return {
    cwd,
    labels: spaceId
      ? { 'herdr.space': spaceId, 'herdr.tab': `tb-${spaceId}` }
      : {},
    state: 'live',
  };
}
