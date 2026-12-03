import { afterAll } from 'bun:test';
import { isolateHordeEnvironment } from './utils.ts';

// Test setup - runs before all tests
const restoreHordeEnvironment = isolateHordeEnvironment(process.env);
afterAll(restoreHordeEnvironment);
