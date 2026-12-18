/** Body-part overlays drawn over the strain sheet, in family-mark priority. */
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

/** Live overlays a body carries by its diameter on screen in CSS pixels: under 28 one, under 48 two, else three. */
export function partCap(diameterCss: number): number {
  return diameterCss < 28 ? 1 : diameterCss < 48 ? 2 : 3;
}

/** Twitch Fibers' opacity at rest; full only while a DASH is active. */
export const TWITCH_REST_ALPHA = 0.3;

/** What the overlays read from the run: ranks plus the few live states the frames show. */
export interface PartState {
  stacks: ReadonlyMap<string, number>;
  bigPrimed: boolean;
  pulling: boolean;
  frenzy: number;
}

export interface PartTimers {
  snap: number;
  launched: number;
  fired: number;
}

/** Each overlay's frame for its rank and state, or -1 when the card is not held. */
export function partFrame(id: BodyPartId, s: PartState, timers: PartTimers): number {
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

/** A decision the player is holding: Big Game's primed mouth, or its snap as it pays. */
function armed(id: BodyPartId, frame: number): boolean {
  return id === "gigantism" && frame > 0;
}

/** An effect happening now: Singularity pulling, Adrenaline's save, a Chain burst leaving. */
function active(id: BodyPartId, frame: number): boolean {
  return (
    (id === "singularity" && frame === 1) ||
    (id === "adrenaline" && frame === 1) ||
    (id === "chain" && frame === 2)
  );
}

export interface ShownPart {
  id: BodyPartId;
  frame: number;
}

/**
 * The overlays a swimming body carries, in draw order with the winner last: an armed decision
 * first in priority, then an active pull or save, then one free family mark, cut to the size cap.
 */
export function shownParts(
  s: PartState,
  timers: PartTimers,
  diameterCss: number,
): Array<ShownPart> {
  const held = BODY_PARTS.flatMap((id) => {
    const frame = partFrame(id, s, timers);
    return frame >= 0 ? [{ id, frame }] : [];
  });
  const pick: Array<ShownPart> = [];
  const armedPart = held.find((p) => armed(p.id, p.frame));
  if (armedPart) {
    pick.push(armedPart);
  }
  const activePart = held.find((p) => active(p.id, p.frame));
  if (activePart) {
    pick.push(activePart);
  }
  const mark = held.find((p) => !pick.includes(p));
  if (mark) {
    pick.push(mark);
  }
  return pick.slice(0, partCap(diameterCss)).reverse();
}
