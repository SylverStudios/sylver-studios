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
  /** The one body and outcome the last DASH promised at its press, kept until this time; 0 for none. */
  planId: number;
  planKind: "bond" | "pass" | "deflect";
  planUntil: number;
  /** The stick held at that press, which the Wake proof's landing route must keep clear on. */
  planStickX: number;
  planStickY: number;
  /** A body that cannot hurt you until you separate from it (a bond release or a Wake pass), by this time at most. */
  quietId: number;
  quietUntil: number;
  /** The quiet body is solid but harmless until its time, even once you separate (a brake or deflect). */
  quietHold: boolean;
  singularityCount: number;
  singularityT: number;
  overdrive: boolean;
  hungry: boolean;
  /** Weave: a bridge earned since the last personal meal, whether it is holding the streak now, and for how long. */
  weaveBridge: boolean;
  weaveEarned: boolean;
  weaveHolding: boolean;
  weaveHoldT: number;
  senseClosing: boolean;
  symbiosisLevel: number;
  /** Fever: pores lit by spent DASHes; at MT.fever.heat the next one vents. */
  feverHeat: number;
  /** A Wake pass that pays once you separate on the far side of this body; 0 for none. */
  passId: number;
  /** The pass's DASH direction: it pays only once you are out on that side. */
  passAx: number;
  passAy: number;
  /** Phagocyte Pup: where it swims, the one cell it claimed (0 for none), when, and whether it is going. */
  pupX: number;
  pupY: number;
  pupClaim: number;
  pupClaimAt: number;
  /** The claim came from a shrink, not your own outgrowth. */
  pupShrunk: boolean;
  pupGoing: boolean;
  /** You turned the stick toward the claim inside the head start and have kept it there. */
  pupCommit: boolean;
  /** The unpaid spring toward a DASH's first bite: the spot just outside your rim on the bite's side, from your centre, and the time left on it (0 for none). */
  pupSpringX: number;
  pupSpringY: number;
  pupSpringT: number;
  /** The scrap trial: a bite waiting on this step's claims, then the scrap the pup swims for (life 0 for none). */
  pupScrapPending: boolean;
  pupScrapAt: number;
  pupScrapX: number;
  pupScrapY: number;
  pupScrapGain: number;
  pupScrapLife: number;
  /** Outgrowth Rush: the primed target (0 for none) and the time left on it. */
  /** Budding: where this DASH took off, the bud (life 0 for none), what it is chasing and the catches it carries. */
  budTakeoffX: number;
  budTakeoffY: number;
  budTakeoffDash: number;
  budX: number;
  budY: number;
  budLife: number;
  budHome: boolean;
  budHomeT: number;
  budTarget: number;
  budCatches: number;
  budCargo: number;
  rushId: number;
  rushT: number;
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
    planId: 0,
    planKind: "deflect",
    planUntil: 0,
    planStickX: 0,
    planStickY: 0,
    quietId: 0,
    quietUntil: 0,
    quietHold: false,
    singularityCount: 0,
    singularityT: 0,
    overdrive: false,
    hungry: false,
    weaveBridge: false,
    weaveEarned: false,
    weaveHolding: false,
    weaveHoldT: 0,
    senseClosing: false,
    symbiosisLevel: 1,
    feverHeat: 0,
    passId: 0,
    passAx: 0,
    passAy: 0,
    pupX: 0,
    pupY: 0,
    pupClaim: 0,
    pupClaimAt: 0,
    pupShrunk: false,
    pupGoing: false,
    pupCommit: false,
    pupSpringX: 0,
    pupSpringY: 0,
    pupSpringT: 0,
    pupScrapPending: false,
    pupScrapAt: 0,
    pupScrapX: 0,
    pupScrapY: 0,
    pupScrapGain: 0,
    pupScrapLife: 0,
    budTakeoffX: 0,
    budTakeoffY: 0,
    budTakeoffDash: -1,
    budX: 0,
    budY: 0,
    budLife: 0,
    budHome: false,
    budHomeT: 0,
    budTarget: 0,
    budCatches: 0,
    budCargo: 0,
    rushId: 0,
    rushT: 0,
    bigPrimed: false,
  };
}
