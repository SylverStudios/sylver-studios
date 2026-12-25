import type { CreatePercussion, KitId } from "../contract.ts";

export const createPercussion: CreatePercussion;
/** Renders the kit's drums in small steps, yielding how much is done, 0..1. */
export function prepare(kit: KitId, sampleRate: number): Generator<number>;
