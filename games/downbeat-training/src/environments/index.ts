/** Every place the Groove can be played. The first is the one the game opens in. */
import type { Environment } from "../environment.ts";
import { DUMMY } from "./dummy.ts";
import { LANTERN } from "./lantern.ts";

export const ENVIRONMENTS: Array<Environment> = [DUMMY, LANTERN];
