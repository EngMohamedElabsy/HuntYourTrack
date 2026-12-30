/**
 * The shapes the frontend's classic scripts pass to each other.
 *
 * A shape that two scripts share cannot live in either of them: frontend/js files are
 * classic scripts, not modules, so one cannot import a typedef from the other, and
 * repeating it in both would let the two copies drift apart silently - neither file
 * can see the other's copy. This file is included by tsconfig.checkjs.json (types/
 * **\/*.d.ts) and declares its types at the top level, which makes them global: any
 * script in the program can name them in a JSDoc comment.
 *
 * Unlike types/hyt-globals.d.ts this file is written by hand, so it is a shape
 * somebody states and a reader can check, not a print of what the checker inferred.
 */

/**
 * One row of the Done panel: a box the student marked done, or a record from their
 * achievements section.
 *
 * The two kinds share a list, and the fields only one kind carries say which it is:
 * `record` is true on an achievement, and `proofKind` says whether its evidence was
 * checked or is only on file. frontend/js/roadmap-done.js draws the Achievement badge,
 * the evidence line and the absence of a Reopen button from them.
 */
type DoneRow = {
  id: string;
  title: string;
  own: boolean;
  step: boolean;
  layer: number | null;
  layerName: string;
  /** the day it was finished, as the record carries it */
  at: string;
  /** a link to what proves it, or '' */
  proof: string;
  text: string;
  provider: string;
  /** true when the row is an achievement rather than a box marked done */
  record?: boolean;
  /** 'checked', 'attached', or whatever the achievements section says */
  proofKind?: string;
};
