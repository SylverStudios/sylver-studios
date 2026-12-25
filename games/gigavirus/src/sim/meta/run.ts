import type { SimEvent } from "../events.ts";
import { MUTATIONS } from "../mutations.ts";
import type { Stacks } from "../mutations.ts";
import { Rng } from "../rng.ts";
import type { LifetimeStats, MetaProgress, RunRecord, SaveData } from "../save.ts";
import { MAX_RECORDS } from "../save.ts";
import { STAGES } from "../stages.ts";
import { computeDna, depthMark } from "./dna.ts";
import type { DnaBreakdown } from "./dna.ts";
import { FEATS, depthLocked, featMutations, lockedMutations, newlyCompleted } from "./feats.ts";
import type { FeatLife, FeatRun } from "./feats.ts";
import { buildModifiers } from "./modifiers.ts";
import type { RunModifiers } from "./modifiers.ts";
import { MAX_RESISTANCE, clampResistance } from "./resistance.ts";
import { STRAINS, isStrainId, strainById } from "./strains.ts";

export interface TrackedSim {
  readonly stage: { readonly id: string };
  readonly player: { readonly capsid: number; readonly r: number };
  readonly run: { readonly timeAlive: number };
  readonly creatures: ReadonlyArray<{
    readonly alive: boolean;
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly species: { readonly id: string };
  }>;
  readonly view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

export interface StartableSim {
  readonly seed: number;
  readonly stacks: Stacks;
  applyMutation(id: string): void;
}

function stageIndices(ids: ReadonlyArray<string>): Array<number> {
  return ids.flatMap((id) => {
    const i = STAGES.findIndex((s) => s.id === id);
    return i >= 0 ? [i] : [];
  });
}

export class RunTracker {
  eaten = 0;
  pounces = 0;
  grazes = 0;
  maxFrenzy = 0;
  hits = 0;
  drafts = 0;
  apexes = 0;
  apexLunge = 0;
  stagesCleared = 0;
  clearedUnhit = 0;
  clearedAtOne = 0;
  timeAlive = 0;
  maxRadius = 0;
  dead = false;
  killer = "";
  readonly clearedStages: Array<string> = [];
  readonly metStages: Array<string> = [];
  readonly seen = new Set<string>();
  readonly eatenBy = new Map<string, number>();
  private stageSim: TrackedSim | null = null;
  private stageId = "";
  private stageHits = 0;
  private stageCleared = false;
  private lastTime = 0;
  private seenTick = 0;

  observe(sim: TrackedSim): void {
    if (sim !== this.stageSim || sim.stage.id !== this.stageId) {
      this.stageSim = sim;
      this.stageId = sim.stage.id;
      this.stageHits = 0;
      this.stageCleared = false;
      this.lastTime = sim.run.timeAlive;
    }
    const t = sim.run.timeAlive;
    if (t > this.lastTime) {
      this.timeAlive += t - this.lastTime;
    }
    this.lastTime = t;
    this.maxRadius = Math.max(this.maxRadius, sim.player.r);
    if (this.seenTick-- > 0) {
      return;
    }
    this.seenTick = 6;
    const v = sim.view;
    for (const c of sim.creatures) {
      if (
        c.alive &&
        c.x + c.r > v.x &&
        c.x - c.r < v.x + v.w &&
        c.y + c.r > v.y &&
        c.y - c.r < v.y + v.h
      ) {
        this.seen.add(c.species.id);
      }
    }
  }

  onEvent(e: SimEvent, sim: TrackedSim): void {
    switch (e.type) {
      case "eat": {
        this.maxFrenzy = Math.max(this.maxFrenzy, e.frenzy);
        if (e.species === "spill") {
          break;
        }
        this.eaten++;
        this.seen.add(e.species);
        this.eatenBy.set(e.species, (this.eatenBy.get(e.species) ?? 0) + 1);
        if (e.pounce) {
          this.pounces++;
        }
        if (e.boss) {
          this.apexes++;
          if (e.pounce) {
            this.apexLunge++;
          }
        }
        break;
      }
      case "frenzy":
      case "weave":
        this.maxFrenzy = Math.max(this.maxFrenzy, e.stacks);
        break;
      case "graze":
        this.grazes++;
        break;
      case "hit":
        this.hits++;
        this.stageHits++;
        break;
      case "death":
        this.dead = true;
        this.killer = e.killer;
        break;
      case "bossSpawn":
        if (!this.metStages.includes(sim.stage.id)) {
          this.metStages.push(sim.stage.id);
        }
        break;
      case "bossDevour": {
        if (this.stageCleared) {
          break;
        }
        this.stageCleared = true;
        this.stagesCleared++;
        this.clearedStages.push(sim.stage.id);
        if (this.stageHits === 0) {
          this.clearedUnhit++;
        }
        if (sim.player.capsid === 1) {
          this.clearedAtOne++;
        }
        break;
      }
      default:
        break;
    }
  }

