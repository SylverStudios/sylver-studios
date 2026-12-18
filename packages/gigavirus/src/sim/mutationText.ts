import { reversalOf } from "./dishThreats.ts";
import { mutationById, stackOf } from "./mutations.ts";
import type { MutationDef, Stacks } from "./mutations.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { stepPlayerVelocity, topSpeed } from "./player.ts";
import { CHEMOTAXIS_REACH, deriveStats } from "./stats.ts";
import type { PlayerStats } from "./stats.ts";
import { TUNING } from "./tuning.ts";

export interface BuildSource {
  readonly stacks: Stacks;
  readonly mods: { readonly lungeCooldownMult: number; readonly fixedCapsid: number };
  readonly player: {
    readonly maxCapsid: number;
    readonly dormantUsed: boolean;
    readonly r: number;
  };
  draftChoiceCount(): number;
}

export interface BuildContext {
  stacks: Stacks;
  lungeCooldownMult: number;
  fixedCapsid: number;
  maxCapsid: number;
  choices: number;
  dormantUsed: boolean;
  radius: number;
}

type Stat = readonly [label: string, value: string, unit?: string];

export function buildContext(sim: BuildSource): BuildContext {
  return {
    stacks: sim.stacks,
    lungeCooldownMult: sim.mods.lungeCooldownMult,
    fixedCapsid: sim.mods.fixedCapsid,
    maxCapsid: sim.player.maxCapsid,
    choices: sim.draftChoiceCount(),
    dormantUsed: sim.player.dormantUsed,
    radius: sim.player.r,
  };
}

function solo(id: string, n: number): PlayerStats {
  return deriveStats(new Map([[id, n]]));
}

function pct(v: number, sign = true): string {
  const p = Math.round(v * 100);
  return `${sign && p > 0 ? "+" : ""}${p}%`;
}

function sec(v: number): string {
  return `${Number(v.toFixed(2))} s`;
}

function withUnit(value: string, unit: string | undefined): string {
  return unit ? `${value} ${unit}` : value;
}

function ciliaTurning(n: number): ReadonlyArray<Stat> {
  const stats = solo("cilia", n);
  const r = TUNING.startRadius;
  const top = topSpeed(r, stats);
  const body = { x: 0, y: 0, vx: 0, vy: 0, r };
  const reverse = reversalOf((vx, dt) => {
    body.vx = vx;
    body.vy = 0;
    stepPlayerVelocity(body, 1, 0, stats, dt, false);
    return body.vx;
  }, top);
  const dt = 1 / 240;
  body.vx = top;
  body.vy = 0;
  let turn = 0;
  while (body.vy < 0.9 * top && turn < 5) {
    stepPlayerVelocity(body, 0, 1, stats, dt, false);
    turn += dt;
  }
  return [
    ["Turn", turn.toFixed(2), "s"],
    ["Reverse", reverse.toFixed(2), "s"],
  ];
}

type ValueFn = (n: number, ctx: BuildContext) => ReadonlyArray<Stat>;

