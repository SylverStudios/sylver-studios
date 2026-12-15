import { clamp, len, lerp } from "./math.ts";
import type { Rng } from "./rng.ts";
import { bodyRadius, speciesById } from "./species.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, DirectorTuning, SpeciesDef, StageDef, ViewRect } from "./types.ts";

export interface DirectorHost {
  stage: StageDef;
  arenaR: number;
  creatures: ReadonlyArray<Creature>;
  playerX: number;
  playerY: number;
  playerR: number;
  edibleR: number;
  progress: number;
  view: ViewRect;
  bossActive: boolean;
  hunterBias?: number;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
  despawn(c: Creature): void;
  newGroupId(): number;
}

const PASSIVE_BEHAVIORS: ReadonlySet<string> = new Set([
  "inert",
  "drift",
  "skittish",
  "school",
  "spill",
  "bud",
  "nodule",
  "colony",
]);

export function isHunter(def: SpeciesDef): boolean {
  return def.aware && !def.hazard && def.spawnWeight > 0 && !PASSIVE_BEHAVIORS.has(def.behavior);
}

const VARIANCE_MIN = 0.8;
const VARIANCE_MAX = 1.25;

export class Director {
  private spawnBudget = 0;
  private cullTimer = 0;
  private baseViewArea = 0;
  private merged: DirectorTuning | null = null;
  readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  tuning(host: DirectorHost): DirectorTuning {
    if (!this.merged) {
      this.merged = { ...TUNING.director, ...host.stage.director };
    }
    return this.merged;
  }

  targetPopulation(host: DirectorHost): number {
    const t = this.tuning(host);
    const area = Math.max(1, host.view.w * host.view.h);
    if (this.baseViewArea === 0) {
      this.baseViewArea = area;
    }
    const scale = Math.pow(area / this.baseViewArea, t.populationAreaExp);
    let target = Math.min(t.maxPopulation, Math.round(t.basePopulation * Math.max(1, scale)));
    if (host.bossActive) {
      target = Math.round(target * t.bossPopulationScale);
    }
    return target;
  }

  largerShare(host: DirectorHost): number {
    const t = this.tuning(host);
    if (host.bossActive) {
      return 0.08;
    }
    return lerp(t.largerShareStart, t.largerShareEnd, clamp(host.progress, 0, 1));
  }

  populate(host: DirectorHost): void {
    const target = this.targetPopulation(host);
    let guard = 0;
    while (this.countPopulation(host) < target && guard++ < target * 3) {
      this.spawnOne(host, true);
    }
  }

  update(host: DirectorHost, dt: number, spawning: boolean): void {
    const t = this.tuning(host);
    this.cullTimer -= dt;
    if (this.cullTimer <= 0) {
      this.cullTimer = 0.25;
      this.cull(host);
    }
    if (!spawning) {
      return;
    }
    this.ensureEdibleNearby(host);
    const population = this.countPopulation(host);
    const target = this.targetPopulation(host);
    if (population >= target) {
      this.spawnBudget = 0;
      return;
    }
    this.spawnBudget += dt * t.spawnPerSecond;
    while (this.spawnBudget >= 1 && this.countPopulation(host) < target) {
      this.spawnBudget -= 1;
      this.spawnOne(host, false);
    }
  }

