import { spyOn, type Mock } from 'bun:test';

export type MockExit = Mock<(code?: number) => never>;

// A herdr-core terminal's markers, and the window Horde's CLI talks to.
export const HORDE_ENVIRONMENT_KEYS = [
  'HC_TERMINAL_ID',
  'HC_TERMINAL_SOCKET',
  'HC_SCOPE',
  'HORDE_HOME',
] as const;

export function isolateHordeEnvironment(
  environment: Record<string, string | undefined>
): () => void {
  const inherited = new Map<string, string | undefined>();
  for (const key of HORDE_ENVIRONMENT_KEYS) {
    inherited.set(key, environment[key]);
    Reflect.deleteProperty(environment, key);
  }

  return () => {
    for (const key of HORDE_ENVIRONMENT_KEYS) {
      const value = inherited.get(key);
      if (value === undefined) Reflect.deleteProperty(environment, key);
      else environment[key] = value;
    }
  };
}

export function mockProcessExit(): MockExit {
  return spyOn(process, 'exit').mockImplementation((code?: number) => {
    throw new Error(`process.exit(${code})`);
  });
}
