/** Whether this build lets the player switch eras. Set in vite.config.ts, and nowhere else. */
declare const PLAYTEST: boolean;
/** Whether this is the bundle of `pnpm simulate`, which has players of its own. Never true in the game. */
declare const SIMULATED: boolean;
