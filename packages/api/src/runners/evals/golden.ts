import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GoldenCase } from './score';

/** The saved conversations, with their expected outcomes. Rerun them whenever the template changes. */
export function loadGoldenCases(dir = join(__dirname, 'golden')): GoldenCase[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as GoldenCase);
}
