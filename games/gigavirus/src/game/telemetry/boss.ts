import type { SimEvent } from "../../sim/events.ts";
import type { Counts, EventFields } from "./schema.ts";
import type { Emit, TrackedSim } from "./tracker.ts";

/** Boss parts the player catches: Colony seeds and Macrophage sacs. */
export const PART_SPECIES: ReadonlySet<string> = new Set(["nodule", "lysosome"]);

interface PartSet {
  seq: number;
  size: number;
  phase: string;
  t: number;
  open: Set<number>;
  caught: number;
  expired: number;
  gaps: Array<number>;
  cast?: number;
  side?: number;
  proved?: number;
  catchT: Array<number>;
  hits: number;
  partGap: number;
  swimGap: number;
  bossLoss: number;
  gain: number;
}

/** What a boss tells about the set it is opening, when it says more than a count. */
interface SetNote {
  cast?: number;
  side?: number;
  proved?: number;
  ids?: ReadonlyArray<number>;
}

interface Fight {
  boss: string;
  id: number;
  t0: number;
  phase: string;
  flipT: number | null;
  edible: boolean;
  huntS: number;
  offered: number;
  caught: number;
  missed: number;
  meals: number;
  gain: number;
  hits: Counts;
  states: Counts;
  rushes: Counts;
}

function add(counts: Counts, key: string, n: number): void {
  counts[key] = (counts[key] ?? 0) + n;
}

/**
 * One boss fight: phases, the seed or sac sets the boss offers and what became of
 * each part, what the player ate meanwhile, and how it ended.
 */
export class BossTracker {
  private readonly emit: Emit;
  private fight: Fight | null = null;
  private sets: Array<PartSet> = [];
  private readonly partSet = new Map<number, PartSet>();
  private setSeq = 0;
  /** Colony buds that stopped to dig in, still in their bite window. */
  private readonly digging = new Set<number>();
  /** The set whose catch the boss's next shrink pays for. */
  private lastCatch: PartSet | null = null;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  get active(): boolean {
    return this.fight !== null;
  }

  reset(): void {
    this.fight = null;
    this.sets = [];
    this.partSet.clear();
    this.digging.clear();
    this.setSeq = 0;
  }

  hit(by: string): void {
    if (this.fight) {
      add(this.fight.hits, by, 1);
      for (const set of this.sets) {
        set.hits++;
      }
    }
  }

  frame(sim: TrackedSim, dt: number): void {
    const f = this.fight;
    if (!f) {
      return;
    }
    this.watchSets(sim, f);
    if (sim.boss?.id !== f.id) {
      return;
    }
    add(f.states, sim.boss.stateName(), dt);
    if (f.edible) {
      f.huntS += dt;
    }
  }

  /** How close the open parts, and the player, come to the boss's skin while a set is open. */
  private watchSets(sim: TrackedSim, f: Fight): void {
    const b = sim.creatureById(f.id);
    const p = sim.player;
    if (!b || this.sets.length === 0 || p.r <= 0) {
      return;
    }
    const swim = (Math.hypot(p.x - b.x, p.y - b.y) - b.r - p.r) / p.r;
    for (const set of this.sets) {
      set.swimGap = Math.min(set.swimGap, swim);
      for (const id of set.open) {
        const c = sim.creatureById(id);
        if (c?.alive) {
          set.partGap = Math.min(set.partGap, (Math.hypot(c.x - b.x, c.y - b.y) - b.r) / p.r);
        }
      }
    }
  }

