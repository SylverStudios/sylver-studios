export type GeneId =
  | "membrane"
  | "agility"
  | "headstart"
  | "medium"
  | "repair"
  | "quick"
  | "reroll"
  | "primed"
  | "banish"
  | "wider";

export interface GeneDef {
  id: GeneId;
  name: string;
  short: string;
  icon: string;
  costs: ReadonlyArray<number>;
  effect: (level: number) => string;
}

export const AGILITY_PER_LEVEL = 0.15;

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export const GENES: ReadonlyArray<GeneDef> = [
  {
    id: "membrane",
    name: "Membrane",
    short: "+1 starting Capsid per level",
    icon: "icon.gene.reinforced",
    costs: [20, 60],
    effect: (n) => `${3 + n} starting Capsid`,
  },
  {
    id: "agility",
    name: "Agility",
    short: "+15% grip and acceleration per level, for tighter turns",
    icon: "icon.gene.agility",
    costs: [20, 40, 70],
    effect: (n) => `+${pct(AGILITY_PER_LEVEL * n)} grip and acceleration`,
  },
  {
    id: "headstart",
    name: "Head Start",
    short: "Begin each stage 10% larger per level",
    icon: "icon.gene.headstart",
    costs: [25, 50, 90],
    effect: (n) => `+${pct(0.1 * n)} start size`,
  },
  {
    id: "medium",
    name: "Rich Medium",
    short: "+10% biomass per level",
    icon: "icon.gene.medium",
    costs: [20, 40, 70],
    effect: (n) => `+${pct(0.1 * n)} biomass`,
  },
  {
    id: "repair",
    name: "Repair",
    short: "Each Evolution heals 2 Capsid instead of 1",
    icon: "icon.gene.repair",
    costs: [60],
    effect: (n) => `Evolution heals ${1 + n}`,
  },
  {
    id: "quick",
    name: "Quick Twitch",
    short: "-5% Lunge cooldown per level",
    icon: "icon.gene.quick",
    costs: [25, 45, 80],
    effect: (n) => `-${pct(1 - Math.pow(0.95, n))} cooldown`,
  },
  {
    id: "reroll",
    name: "Reroll",
    short: "+1 draft reroll per run, on top of the free one",
    icon: "icon.gene.reroll",
    costs: [15, 30],
    effect: (n) => `${1 + n} per run`,
  },
  {
    id: "primed",
    name: "Primed",
    short: "Start each run with a random common mutation",
    icon: "icon.gene.primed",
    costs: [50],
    effect: (n) => (n > 0 ? "1 free mutation" : "None"),
  },
  {
    id: "banish",
    name: "Banish",
    short: "+1 banish per run",
    icon: "icon.gene.banish",
    costs: [30, 60],
    effect: (n) => `${n} per run`,
  },
  {
    id: "wider",
    name: "Wider Draft",
    short: "Drafts offer 4 choices",
    icon: "icon.gene.wider",
    costs: [150],
    effect: (n) => `${3 + n} choices`,
  },
];

export const FIRST_BUYS: ReadonlyArray<readonly [GeneId, number]> = [
  ["membrane", 1],
  ["agility", 1],
  ["membrane", 2],
];

const BY_ID = new Map<string, GeneDef>(GENES.map((g) => [g.id, g]));

export function geneById(id: string): GeneDef | undefined {
  return BY_ID.get(id);
}

export function maxLevel(gene: GeneDef): number {
  return gene.costs.length;
}

export function geneLevel(levels: Readonly<Record<string, number>>, id: GeneId): number {
  const gene = BY_ID.get(id);
  const n = levels[id] ?? 0;
  return gene ? Math.max(0, Math.min(maxLevel(gene), Math.floor(n))) : 0;
}

export function nextCost(gene: GeneDef, level: number): number | null {
  return level < gene.costs.length ? (gene.costs[level] ?? null) : null;
}

export function totalGeneCost(): number {
  let sum = 0;
  for (const g of GENES) {
    for (const c of g.costs) {
      sum += c;
    }
  }
  return sum;
}

export type BuyResult =
  | { ok: true; cost: number; level: number }
  | { ok: false; reason: "max" | "dna" };

export function buyGene(
  meta: { dna: number; genes: Record<string, number> },
  id: GeneId,
): BuyResult {
  const gene = BY_ID.get(id);
  if (!gene) {
    return { ok: false, reason: "max" };
  }
  const level = geneLevel(meta.genes, id);
  const cost = nextCost(gene, level);
  if (cost === null) {
    return { ok: false, reason: "max" };
  }
  if (meta.dna < cost) {
    return { ok: false, reason: "dna" };
  }
  meta.dna -= cost;
  meta.genes[id] = level + 1;
  return { ok: true, cost, level: level + 1 };
}

export function affordableGenes(meta: { dna: number; genes: Record<string, number> }): number {
  let n = 0;
  for (const g of GENES) {
    const cost = nextCost(g, geneLevel(meta.genes, g.id));
    if (cost !== null && cost <= meta.dna) {
      n++;
    }
  }
  return n;
}

export interface GenePick {
  index: number;
  cost: number | null;
}

export function defaultGene(meta: { dna: number; genes: Record<string, number> }): GenePick {
  for (const [id, level] of FIRST_BUYS) {
    const have = geneLevel(meta.genes, id);
    const index = GENES.findIndex((g) => g.id === id);
    if (have < level && index >= 0) {
      return { index, cost: nextCost(GENES[index], have) };
    }
  }
  let affordable: GenePick = { index: 0, cost: null };
  let cheapest: GenePick = { index: 0, cost: null };
  for (const [i, gene] of GENES.entries()) {
    const cost = nextCost(gene, geneLevel(meta.genes, gene.id));
    if (cost === null) {
      continue;
    }
    if (cost <= meta.dna && (affordable.cost === null || cost < affordable.cost)) {
      affordable = { index: i, cost };
    }
    if (cheapest.cost === null || cost < cheapest.cost) {
      cheapest = { index: i, cost };
    }
  }
  return affordable.cost !== null ? affordable : cheapest;
}