const VALUES = new Map<string, ValueFn>([
  ["flagella", (n) => (n > 0 ? [["Top speed", pct(solo("flagella", n).topSpeedMult - 1)]] : [])],
  ["cilia", ciliaTurning],
  ["enzymes", (n) => (n > 0 ? [["Biomass", pct(solo("enzymes", n).biomassMult - 1)]] : [])],
  [
    "capsid",
    (n, ctx) =>
      ctx.fixedCapsid > 0
        ? []
        : [["Max Capsid", `${ctx.maxCapsid + n - stackOf(ctx.stacks, "capsid")}`]],
  ],
  [
    "twitch",
    (n, ctx) => [["Lunge cooldown", sec(solo("twitch", n).lungeCooldown * ctx.lungeCooldownMult)]],
  ],
  [
    "chemotaxis",
    (n, ctx) => {
      if (n <= 0) {
        return [];
      }
      const reach = solo("chemotaxis", n).chemotaxisRange + CHEMOTAXIS_REACH / ctx.radius;
      const out: Array<Stat> = [["Pull reach", `${Number(reach.toFixed(1))} radii`]];
      if (stackOf(ctx.stacks, "overdrive") > 0) {
        out.push([
          "Overdrive",
          `x${MT.overdrive.chemotaxis} reach at Frenzy ${MT.overdrive.frenzy}+`,
        ]);
      }
      return out;
    },
  ],
  ["metabolism", (n) => [["Frenzy window", sec(solo("metabolism", n).frenzyWindow)]]],
  ["receptor", (n) => (n > 0 ? [["Edible size", pct(solo("receptor", n).edibleMult, false)]] : [])],
  [
    "aura",
    (n) => (n > 0 ? [["Drain", `${pct(solo("aura", n).auraRate, false)} of mass per s`]] : []),
  ],
  ["spores", (n) => (n > 0 ? [["Spores", `${n}`]] : [])],
  [
    "tail",
    (n) =>
      n > 0
        ? [
            [
              "Fork shrink",
              `${Math.round(100 * MT.tail.shrink[Math.min(n, MT.tail.shrink.length) - 1])}%`,
              "mass",
            ],
          ]
        : [],
  ],
  [
    "payload",
    (n) =>
      n > 0
        ? [["Ripple flips", `${MT.payload.flips[Math.min(n, MT.payload.flips.length) - 1]} calm`]]
        : [],
  ],
  ["rush", (n) => (n > 0 ? [["Rush speed", pct(MT.rush.boost)]] : [])],
  ["budding", (n) => (n > 0 ? [["Bud catches", `${MT.budding.catches}`]] : [])],
  ["regen", (n) => (n > 0 ? [["Heal 1 every", `${solo("regen", n).regenEvery} eats`]] : [])],
  ["chain", (n) => (n > 0 ? [["Burst chance", pct(solo("chain", n).chainChance, false)]] : [])],
  ["second_wind", (n) => [["Lunge charges", `${solo("second_wind", n).lungeCharges}`]]],
  ["sense", (n) => (n > 0 ? [["Speed while closing", pct(solo("sense", n).senseSpeed)]] : [])],
  [
    "adrenaline",
    (n) => {
      if (n <= 0) {
        return [];
      }
      const s = solo("adrenaline", n);
      return [
        ["Slow", sec(s.adrenalineDuration)],
        ["Cooldown", sec(s.adrenalineCooldown)],
      ];
    },
  ],
  [
    "mitosis",
    (n) =>
      n > 0
        ? [
            ["Clones", `${n}`],
            ["Their catch pays", pct(MT.mitosis.pay, false)],
          ]
        : [],
  ],
  ["gigantism", (n) => (n > 0 ? [["Primed big meal", pct(MT.bigGame.bonus)]] : [])],
  [
    "singularity",
    (n) =>
      n > 0
        ? [
            ["Pull every", `${MT.singularity.every} meals`],
            ["Virion-hit meals", "don't count"],
            ["Pulled meals pay", pct(MT.singularity.pulledPay, false)],
          ]
        : [],
  ],
  [
    "hypermutation",
    (n, ctx) => {
      const held = stackOf(ctx.stacks, "hypermutation");
      const out: Array<Stat> = [["Draft choices", `${ctx.choices + n - held}`]];
      if (ctx.fixedCapsid <= 0) {
        out.push(["Max Capsid", `${Math.max(1, ctx.maxCapsid - (n - held))}`]);
      }
      return out;
    },
  ],
  [
    "titan",
    (n, ctx) =>
      ctx.fixedCapsid > 0
        ? []
        : [["Max Capsid", `${ctx.maxCapsid + 2 * (n - stackOf(ctx.stacks, "titan"))}`]],
  ],
  ["dormant", (n, ctx) => (n > 0 ? [["Revive", ctx.dormantUsed ? "used this run" : "ready"]] : [])],
]);

export function stackChange(def: MutationDef, ctx: BuildContext): string | null {
  const fn = VALUES.get(def.id);
  const held = stackOf(ctx.stacks, def.id);
  if (!fn || held >= def.maxStacks) {
    return null;
  }
  const before = fn(held, ctx);
  const after = fn(held + 1, ctx);
  if (before.length === 0) {
    return null;
  }
  const parts: Array<string> = [];
  for (const [i, [label, value, unit]] of after.entries()) {
    const prev = before[i];
    if (prev && prev[1] !== value) {
      parts.push(`${label} ${prev[1]} -> ${withUnit(value, unit)}`);
    }
  }
  return parts.length > 0 ? parts.join("; ") : null;
}

export function heldValue(id: string, ctx: BuildContext): string | null {
  const fn = VALUES.get(id);
  const held = stackOf(ctx.stacks, id);
  if (!fn || held <= 0) {
    return null;
  }
  const stats = fn(held, ctx);
  return stats.length > 0
    ? stats.map(([label, value, unit]) => `${label} ${withUnit(value, unit)}`).join("; ")
    : null;
}

export interface HeldMutation {
  def: MutationDef;
  stacks: number;
  value: string | null;
}

export function heldBuild(ctx: BuildContext): Array<HeldMutation> {
  return [...ctx.stacks.entries()].flatMap(([id, n]) =>
    n > 0 ? [{ def: mutationById(id), stacks: n, value: heldValue(id, ctx) }] : [],
  );
}

export function stackLabel(def: MutationDef, stacks: number): string {
  return def.maxStacks > 1 ? `${stacks}/${def.maxStacks}` : "";
}
