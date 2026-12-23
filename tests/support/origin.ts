import type { TestInfo } from '@playwright/test';

/* Which server a plan-flow case ran against, said out loud on a pass as well as a failure.
 *
 * The reason this exists: a plan-flow case that defaults to the lite server is green while the
 * served app cannot create a plan at all. A green is only evidence about the server it ran on, so
 * every case in this lane prints its origin and carries it as an annotation. A reader of the log
 * can then see, on the line above a green, which server that green is about. */
export function announceOrigin(testInfo: TestInfo, origin: string, lane: string): void {
  testInfo.annotations.push({ type: 'origin', description: `${lane}: ${origin}` });
  /* Written straight to stdout so it appears in the line reporter's output for a passing test too,
     not only in the failure block. */
  process.stdout.write(`\n[plan-flow] origin ${origin} (${lane})\n`);
}
