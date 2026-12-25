/** Body-part overlays drawn over the strain sheet, in family-mark priority. */
export const BODY_PARTS = [
  "gigantism",
  "parasite",
  "lysis",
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
  /** What a DASH pressed now would do at its first red contact (see Sim.dashPreview). */
  dash: "bond" | "pass" | "deflect" | null;
  latched: boolean;
  /** Recovering after a brake or deflect (see Sim.recovering). */
  recovering: boolean;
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
    case "parasite":
      return s.latched ? 2 : s.dash === "bond" ? 1 : 0;
    case "lysis":
      return s.dash === "pass" ? 1 : s.recovering || s.dash === "deflect" ? 2 : 0;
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

/** A decision the player is holding: Big Game's primed mouth or its snap, Bond's armed barb, Wake's pass or deflect read. */
function armed(id: BodyPartId, frame: number): boolean {
  return (
    (id === "gigantism" && frame > 0) ||
    (id === "parasite" && frame === 1) ||
    (id === "lysis" && frame > 0)
  );
}

/** An effect happening now: Singularity pulling, Adrenaline's save, a Chain burst leaving, a brake's recovery. */
function active(id: BodyPartId, frame: number, s: PartState): boolean {
  return (
    (s.recovering && (id === "lysis" || id === "parasite")) ||
    (id === "singularity" && frame === 1) ||
    (id === "adrenaline" && frame === 1) ||
    (id === "parasite" && frame === 2) ||
    (id === "chain" && frame === 2)
  );
}

/** Passive marks drawn across the front arc, where Lysis Wake's pass gap reads. */
const FRONT_PASSIVE: ReadonlySet<BodyPartId> = new Set(["chemotaxis", "receptor"]);

export interface ShownPart {
  id: BodyPartId;
  frame: number;
}

/**
 * The overlays a swimming body carries, in draw order with the winner last: an armed decision
 * first in priority, then an active pull or save, then one free family mark, cut to the size cap.
 * While Lysis Wake reads a pass, the passive front marks (whiskers, lips) stay out of the pass gap.
 */
export function shownParts(
  s: PartState,
  timers: PartTimers,
  diameterCss: number,
): Array<ShownPart> {
  const passing = s.dash === "pass" && (s.stacks.get("lysis") ?? 0) > 0;
  const held = BODY_PARTS.flatMap((id) => {
    if (passing && FRONT_PASSIVE.has(id)) {
      return [];
    }
    const frame = partFrame(id, s, timers);
    return frame >= 0 ? [{ id, frame }] : [];
  });
  const pick: Array<ShownPart> = [];
  const armedPart = held.find((p) => armed(p.id, p.frame));
  if (armedPart) {
    pick.push(armedPart);
  }
  const activePart = held.find((p) => !pick.includes(p) && active(p.id, p.frame, s));
  if (activePart) {
    pick.push(activePart);
  }
  const mark = held.find((p) => !pick.includes(p));
  if (mark) {
    pick.push(mark);
  }
  return pick.slice(0, partCap(diameterCss)).reverse();
}

/** The furthest Chemotaxis whiskers bend off the body's front toward the prey they draw, in radians. */
export const WHISKER_BEND = 0.45;

/** The whiskers' bend toward the drawn prey at `preyAngle` (world radians) on a body facing `facing`; 0 with none. */
export function whiskerBend(preyAngle: number | null, facing: number): number {
  if (preyAngle === null) {
    return 0;
  }
  const d = Math.atan2(Math.sin(preyAngle - facing), Math.cos(preyAngle - facing));
  return Math.max(-WHISKER_BEND, Math.min(WHISKER_BEND, d));
}
