/** Body-part overlays drawn over the strain sheet, in draw priority: the armed part first. */
export const BODY_PARTS = [
  "gigantism",
  "chain",
  "singularity",
  "receptor",
  "chemotaxis",
  "enzymes",
  "metabolism",
  "twitch",
  "adrenaline",
] as const;

export type BodyPartId = (typeof BODY_PARTS)[number];

/** Below this body diameter on screen, in CSS pixels, only the armed part and one family mark are drawn. */
export const LOD_DIAMETER = 28;

/** What the overlays read from the run: ranks plus the few live states the frames show. */
export interface PartState {
  stacks: ReadonlyMap<string, number>;
  bigPrimed: boolean;
  pulling: boolean;
  frenzy: number;
}

/** Each overlay's frame for its rank and state, or -1 when the card is not held. */
export function partFrame(
  id: BodyPartId,
  s: PartState,
  timers: { snap: number; launched: number; fired: number },
): number {
  const n = s.stacks.get(id) ?? 0;
  if (n <= 0) {
    return -1;
  }
  switch (id) {
    case "gigantism":
      return timers.snap > 0 ? 2 : s.bigPrimed ? 1 : 0;
    case "chain":
      return timers.launched > 0 ? 2 : Math.min(n, 2) - 1;
    case "singularity":
      return s.pulling ? 1 : 0;
    case "receptor":
      return Math.min(n, 2) - 1;
    case "chemotaxis":
      return n <= 2 ? 0 : n <= 4 ? 1 : 2;
    case "adrenaline":
      return timers.fired > 0 ? 1 : 0;
    case "enzymes":
    case "metabolism":
    case "twitch":
      return Math.min(n, 3) - 1;
  }
}

/** The overlays drawn at a projected body diameter: all of them, or at phone-far sizes the first two. */
export function partsAtLod(held: ReadonlyArray<BodyPartId>, diameterPx: number): Array<BodyPartId> {
  return diameterPx < LOD_DIAMETER ? held.slice(0, 2) : [...held];
}
