import fs from 'node:fs';
import path from 'node:path';

/* Where a spec writes its screenshots.
 *
 * Never /downloads. That directory exists in a working sandbox and does not exist on a CI runner,
 * so a spec that writes there passes locally and fails in CI with ENOENT - the worst shape a test
 * can have, because the person who wrote it saw it green. Playwright's own output directory always
 * exists, is cleaned per run, and is uploaded with the run when a job keeps it. */
const DIR = path.join(process.cwd(), 'test-results', 'shots');

export function shot(name: string): string {
  fs.mkdirSync(DIR, { recursive: true });
  return path.join(DIR, name);
}
