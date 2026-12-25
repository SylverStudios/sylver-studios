import type { KitId } from "../contract.ts";

export const WEAPON_COLORS: Record<string, number>;
/** q = sword or low mace, w = shield or high mace. */
export const WEAPONS: Record<KitId, Record<"q" | "w", Array<string>>>;
