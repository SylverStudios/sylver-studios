export interface HitCredit {
  attackId: number;
  cue: "visible" | "edge";
  creditMs: number;
  needMs: number;
  visibleMs: number;
  railMs: number;
  inheritMs: number;
  reversalS: number;
}

export type SimEvent =
  | {
      type: "eat";
      id: number;
      species: string;
      x: number;
      y: number;
      r: number;
      score: number;
      gain: number;
      pounce: boolean;
      frenzy: number;
      byClone: boolean;
      boss: boolean;
    }
  | { type: "grow"; r: number; prevR: number }
  | { type: "tier"; tier: number; prevTier: number }
  | { type: "level"; level: number }
  | { type: "flip"; id: number; edible: boolean }
  | { type: "ripple"; count: number }
  | {
      type: "hit";
      x: number;
      y: number;
      fromX: number;
      fromY: number;
      capsid: number;
      spilled: number;
      byId: number;
      bySpecies: string;
      fatal: boolean;
      /** Unit normal from the player's center toward what struck her. */
      nx?: number;
      ny?: number;
      /** The player's velocity entering the hit, before its knockback. */
      inVx?: number;
      inVy?: number;
      /** The striking body as it touched her, before the hit despawns, repels or freezes it. */
      byVx?: number;
      byVy?: number;
      byMode?: number;
      /** The attacker that fired the striking shot (a hazard with a parent). */
      byParent?: number;
      /** Something else moving the player at impact: an inhale, a vortex or a current, and its displacement. */
      pull?: "inhale" | "vortex" | "current";
      pullBy?: number;
      pullVx?: number;
      pullVy?: number;
      attackId?: number;
      arcId?: number;
      cue?: HitCredit["cue"];
      creditMs?: number;
      needMs?: number;
      visibleMs?: number;
      railMs?: number;
      inheritMs?: number;
      reversalS?: number;
    }
  | {
      type: "death";
      x: number;
      y: number;
      killer: string;
      killerId: number;
      killerX: number;
      killerY: number;
      killerR: number;
    }
  | { type: "revive"; x: number; y: number; radius: number }
  | { type: "heal"; capsid: number }
  | { type: "lunge"; dirX: number; dirY: number }
  | { type: "lungeReady"; charges: number }
  | { type: "graze"; id: number; x: number; y: number; score: number }
  | { type: "frenzy"; stacks: number }
  | { type: "frenzyCallout"; stacks: number }
  | { type: "frenzyEnd"; stacks: number }
  | { type: "lysisWake"; id: number; x: number; y: number; lx: number; ly: number }
  | { type: "lysisDeflect"; id: number; x: number; y: number }
  | {
      type: "dashBrake";
      id: number;
      x: number;
      y: number;
      promised: "bond" | "pass" | "deflect";
    }
  | { type: "shrink"; id: number; x: number; y: number; amount: number; source: string }
  /** A rotifer's inhale took a creature that reached its mouth: gone, worth nothing to anyone. */
  | { type: "swallow"; id: number; by: number; species: string; x: number; y: number; r: number }
  | { type: "molt"; x: number; y: number; radius: number }
  | { type: "feverHeat"; heat: number; x: number; y: number }
  | { type: "tailFork"; x: number; y: number; targets: Array<{ id: number; x: number; y: number }> }
  | { type: "pupClaim"; id: number; x: number; y: number; shrunk: boolean }
  | { type: "pupGo"; id: number }
  | { type: "pupEat"; id: number; x: number; y: number }
  | { type: "pupSpring"; x: number; y: number }
  | { type: "pupScrap"; x: number; y: number; gain: number }
  | { type: "pupSpot"; x: number; y: number; gain: number }
  | {
      type: "payload";
      x: number;
      y: number;
      reach: number;
      targets: Array<{ id: number; x: number; y: number }>;
    }
  | { type: "rushPrime"; id: number; assisted: boolean }
  | { type: "rushEnd"; id: number; reason: "gone" | "turned" | "time" | "lost" }
  | { type: "budSpawn"; x: number; y: number }
  | { type: "budCatch"; id: number; x: number; y: number; r: number; species: string }
  | { type: "budReturn"; x: number; y: number; gain: number; catches: number }
  | { type: "budLost"; x: number; y: number; catches: number }
  | { type: "hiveSend"; x: number; y: number; cx: number; cy: number; pounce: boolean }
  | {
      type: "hiveCatch";
      id: number;
      unit: number;
      x: number;
      y: number;
      r: number;
      species: string;
    }
  | { type: "hiveReturn"; x: number; y: number; gain: number; catches: number }
  | { type: "hiveAbort"; why: "phase" | "late" | "dead"; catches: number }
  | { type: "hostPlant"; x: number; y: number; r: number; carry: number }
  | { type: "hostDecline"; x: number; y: number; why: "edge" | "hazard" }
  | { type: "hostRipen"; x: number; y: number; seen: boolean }
  | { type: "hostOpen"; x: number; y: number; seen: boolean }
  | { type: "hostCash"; x: number; y: number; gain: number; share: number }
  | { type: "hostSettle"; x: number; y: number; gain: number; ripe: boolean }
  | { type: "hostLost"; x: number; y: number; ripe: boolean }
  | { type: "feverVent"; x: number; y: number; r: number }
  | { type: "wakePay"; id: number; x: number; y: number; gain: number }
  | { type: "titanRepel"; id: number; x: number; y: number }
  | { type: "alert"; id: number; x: number; y: number }
  | { type: "huntChase"; id: number }
  | {
      type: "linkTell";
      arc: number;
      actor: number;
      a: number;
      b: number;
      width: number;
      harmless: boolean;
      /** Set when the feed aimed it: across her route, or across a rim rider's lane. */
      target?: "cross" | "rim" | "deny";
    }
  | { type: "linkFire"; arc: number }
  | { type: "linkEnd"; arc: number }
  | { type: "linkCancel"; arc: number }
  | { type: "linkBait"; arc: number; id: number; lured: boolean; edible: boolean }
  | { type: "criticalMass" }
  | { type: "bossSpawn"; id: number; x: number; y: number }
  | {
      type: "bossTelegraph";
      id: number;
      kind: "surge";
      x: number;
      y: number;
      tx: number;
      ty: number;
      /** The attack this tell opens, when it is not the surge itself, and the boss's cast number for it. */
      attack?: "pounce";
      cast?: number;
    }
  /** A boss rush leaves its tell; `kind` names it when it is not a plain surge, `cast` ties it to its tell. */
  | { type: "bossSurge"; id: number; kind?: "engulf" | "pounce" | "reach"; cast?: number }
  /**
   * One step of a boss's arc cast: its tell, its fire (naming the arcs it laid, and the tell it
   * came from when the plan changed), its cancel before fire, and its end once its arcs are gone.
   */
  | {
      type: "bossCast";
      id: number;
      kind: "spokes" | "rings";
      phase: "tell" | "fire" | "cancel" | "end";
      cast: number;
      from?: "spokes" | "rings";
      arcs?: Array<number>;
      reason?: "blocked" | "covered" | "interrupted";
    }
  /**
   * How a boss rush ended: it paid damage, touched without paying (glance), or missed
   * clean (whiff). A whiff names the bank it leaves: "full" when the proof swimmer took
   * two parts, "degraded" when fewer, "none" when no trail fit.
   */
  | {
      type: "bossRush";
      id: number;
      cast: number;
      /** Which committed attack ended: the Engulf rush (when absent) or the Reach arm. */
      kind?: "reach";
      out: "hit" | "glance" | "whiff";
      bank: "" | "full" | "degraded" | "none";
    }
  /** A boss loses size; `lost` is the area (r²) a caught part took, when one did. */
  | {
      type: "bossShrink";
      id: number;
      r: number;
      x: number;
      y: number;
      self?: boolean;
      lost?: number;
    }
  /** An arc touched a boss: a paid bait (with its cast) or a touch that paid nothing. */
  | { type: "bossZap"; id: number; arc: number; paid: boolean; cast?: number; x: number; y: number }
  | {
      type: "bossBait";
      id: number;
      arc: number;
      phase: "offer" | "call" | "standDown";
      reason?: string;
    }
  | { type: "bossSplit"; id: number; x: number; y: number }
  | { type: "bossBloom"; id: number; x: number; y: number }
  | { type: "bossSeeds"; id: number; count: number; x: number; y: number }
  | { type: "bossReabsorb"; id: number; x: number; y: number }
  | {
      type: "partSet";
      boss: number;
      set: number;
      size: number;
      parts: Array<{ id: number; plannedCrossMs?: number }>;
    }
  | {
      type: "partLand";
      id: number;
      set: number;
      landMs: number;
      skinGap: number;
      x: number;
      y: number;
    }
  | {
      type: "partEnd";
      id: number;
      set: number;
      how: "caught" | "expired" | "early" | "withdrawn";
      atMs: number;
      crossedMs?: number;
    }
  | {
      type: "bossEat";
      eaterId: number;
      eater: string;
      preyId: number;
      species: string;
      preyMass: number;
      eaterGain: number;
      bossMassBefore: number;
      bossMassAfter: number;
      x: number;
      y: number;
    }
  | { type: "bossEdible"; id: number; edible: boolean }
  | {
      type: "colonyAttack";
      id: number;
      kind: "streamer" | "burst" | "swarm" | "satellite";
      /** tell: the warning starts; fire: the danger starts; end: the danger is over; cancel: dropped before its danger. */
      phase: "tell" | "fire" | "end" | "cancel";
      x: number;
      y: number;
      lead: number;
    }
  /** The Colony moved on to a later phase, by the swimmer's size. */
  | { type: "colonyPhase"; id: number; phase: number; name: string }
  /**
   * A bud left the Colony's side to crawl to (x, y) and root into a satellite of radius r; the swimmer
   * threatened bud `id` and it stopped at (x, y) to dig in; it rooted, at its spot or where it `dug` in.
   */
  | { type: "colonyPlant"; id: number; x: number; y: number; r: number }
  | { type: "colonyDig"; id: number; x: number; y: number; r: number }
  | { type: "colonyRoot"; id: number; x: number; y: number; r: number; dug: boolean }
  /** The swimmer outgrew the Colony: she broke into \`count\` chunks of radius r that flee until all are eaten. */
  | { type: "colonyBreak"; id: number; x: number; y: number; count: number; r: number }
  | { type: "bossDevour"; id: number; x: number; y: number; r: number }
  | { type: "regenTick" }
  | { type: "cloneEat"; x: number; y: number }
  /** Big Game: a smaller meal primed the mouth, or the big meal after it paid the bonus. */
  | { type: "bigGame"; state: "primed" | "paid" }
  | { type: "chainBurst"; x: number; y: number; count: number }
  | { type: "virionHit"; id: number; x: number; y: number }
  | {
      type: "adrenaline";
      id: number;
      x: number;
      y: number;
      slow: number;
      duration: number;
    }
  | { type: "latch"; id: number; x: number; y: number }
  | { type: "unlatch"; id: number; x: number; y: number }
  | { type: "singularity"; x: number; y: number; count: number }
  | { type: "overdrive"; active: boolean }
  | { type: "hungerTick"; stacks: number }
  /** Weave: a verified close pass stepped her streak to `stacks`; (x, y) is the closest point of the pass. */
  | {
      type: "weave";
      kind: "shot" | "lunge" | "arc" | "engulf" | "reach";
      /** The threat it passed: `c<id>` a creature, `a<id>` an arc, or a boss attack's key. */
      threat: string;
      x: number;
      y: number;
      stacks: number;
    }
  | { type: "symbiosis"; x: number; y: number; healed: boolean }
  | {
      type: "enemyWindup";
      id: number;
      x: number;
      y: number;
      kind: "lunge" | "charge" | "dam" | "reach" | "burst" | "call";
      cast?: number;
    }
  | {
      type: "dishTell";
      id: number;
      kind: "curl" | "fan" | "bow" | "claim" | "inhale";
      x: number;
      y: number;
      side: number;
      target?: "meal" | "exit" | "show" | "lane";
    }
  | { type: "attackLock"; id: number }
  | {
      type: "dishFire";
      id: number;
      kind: "curl" | "fan" | "bow" | "claim" | "inhale";
      x: number;
      y: number;
    }
  | { type: "heldBack"; id: number; x: number; y: number; species: string }
  | {
      type: "tellCancel";
      id: number;
      reason?: "blocked" | "lost-target" | "interrupted" | "stunned" | "phase-end";
    }
  | { type: "threatDebut"; id: number; species: string; x: number; y: number }
  | { type: "enemyLunge"; id: number; x: number; y: number }
  | { type: "damReach"; id: number; x: number; y: number }
  | {
      type: "antibodyFire";
      id: number;
      x: number;
      y: number;
      count: number;
      boss: boolean;
      kind?: "burst" | "call";
      cast?: number;
    }
  | { type: "bossEngulf"; id: number; preyId: number; x: number; y: number }
  /** A missed rush breaks into its parts: their ids once they exist, the shoulder side and how many the proof swimmer took. */
  | {
      type: "bossOverextend";
      id: number;
      x: number;
      y: number;
      exposed: number;
      cast?: number;
      side?: number;
      /** World bearing, from her center, of the shoulder the trail was shed from. */
      bearing?: number;
      proved?: number;
      ids?: Array<number>;
    }
  | { type: "bossRetract"; id: number; ids?: Array<number> }
  | { type: "bossEnrage"; id: number; x: number; y: number };
