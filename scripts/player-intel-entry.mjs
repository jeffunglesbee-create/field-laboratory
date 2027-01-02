// player-intel-entry.mjs: what the one file the relay runs holds. Player plan step 6 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md).
//
// Two things and nothing else: the reading of the relay's player tables (scripts/player-intel-input.mjs) and the compiled analyses (src/PlayerIntel.fs, read
// from build/PlayerIntel.js, a copy: it says nothing about src/ until the F# has been compiled). scripts/player-intel-bundle.mjs builds the file from here.
import { answer } from './player-intel-input.mjs';
import { recordJson } from '../build/PlayerIntel.js';

export { READS, LEAGUES, CONTEXT, firstReads, choose, secondReads, pointsTable, shotsOf, assemble, answer } from './player-intel-input.mjs';
export { recordJson };

/** One player's record off the tables: `answer` with the compiled analyses. This is what the relay's route calls. */
export const record = (ask, bring) => answer(ask, bring, recordJson);