  onDraftPick(): void {
    this.drafts++;
  }

  featRun(): FeatRun {
    return {
      maxFrenzy: this.maxFrenzy,
      eaten: this.eaten,
      grazes: this.grazes,
      pounces: this.pounces,
      drafts: this.drafts,
      apexes: this.apexes,
      apexLunge: this.apexLunge,
      clearedUnhit: this.clearedUnhit,
      clearedAtOne: this.clearedAtOne,
      dead: this.dead,
    };
  }
}

export interface RunConfig {
  strain: string;
  resistance: number;
  agility?: number | null;
  /** Playtest only (`?unlock=all`): every feat-locked card may be drafted; no feat is written. */
  unlockAll?: boolean;
}

export type Unlock =
  | { kind: "mutation"; mutation: string; feat: string }
  | { kind: "strain"; strain: string }
  | { kind: "resistance"; level: number };

export type RunEnding = "victory" | "death" | "quit";

export interface RunOutcome {
  ending: RunEnding;
  score: number;
  seed: number;
  totalStages: number;
  stagesCleared?: number;
  apexes?: number;
}

export interface RunResult {
  ending: RunEnding;
  won: boolean;
  stagesCleared: number;
  apexes: number;
  score: number;
  seed: number;
  strain: string;
  resistance: number;
  dna: DnaBreakdown;
  balance: number;
  prevBest: number;
  newBest: boolean;
  rank: number;
  unlocks: ReadonlyArray<Unlock>;
  cause: string;
}

export function selectedConfig(meta: MetaProgress): RunConfig {
  const strain =
    isStrainId(meta.strain) && meta.strains.includes(meta.strain) ? meta.strain : "classic";
  return { strain, resistance: Math.min(clampResistance(meta.resistance), meta.resistanceMax) };
}

/** Hive stays Pandemic's reward, but fills an Evolution menu that would otherwise be short or all DASH. */
const FEAT_RESERVE: ReadonlySet<string> = new Set(["swarm"]);

export class RunContext {
  readonly config: RunConfig;
  readonly mods: RunModifiers;
  readonly blocked: Set<string>;
  /** Feat-locked Evolutions that still join an Evolution menu that would otherwise be short or all DASH. */
  readonly reserve: Set<string>;
  readonly banished: Array<string> = [];
  readonly tracker = new RunTracker();
  readonly unlocks: Array<Unlock> = [];
  readonly life: FeatLife;
  rerolls: number;
  banishes: number;
  started = false;
  result: RunResult | null = null;

  constructor(meta: MetaProgress, stats: LifetimeStats, config: RunConfig = selectedConfig(meta)) {
    this.config = config;
    this.mods = buildModifiers(
      meta.genes,
      config.strain,
      config.resistance,
      config.agility ?? null,
    );
    this.blocked = config.unlockAll ? new Set<string>() : lockedMutations(meta.feats);
    this.reserve = new Set([...this.blocked].filter((id) => FEAT_RESERVE.has(id)));
    for (const id of depthLocked(stats.stagesCleared, meta.seenSpecies)) {
      this.blocked.add(id);
      this.reserve.delete(id);
    }
    for (const id of strainById(config.strain).excluded) {
      this.blocked.add(id);
      this.reserve.delete(id);
    }
    this.rerolls = this.mods.rerolls;
    this.banishes = this.mods.banishes;
    this.life = { deaths: stats.deaths, bossesDevoured: stats.bossesDevoured };
  }

  get settled(): boolean {
    return this.result !== null;
  }

  applyStart(sim: StartableSim): Array<string> {
    if (this.started) {
      return [];
    }
    this.started = true;
    const applied: Array<string> = [];
    for (const id of this.mods.startMutations) {
      sim.applyMutation(id);
      applied.push(id);
    }
    if (this.mods.primed) {
      const pool = MUTATIONS.filter(
        (m) =>
          m.rarity === "common" &&
          m.implemented &&
          !this.blocked.has(m.id) &&
          (sim.stacks.get(m.id) ?? 0) < m.maxStacks,
      );
      if (pool.length > 0) {
        const pick = new Rng(sim.seed).fork("primed").pick(pool);
        sim.applyMutation(pick.id);
        applied.push(pick.id);
      }
    }
    return applied;
  }

