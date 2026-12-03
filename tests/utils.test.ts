import { describe, expect, test } from 'bun:test';
import { HORDE_ENVIRONMENT_KEYS, isolateHordeEnvironment } from './utils.ts';

describe('isolateHordeEnvironment', () => {
  test('clears and restores all inherited herdr-core and Horde markers', () => {
    const inherited = Object.fromEntries(
      HORDE_ENVIRONMENT_KEYS.map((key) => [key, `${key}-value`])
    );
    const environment = { PATH: '/bin', ...inherited };

    const restore = isolateHordeEnvironment(environment);
    expect(environment).toEqual({ PATH: '/bin' });

    restore();
    expect(environment).toEqual({ PATH: '/bin', ...inherited });
  });
});
