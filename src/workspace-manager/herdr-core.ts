import { randomBytes } from 'node:crypto';

// Horde keeps spaces, tabs and splits in this herdr-core document, one per
// machine, and mirrors it live; the name is historical. Repos reads and edits
// it directly, so no window has to be open.
export const LAYOUT_DOCUMENT = 'herdr-app';

const EDIT_RETRIES = 8;

export type Environment = Record<string, string>;

export type CoreSettings = {
  // The `hc` command, resolved on the caller's PATH.
  binary: string;
  environment: Environment;
};

export type JsonObject = Record<string, unknown>;

export type Layout = { value: JsonObject; version: number };

// A failure herdr-core reported, with its kind (`conflict`, `not_found`, …),
// or `unavailable` when `hc` could not be run or answer.
export class CoreError extends Error {
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(line: string): unknown {
  try {
    const parsed: unknown = JSON.parse(line);
    return parsed;
  } catch {
    return undefined;
  }
}

function errorKind(error: JsonObject): string {
  const data = error.data;
  return isRecord(data) && typeof data.kind === 'string' ? data.kind : 'error';
}

type LineReader = () => Promise<string | null>;

function lineReader(stream: ReadableStream<Uint8Array>): LineReader {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return async () => {
    for (;;) {
      const newline = buffer.indexOf('\n');
      if (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        return line;
      }
      const { value, done } = await reader.read();
      if (done) {
        const rest = buffer;
        buffer = '';
        return rest || null;
      }
      buffer += decoder.decode(value, { stream: true });
    }
  };
}

// One `hc connect` session: plain JSON-RPC over stdin and stdout, one
// request per line and one request at a time.
export type HerdrCore = {
  call(method: string, params: JsonObject): Promise<unknown>;
  close(): Promise<void>;
};

function spawnConnect(
  settings: CoreSettings
): Bun.Subprocess<'pipe', 'pipe', 'pipe'> {
  try {
    return Bun.spawn([settings.binary, 'connect'], {
      env: settings.environment,
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
    });
  } catch (error) {
    throw new CoreError(
      'unavailable',
      `cannot run "${settings.binary} connect": ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }
}

async function send(
  proc: Bun.Subprocess<'pipe', 'pipe', 'pipe'>,
  request: JsonObject
): Promise<boolean> {
  try {
    proc.stdin.write(`${JSON.stringify(request)}\n`);
    await proc.stdin.flush();
    return true;
  } catch {
    return false;
  }
}

export function connectToCore(settings: CoreSettings): HerdrCore {
  const proc = spawnConnect(settings);
  const nextLine = lineReader(proc.stdout);
  let nextId = 0;

  const ended = async (method: string): Promise<CoreError> => {
    const stderr = (await new Response(proc.stderr).text()).trim();
    return new CoreError(
      'unavailable',
      `hc connect ended before answering ${method}${stderr ? `: ${stderr}` : ''}`
    );
  };

  return {
    async call(method, params) {
      nextId += 1;
      const id = nextId;
      if (!(await send(proc, { jsonrpc: '2.0', id, method, params }))) {
        throw await ended(method);
      }
      for (;;) {
        const line = await nextLine();
        if (line === null) throw await ended(method);
        const reply = parseJson(line);
        // Events, and replies nobody waits for, go by.
        if (!isRecord(reply) || reply.id !== id) continue;
        if (isRecord(reply.error)) {
          const message =
            typeof reply.error.message === 'string'
              ? reply.error.message
              : 'failed';
          throw new CoreError(errorKind(reply.error), `${method}: ${message}`);
        }
        return reply.result;
      }
    },

    async close() {
      // Ending stdin ends the session; it may already be gone.
      await Promise.resolve(proc.stdin.end()).catch(() => undefined);
      await proc.exited;
    },
  };
}

export async function withCore<T>(
  settings: CoreSettings,
  run: (core: HerdrCore) => Promise<T>
): Promise<T> {
  const core = connectToCore(settings);
  try {
    return await run(core);
  } finally {
    await core.close();
  }
}

function layoutOf(result: unknown): Layout {
  if (!isRecord(result) || typeof result.version !== 'number') {
    throw new CoreError('invalid', 'doc.get returned an invalid reply');
  }
  // An unwritten document reads as null.
  const value = isRecord(result.value) ? result.value : { spaces: [] };
  return { value, version: result.version };
}

export async function readLayout(core: HerdrCore): Promise<Layout> {
  return layoutOf(await core.call('doc.get', { name: LAYOUT_DOCUMENT }));
}

// Applies `change` to a fresh read and writes it at the version read,
// retrying on conflict. `change` edits the raw value in place, so fields
// repos doesn't know survive, and returns what to report. An unchanged value
// is not written.
export async function editLayout<T>(
  core: HerdrCore,
  change: (value: JsonObject) => T
): Promise<T> {
  for (let attempt = 0; attempt < EDIT_RETRIES; attempt += 1) {
    const { value, version } = await readLayout(core);
    const before = JSON.stringify(value);
    const outcome = change(value);
    if (JSON.stringify(value) === before) return outcome;
    try {
      await core.call('doc.set', { name: LAYOUT_DOCUMENT, value, version });
      return outcome;
    } catch (error) {
      if (!(error instanceof CoreError) || error.kind !== 'conflict') {
        throw error;
      }
    }
  }
  throw new CoreError(
    'conflict',
    `the layout kept changing; gave up after ${EDIT_RETRIES} tries`
  );
}

// Ids are a prefix and 128 random bits in hex, never a counter.
export function freshId(prefix: 'sp' | 'tb' | 'p'): string {
  return prefix + randomBytes(16).toString('hex');
}

export function spacesOf(value: JsonObject): JsonObject[] {
  return Array.isArray(value.spaces) ? value.spaces.filter(isRecord) : [];
}

function tabsOf(space: JsonObject): JsonObject[] {
  return Array.isArray(space.tabs) ? space.tabs.filter(isRecord) : [];
}

function terminalsUnder(node: unknown): string[] {
  if (!isRecord(node)) return [];
  const content = node.content;
  const own =
    node.type === 'block' &&
    isRecord(content) &&
    typeof content.terminal === 'string'
      ? [content.terminal]
      : [];
  const children = Array.isArray(node.children) ? node.children : [];
  return [...own, ...children.flatMap(terminalsUnder)];
}

// Every terminal the space's tabs show, in layout order.
export function terminalsOfSpace(space: JsonObject): string[] {
  return tabsOf(space).flatMap((tab) => terminalsUnder(tab.root));
}

export function findSpace(
  value: JsonObject,
  spaceId: string
): JsonObject | undefined {
  return spacesOf(value).find((space) => space.id === spaceId);
}

// Puts a terminal `hc run` returned into a new space, unless a window
// adopted it first under its labels; then it names that space if unnamed.
export function placeInNewSpace(
  value: JsonObject,
  terminal: string,
  space: { id: string; tab: string; name: string; folder: string }
): void {
  const shown = spacesOf(value).find((candidate) =>
    terminalsOfSpace(candidate).includes(terminal)
  );
  if (shown) {
    if (shown.id === space.id) {
      if (!shown.name) shown.name = space.name;
      if (!shown.folder) shown.folder = space.folder;
    }
    return;
  }
  const pane = {
    id: freshId('p'),
    type: 'block',
    content: { terminal },
  };
  const tab = {
    id: space.tab,
    name: '',
    root: { id: space.tab, type: 'row', children: [pane] },
  };
  const existing = findSpace(value, space.id);
  if (existing) {
    const tabs = Array.isArray(existing.tabs) ? existing.tabs : [];
    existing.tabs = [...tabs, tab];
    return;
  }
  const spaces = Array.isArray(value.spaces) ? value.spaces : [];
  value.spaces = [
    ...spaces,
    { id: space.id, name: space.name, folder: space.folder, tabs: [tab] },
  ];
}

// Whether the local layout shows `terminal`, asked synchronously so a
// command's option defaults can depend on it.
export function layoutShowsTerminalSync(
  settings: CoreSettings,
  terminal: string
): boolean {
  const request = `${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'doc.get',
    params: { name: LAYOUT_DOCUMENT },
  })}\n`;
  try {
    const ran = Bun.spawnSync([settings.binary, 'connect'], {
      env: settings.environment,
      stdin: new TextEncoder().encode(request),
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: 5000,
    });
    return ran.stdout
      .toString()
      .split('\n')
      .map(parseJson)
      .some(
        (reply) =>
          isRecord(reply) &&
          reply.id === 1 &&
          'result' in reply &&
          spacesOf(layoutOf(reply.result).value).some((space) =>
            terminalsOfSpace(space).includes(terminal)
          )
      );
  } catch {
    return false;
  }
}

type Ran = { stdout: string; stderr: string; exitCode: number };

async function runHc(settings: CoreSettings, args: string[]): Promise<Ran> {
  try {
    const proc = Bun.spawn([settings.binary, ...args], {
      env: settings.environment,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode };
  } catch (error) {
    throw new CoreError(
      'unavailable',
      `cannot run "${settings.binary} ${args[0]}": ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }
}

// Starts this machine's login shell in `cwd`, detached from the caller, and
// returns its address.
export async function startShell(
  settings: CoreSettings,
  cwd: string,
  labels: Record<string, string>
): Promise<string> {
  const { stdout, stderr, exitCode } = await runHc(settings, [
    'run',
    '--bg',
    '--json',
    '--no-parent',
    '--keep',
    '--cwd',
    cwd,
    ...Object.entries(labels).flatMap(([key, value]) => [
      '--label',
      `${key}=${value}`,
    ]),
  ]);
  const parsed = parseJson(stdout);
  if (exitCode !== 0 || !isRecord(parsed)) {
    const message =
      isRecord(parsed) && typeof parsed.error === 'string'
        ? parsed.error
        : stderr || stdout || `exit code ${exitCode}`;
    throw new CoreError('error', `hc run: ${message}`);
  }
  if (typeof parsed.address !== 'string') {
    throw new CoreError('invalid', 'hc run returned an invalid reply');
  }
  return parsed.address;
}