  useReroll(): boolean {
    if (this.rerolls <= 0) {
      return false;
    }
    this.rerolls--;
    return true;
  }

  banish(id: string): boolean {
    if (this.banishes <= 0 || this.blocked.has(id)) {
      return false;
    }
    this.banishes--;
    this.banished.push(id);
    this.blocked.add(id);
    return true;
  }

  checkUnlocks(save: SaveData): Array<Unlock> {
    const fresh: Array<Unlock> = [];
    const meta = save.meta;
    for (const feat of newlyCompleted(this.tracker.featRun(), this.life, meta.feats)) {
      meta.feats.push(feat.id);
      for (const mutation of featMutations(feat)) {
        fresh.push({ kind: "mutation", mutation, feat: feat.id });
      }
    }
    for (const strain of STRAINS) {
      if (
        strain.unlock.kind === "clearStage" &&
        !meta.strains.includes(strain.id) &&
        this.tracker.clearedStages.includes(strain.unlock.stage)
      ) {
        meta.strains.push(strain.id);
        fresh.push({ kind: "strain", strain: strain.id });
      }
    }
    this.unlocks.push(...fresh);
    return fresh;
  }

  settle(save: SaveData, outcome: RunOutcome): RunResult {
    if (this.result) {
      return this.result;
    }
    const t = this.tracker;
    if (outcome.ending === "death") {
      t.dead = true;
    }
    const cleared = Math.max(t.stagesCleared, outcome.stagesCleared ?? 0);
    const apexes = Math.max(t.apexes, outcome.apexes ?? 0);
    const won = outcome.ending === "victory" && cleared >= outcome.totalStages;
    const score = Math.max(0, Math.round(outcome.score));
    const meta = save.meta;
    const stats = save.stats;
    const dna = computeDna({
      picks: t.drafts,
      depth: won ? "win" : depthMark(stageIndices(t.metStages), stageIndices(t.clearedStages)),
      resistance: this.config.resistance,
      quit: outcome.ending === "quit",
      firstLoss: outcome.ending === "death" && this.life.deaths === 0,
    });
    const prevBest = stats.bestScore;
    for (const feat of FEATS) {
      if (feat.scope === "run") {
        const v = feat.metric(t.featRun(), this.life);
        meta.featBest[feat.id] = Math.max(meta.featBest[feat.id] ?? 0, v);
      }
    }
    this.checkUnlocks(save);
    if (won) {
      if (!meta.strains.includes("prion")) {
        meta.strains.push("prion");
        this.unlocks.push({ kind: "strain", strain: "prion" });
      }
      const next = Math.min(MAX_RESISTANCE, this.config.resistance + 1);
      if (next > meta.resistanceMax) {
        meta.resistanceMax = next;
        this.unlocks.push({ kind: "resistance", level: next });
      }
    }
    stats.bestScore = Math.max(stats.bestScore, score);
    stats.totalEaten += t.eaten;
    stats.bestFrenzy = Math.max(stats.bestFrenzy, t.maxFrenzy);
    stats.bossesDevoured += apexes;
    stats.stagesCleared += cleared;
    stats.deaths += t.dead ? 1 : 0;
    stats.wins += won ? 1 : 0;
    stats.dnaEarned += dna.total;
    meta.dna += dna.total;
    for (const id of t.seen) {
      if (!meta.seenSpecies.includes(id)) {
        meta.seenSpecies.push(id);
      }
    }
    for (const [id, n] of t.eatenBy) {
      meta.eaten[id] = (meta.eaten[id] ?? 0) + n;
    }
    const record: RunRecord = {
      score,
      strain: this.config.strain,
      resistance: this.config.resistance,
      stages: cleared,
      victory: won,
      seed: outcome.seed >>> 0,
      dna: dna.total,
    };
    const records = [...meta.records, record].sort((a, b) => b.score - a.score);
    const index = records.indexOf(record);
    meta.records = records.slice(0, MAX_RECORDS);
    this.result = {
      ending: outcome.ending,
      won,
      stagesCleared: cleared,
      apexes,
      score,
      seed: outcome.seed >>> 0,
      strain: this.config.strain,
      resistance: this.config.resistance,
      dna,
      balance: meta.dna,
      prevBest,
      newBest: score > prevBest && score > 0,
      rank: index >= 0 && index < MAX_RECORDS && score > 0 ? index + 1 : 0,
      unlocks: [...this.unlocks],
      cause: outcome.ending === "death" ? t.killer : "",
    };
    return this.result;
  }
}

export function beginRun(save: SaveData, config?: RunConfig): RunContext {
  const ctx = new RunContext(save.meta, save.stats, config);
  save.stats.runs++;
  return ctx;
}
