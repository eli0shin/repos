import type { Environment } from './herdr-core.ts';

// Which space or tab is showing lives only in Horde's window, so focus is the
// one thing repos asks Horde's CLI for. Everything else goes through
// herdr-core's layout document.

export type HordeSettings = {
  // The `horde` command, resolved on the caller's PATH.
  binary: string;
  environment: Environment;
};

export type FocusResult =
  | { shown: true }
  | { shown: false; reason: 'not-running' | 'failed'; error: string };

// `horde` exits 2 with this message when no window is open.
const WINDOW_NOT_OPEN = /no Herdr window/;
// Horde reads the layout document after it changes, so a space repos just
// wrote may not be known yet.
const UNKNOWN_SPACE = /no such space/;
const SELECT_ATTEMPTS = 20;
const SELECT_RETRY_MS = 100;

type Ran = { stdout: string; stderr: string; exitCode: number };

async function runHorde(
  settings: HordeSettings,
  args: string[]
): Promise<Ran | { error: string }> {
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
    return {
      error: `cannot run "${settings.binary}": ${
        error instanceof Error ? error.message : 'unknown error'
      }`,
    };
  }
}

function parseJson(value: string): unknown {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed;
  } catch {
    return undefined;
  }
}

function errorOf(ran: Ran): string {
  const parsed = parseJson(ran.stdout);
  return typeof parsed === 'object' &&
    parsed !== null &&
    'error' in parsed &&
    typeof parsed.error === 'string'
    ? parsed.error
    : ran.stderr || ran.stdout || `exit code ${ran.exitCode}`;
}

// `do` takes its arguments as one JSON object, so values are never parsed as
// flags.
export async function selectSpace(
  settings: HordeSettings,
  spaceId: string
): Promise<FocusResult> {
  for (let attempt = 1; ; attempt += 1) {
    const ran = await runHorde(settings, [
      'do',
      'space.select',
      JSON.stringify({ id: spaceId }),
    ]);
    if ('error' in ran) {
      return { shown: false, reason: 'not-running', error: ran.error };
    }
    if (ran.exitCode === 0) return { shown: true };
    const error = errorOf(ran);
    if (WINDOW_NOT_OPEN.test(ran.stderr)) {
      return { shown: false, reason: 'not-running', error };
    }
    if (!UNKNOWN_SPACE.test(error) || attempt === SELECT_ATTEMPTS) {
      return { shown: false, reason: 'failed', error };
    }
    await Bun.sleep(SELECT_RETRY_MS);
  }
}

// Brings the open window forward. Only called after Horde answered, because
// `horde` with no window would open one.
export async function raiseWindow(settings: HordeSettings): Promise<boolean> {
  const ran = await runHorde(settings, []);
  return !('error' in ran) && ran.exitCode === 0;
}