  onEvent(e: SimEvent, sim: TrackedSim): void {
    if (e.type === "bossSpawn") {
      this.begin(sim, e.id);
      return;
    }
    const f = this.fight;
    if (!f) {
      return;
    }
    switch (e.type) {
      case "colonyPlant":
        this.satellite(sim, f, "plant", e);
        break;
      case "colonyRoot":
        this.satellite(sim, f, e.dug ? "dug" : "root", e);
        break;
      case "colonyDig":
        this.digging.add(e.id);
        this.satellite(sim, f, "stop", e);
        break;
      case "eat": {
        if (e.species === "satellite") {
          this.satellite(sim, f, "eat", e);
        } else if (e.species === "satbud") {
          this.satellite(sim, f, this.digging.has(e.id) ? "bite" : "eatBud", e);
        }
        const set = this.partSet.get(e.id);
        if (set) {
          f.caught++;
          set.caught++;
          set.catchT.push(sim.time - set.t);
          set.gain += e.gain;
          this.lastCatch = set;
          this.settlePart(sim, set, e.id, e.x, e.y);
        } else if (
          !e.byClone &&
          !e.boss &&
          e.species !== "spill" &&
          e.species !== sim.stage.moteSpecies &&
          !PART_SPECIES.has(e.species)
        ) {
          f.meals++;
          f.gain += e.gain;
          this.emit("bossMeal", {
            boss: f.boss,
            who: "player",
            prey: e.id,
            species: e.species,
            gain: e.gain,
          });
        }
        break;
      }
      case "bossSplit":
      case "bossBloom":
      case "bossEnrage":
        this.phase(sim, f, e.type.slice(4).toLowerCase());
        break;
      case "bossEdible":
        if (e.id === f.id && e.edible !== f.edible) {
          f.edible = e.edible;
          if (e.edible && f.flipT === null) {
            f.flipT = sim.time - f.t0;
          }
          this.phase(sim, f, e.edible ? "flip" : "unflip");
        }
        break;
      case "bossSeeds":
        f.offered += e.count;
        this.openSet(sim, f, e.count);
        break;
      case "bossOverextend":
        f.offered += e.exposed;
        this.openSet(sim, f, e.exposed, e);
        break;
      case "bossRush":
        add(f.rushes, (e.kind ? `${e.kind}.` : "") + (e.bank === "none" ? "nobank" : e.out), 1);
        break;
      case "bossShrink":
        if (this.lastCatch && e.lost !== undefined) {
          this.lastCatch.bossLoss += e.lost;
        }
        this.lastCatch = null;
        break;
      case "bossEat":
        this.emit("bossMeal", {
          boss: f.boss,
          who: e.eater,
          prey: e.preyId,
          species: e.species,
          gain: e.eaterGain,
        });
        break;
      case "bossReabsorb": {
        const set = this.partSet.get(e.id);
        if (set) {
          f.missed++;
          set.expired++;
          this.settlePart(sim, set, e.id, e.x, e.y);
        }
        break;
      }
      case "bossRetract":
        for (const set of this.sets) {
          for (const id of set.open) {
            const c = sim.creatureById(id);
            f.missed++;
            set.expired++;
            this.settlePart(sim, set, id, c?.x ?? Number.NaN, c?.y ?? Number.NaN);
          }
        }
        break;
      case "bossDevour":
        this.end(sim, "devoured");
        break;
      default:
        break;
    }
  }

  end(sim: TrackedSim, result: string): void {
    const f = this.fight;
    if (!f) {
      return;
    }
    for (const set of this.sets) {
      this.closeSet(sim, set);
    }
    this.fight = null;
    this.emit("bossEnd", {
      boss: f.boss,
      result,
      dur: sim.time - f.t0,
      flipT: f.flipT,
      huntS: f.huntS,
      offered: f.offered,
      caught: f.caught,
      missed: f.missed,
      meals: f.meals,
      gain: f.gain,
      hits: f.hits,
      states: f.states,
      mut: Object.fromEntries(sim.stacks),
      vetoes: { ...sim.boss?.vetoes?.() },
      rushes: f.rushes,
    });
  }

