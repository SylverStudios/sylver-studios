export interface MutationState {
  adrenalineCd: number;
  parasiteCd: number;
  latchId: number;
  latchT: number;
  latchAngle: number;
  latchDrain: number;
  latchLeft: number;
  latchAcc: number;
  latchChunk: number;
  /** Host mass when the bond attached: the drain is a share of it. */
  latchMass: number;
  /** Serial of the current DASH; the DASH that spent its one special contact. */
  dashId: number;
  dashSpent: number;
  /** A body that cannot hurt you until you separate from it (a bond release or a Wake pass), by this time at most. */
  quietId: number;
  quietUntil: number;
  singularityCount: number;
  singularityT: number;
  overdrive: boolean;
  hungry: boolean;
  senseClosing: boolean;
  symbiosisLevel: number;
  /** Big Game: a smaller personal meal primed the next big one. */
  bigPrimed: boolean;
}

export interface VirionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  targetId: number;
  life: number;
}

export function newMutationState(): MutationState {
  return {
    adrenalineCd: 0,
    parasiteCd: 0,
    latchId: 0,
    latchT: 0,
    latchAngle: 0,
    latchDrain: 0,
    latchLeft: 0,
    latchAcc: 0,
    latchChunk: 1,
    latchMass: 0,
    dashId: 0,
    dashSpent: 0,
    quietId: 0,
    quietUntil: 0,
    singularityCount: 0,
    singularityT: 0,
    overdrive: false,
    hungry: false,
    senseClosing: false,
    symbiosisLevel: 1,
    bigPrimed: false,
  };
}