  countPopulation(host: DirectorHost): number {
    let n = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species.spawnWeight > 0 && c.lifetime === Infinity) {
        n++;
      }
    }
    return n;
  }

  private countAlive(host: DirectorHost, speciesId: string): number {
    let n = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species.id === speciesId) {
        n++;
      }
    }
    return n;
  }

  chooseSpecies(host: DirectorHost, desiredR: number): { def: SpeciesDef; r: number } | undefined {
    const ladder = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter((def) => def.id !== host.stage.moteSpecies);
    const open = ladder.filter((def) => this.countAlive(host, def.id) < def.maxAlive);
    if (open.length === 0) {
      return undefined;
    }
    const fits = open.filter((def) => {
      const b = bodyRadius(def);
      return desiredR >= b * VARIANCE_MIN && desiredR <= b * VARIANCE_MAX;
    });
    let def: SpeciesDef | undefined;
    if (fits.length > 0) {
      def = this.rng.weighted(fits, (d) => d.spawnWeight);
    } else {
      let best = Infinity;
      for (const d of open) {
        const b = bodyRadius(d);
        const diff = Math.abs(Math.log(desiredR / b));
        if (diff < best) {
          best = diff;
          def = d;
        }
      }
    }
    if (!def) {
      return undefined;
    }
    const b = bodyRadius(def);
    const variance = clamp(desiredR / b, VARIANCE_MIN, VARIANCE_MAX) * this.rng.range(0.97, 1.03);
    return { def, r: b * clamp(variance, VARIANCE_MIN, VARIANCE_MAX) };
  }

  chooseHunter(host: DirectorHost): { def: SpeciesDef; r: number } | undefined {
    const hunters = host.stage.ladder
      .flatMap((id) => speciesById(id) ?? [])
      .filter(
        (def) =>
          isHunter(def) &&
          bodyRadius(def) * VARIANCE_MAX > host.edibleR * 1.02 &&
          this.countAlive(host, def.id) < def.maxAlive,
      );
    if (hunters.length === 0) {
      return undefined;
    }
    const def = this.rng.weighted(hunters, (d) => d.spawnWeight);
    if (!def) {
      return undefined;
    }
    const b = bodyRadius(def);
    const r = clamp(
      b * this.rng.range(VARIANCE_MIN, VARIANCE_MAX),
      host.edibleR * 1.02,
      b * VARIANCE_MAX,
    );
    return { def, r };
  }

  desiredRadius(host: DirectorHost, larger: boolean): number {
    const pr = host.playerR;
    if (larger) {
      const ratio = 1.1 + Math.pow(this.rng.next(), 1.5) * 1.9;
      return Math.max(host.edibleR * 1.02, pr * ratio);
    }
    const ratio = host.bossActive
      ? 0.15 + this.rng.next() * 0.22
      : 0.32 + Math.pow(this.rng.next(), 0.75) * 0.6;
    return Math.min(host.edibleR * 0.96, pr * ratio);
  }

  spawnOne(host: DirectorHost, initial: boolean): void {
    const t = this.tuning(host);
    const mote = speciesById(host.stage.moteSpecies);
    if (!mote) {
      return;
    }
    const moteR = bodyRadius(mote);
    const moteUseful = moteR >= host.playerR * 0.2;
    if (
      moteUseful &&
      this.rng.chance(t.moteShare) &&
      this.countAlive(host, mote.id) < mote.maxAlive
    ) {
      const pos = this.findSpawnPoint(host, moteR, initial, false);
      if (pos) {
        host.spawnCreature(mote, pos.x, pos.y, moteR * this.rng.range(0.85, 1.2), 0);
      }
      return;
    }
    const larger = this.rng.chance(this.largerShare(host));
    const hunter =
      larger && (host.hunterBias ?? 0) > 0 && this.rng.chance(host.hunterBias ?? 0)
        ? this.chooseHunter(host)
        : undefined;
    const choice = hunter ?? this.chooseSpecies(host, this.desiredRadius(host, larger));
    if (!choice) {
      return;
    }
    const pos = this.findSpawnPoint(host, choice.r, initial, choice.r >= host.edibleR);
    if (!pos) {
      return;
    }
    const def = choice.def;
    if (def.behavior === "school") {
      const p = def.params;
      const count = this.rng.int(p.groupMin ?? 3, p.groupMax ?? 5);
      const groupId = host.newGroupId();
      for (let i = 0; i < count; i++) {
        if (this.countAlive(host, def.id) >= def.maxAlive) {
          break;
        }
        const a = this.rng.angle();
        const d = this.rng.range(0, choice.r * 2.5);
        const r = choice.r * this.rng.range(0.92, 1.08);
        host.spawnCreature(def, pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d, r, groupId);
      }
      return;
    }
    host.spawnCreature(def, pos.x, pos.y, choice.r, 0);
  }

  findSpawnPoint(
    host: DirectorHost,
    r: number,
    initial: boolean,
    dangerous: boolean,
  ): { x: number; y: number } | undefined {
    const t = this.tuning(host);
    const v = host.view;
    const margin = r + 24;
    const limit = host.arenaR - r - 4;
    const screen = Math.max(v.w, v.h);
    const halfDiag = Math.hypot(v.w, v.h) / 2;
    const outer = screen * (t.cullDistanceScreens - 0.25);
    const inner = initial
      ? dangerous
        ? 170 + host.playerR * 6
        : 60 + host.playerR * 3
      : Math.min(halfDiag + margin, outer * 0.8);
    for (let i = 0; i < 40; i++) {
      const a = this.rng.angle();
      const d = Math.sqrt(lerp(inner * inner, outer * outer, this.rng.next()));
      const x = host.playerX + Math.cos(a) * d;
      const y = host.playerY + Math.sin(a) * d;
      if (len(x, y) > limit) {
        continue;
      }
      if (!initial) {
        const inView =
          x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
        if (inView) {
          continue;
        }
      }
      return { x, y };
    }
    return undefined;
  }

  ensureEdibleNearby(host: DirectorHost): void {
    const t = this.tuning(host);
    const v = host.view;
    const reach = Math.max(v.w, v.h) * (t.guaranteeScreens / 2 + 0.25);
    let count = 0;
    for (const c of host.creatures) {
      if (!c.alive || c.species.hazard || c.r >= host.edibleR || c.species.id === "spill") {
        continue;
      }
      if (c.r < host.playerR * 0.15) {
        continue;
      }
      if (len(c.x - host.playerX, c.y - host.playerY) < reach) {
        count++;
      }
    }
    let guard = 0;
    while (count < t.guaranteeEdible && guard++ < 6) {
      const desired = this.desiredRadius(host, false);
      const choice = this.chooseSpecies(host, desired);
      let def: SpeciesDef;
      let r: number;
      if (choice && choice.r < host.edibleR) {
        def = choice.def;
        r = choice.r;
      } else {
        const mote = speciesById(host.stage.moteSpecies);
        if (!mote) {
          break;
        }
        def = mote;
        r = Math.min(bodyRadius(def), host.edibleR * 0.9);
      }
      const pos = this.findNearbyOffscreen(host, r, reach);
      if (!pos) {
        break;
      }
      host.spawnCreature(def, pos.x, pos.y, r, 0);
      count++;
    }
  }

  private findNearbyOffscreen(
    host: DirectorHost,
    r: number,
    reach: number,
  ): { x: number; y: number } | undefined {
    const v = host.view;
    const half = Math.hypot(v.w, v.h) / 2;
    const margin = r + 16;
    for (let i = 0; i < 40; i++) {
      const a = this.rng.angle();
      const d = this.rng.range(Math.min(half + margin, reach * 0.9), reach);
      const x = host.playerX + Math.cos(a) * d;
      const y = host.playerY + Math.sin(a) * d;
      if (len(x, y) > host.arenaR - r - 4) {
        continue;
      }
      const inView =
        x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
      if (inView) {
        continue;
      }
      return { x, y };
    }
    return undefined;
  }

  private cull(host: DirectorHost): void {
    const t = this.tuning(host);
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    let excess = this.countPopulation(host) - Math.round(this.targetPopulation(host) * 1.1);
    for (const c of host.creatures) {
      if (!c.alive || c.noCull || c.species.behavior === "spill") {
        continue;
      }
      const margin = c.r + 40;
      const inView =
        c.x > v.x - margin &&
        c.x < v.x + v.w + margin &&
        c.y > v.y - margin &&
        c.y < v.y + v.h + margin;
      if (inView) {
        continue;
      }
      const d = len(c.x - host.playerX, c.y - host.playerY);
      const tooSmall = c.r < host.playerR * t.cullSmallRatio;
      const tooFar = d > screen * t.cullDistanceScreens;
      const stale = c.age > t.staleAge && d > screen * 0.9 && this.rng.chance(0.08);
      const over = excess > 0 && c.species.spawnWeight > 0 && c.lifetime === Infinity;
      if (tooSmall || tooFar || stale || over) {
        if (c.species.spawnWeight > 0 && c.lifetime === Infinity) {
          excess--;
        }
        host.despawn(c);
      }
    }
  }
}