  private begin(sim: TrackedSim, id: number): void {
    this.reset();
    const p = sim.player;
    const boss = sim.creatureById(id);
    let food = 0;
    let foodMass = 0;
    for (const c of sim.creatures) {
      if (
        c.alive &&
        c.edible &&
        c.id !== id &&
        !c.species.hazard &&
        c.species.id !== "spill" &&
        !PART_SPECIES.has(c.species.id)
      ) {
        food++;
        foodMass += c.r * c.r;
      }
    }
    this.fight = {
      boss: sim.stage.bossSpecies,
      id,
      t0: sim.time,
      phase: "fight",
      flipT: null,
      edible: false,
      huntS: 0,
      offered: 0,
      caught: 0,
      missed: 0,
      meals: 0,
      gain: 0,
      hits: {},
      states: {},
      rushes: {},
    };
    this.emit("bossStart", {
      boss: sim.stage.bossSpecies,
      r: p.r,
      mass: p.r * p.r,
      bossR: boss?.r ?? 0,
      bossMass: boss ? boss.r * boss.r : 0,
      food,
      foodMass,
    });
  }

  private satellite(
    sim: TrackedSim,
    f: Fight,
    what: string,
    at: { x: number; y: number; r: number },
  ): void {
    const p = sim.player;
    this.emit("bossSatellite", {
      boss: f.boss,
      what,
      ft: sim.time - f.t0,
      x: at.x,
      y: at.y,
      r: at.r,
      dist: Math.hypot(at.x - p.x, at.y - p.y),
      pr: p.r,
    });
  }

  private phase(sim: TrackedSim, f: Fight, name: string): void {
    if (name !== "unflip") {
      f.phase = name === "flip" ? "hunt" : name;
    }
    this.emit("bossPhase", { boss: f.boss, name, ft: sim.time - f.t0 });
  }

  private openSet(sim: TrackedSim, f: Fight, size: number, note: SetNote = {}): void {
    const set: PartSet = {
      seq: ++this.setSeq,
      size,
      phase: f.phase,
      t: sim.time,
      open: new Set(),
      caught: 0,
      expired: 0,
      gaps: [],
      cast: note.cast,
      side: note.side,
      proved: note.proved,
      catchT: [],
      hits: 0,
      partGap: Number.POSITIVE_INFINITY,
      swimGap: Number.POSITIVE_INFINITY,
      bossLoss: 0,
      gain: 0,
    };
    for (const c of sim.creatures) {
      if (
        c.alive &&
        c.parentId === f.id &&
        PART_SPECIES.has(c.species.id) &&
        !this.partSet.has(c.id) &&
        (note.ids === undefined || note.ids.includes(c.id))
      ) {
        set.open.add(c.id);
        this.partSet.set(c.id, set);
      }
    }
    if (set.open.size > 0) {
      this.sets.push(set);
    }
  }

  private settlePart(sim: TrackedSim, set: PartSet, id: number, x: number, y: number): void {
    set.open.delete(id);
    this.partSet.delete(id);
    const b = this.fight ? sim.creatureById(this.fight.id) : undefined;
    if (b && Number.isFinite(x)) {
      set.gaps.push(Math.hypot(x - b.x, y - b.y) - b.r);
    }
    if (set.open.size === 0) {
      this.closeSet(sim, set);
    }
  }

  private closeSet(sim: TrackedSim, set: PartSet): void {
    this.sets = this.sets.filter((s) => s !== set);
    for (const id of set.open) {
      this.partSet.delete(id);
    }
    const gaps = set.gaps;
    const row: EventFields["bossSet"] = {
      boss: this.fight?.boss ?? sim.stage.bossSpecies,
      set: set.seq,
      size: set.size,
      phase: set.phase,
      caught: set.caught,
      expired: set.expired,
      left: set.open.size,
      settleGap: gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
      dur: sim.time - set.t,
    };
    if (set.cast !== undefined) {
      row.cast = set.cast;
      row.by = this.fight?.id ?? 0;
      row.side = set.side ?? 0;
      row.proved = set.proved ?? 0;
      row.catchT = set.catchT;
      row.hits = set.hits;
      row.partGap = Number.isFinite(set.partGap) ? set.partGap : null;
      row.swimGap = Number.isFinite(set.swimGap) ? set.swimGap : null;
      row.bossLoss = set.bossLoss;
      row.gain = set.gain;
    }
    this.emit("bossSet", row);
  }
}
