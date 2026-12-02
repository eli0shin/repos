import { expect } from 'bun:test';
import { mkdir, mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGitCommand } from '../src/git/index.ts';

// Creates a fresh, uniquely named directory under the OS temp dir so
// concurrent or leftover test runs never share paths. The caller removes it.
// Git and process.cwd() report resolved paths, such as /private/var on macOS,
// so the directory is returned resolved for tests that compare paths.
export async function createTempDir(): Promise<string> {
  return realpath(await mkdtemp(join(tmpdir(), 'repos-test-')));
}

export async function createTestRepo(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await runGitCommand(['init'], dir);
  await runGitCommand(['config', 'user.email', 'test@test.com'], dir);
  await runGitCommand(['config', 'user.name', 'Test'], dir);
  await Bun.write(join(dir, 'test.txt'), 'test');
  await runGitCommand(['add', '.'], dir);
  await runGitCommand(['commit', '-m', 'initial'], dir);
}

export function matchString(regex: RegExp): string {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return expect.stringMatching(regex) as unknown as string;
}

export function anyString(): string {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return expect.any(String) as unknown as string;
}

export function anyNumber(): number {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return expect.any(Number) as unknown as number;
}

export function arrayContaining<T>(arr: T[]): T[] {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return expect.arrayContaining(arr) as unknown as T[];
}

export function objectContaining<T extends object>(obj: T): T {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return expect.objectContaining(obj) as unknown as T;
}
