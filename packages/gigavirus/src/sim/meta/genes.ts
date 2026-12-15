export type GeneId =
  | "reinforced"
  | "medium"
  | "quick"
  | "headstart"
  | "reroll"
  | "banish"
  | "wider"
  | "primed"
  | "splicer";

export interface GeneDef {
  id: GeneId;
  name: string;
  short: string;
  costs: ReadonlyArray<number>;
  effect: (level: number) => string;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export const GENES: ReadonlyArray<GeneDef> = [
  {
    id: "reinforced",
    name: "Reinforced Capsid",
    short: "+1 starting Capsid",
    costs: [180],
    effect: (n) => (n > 0 ? "+1 Capsid" : "No bonus"),
  },
  {
    id: "medium",
    name: "Rich Medium",
    short: "+5% biomass per level",
    costs: [25, 45, 70, 100, 140],
    effect: (n) => `+${pct(0.05 * n)} biomass`,
  },
  {
    id: "quick",
    name: "Quick Twitch",
    short: "-5% Lunge cooldown per level",
    costs: [40, 75, 120],
    effect: (n) => `-${pct(1 - Math.pow(0.95, n))} cooldown`,
  },
  {
    id: "headstart",
    name: "Head Start",
    short: "Begin each stage 10% larger per level",
    costs: [50, 100, 170],
    effect: (n) => `+${pct(0.1 * n)} start size`,
  },
  {
    id: "reroll",
    name: "Reroll",
    short: "+1 draft reroll per run, on top of the free one",
    costs: [30, 60, 110],
    effect: (n) => `${1 + n} per run`,
  },
  {
    id: "banish",
    name: "Banish",
    short: "+1 banish per run",
    costs: [45, 100],
    effect: (n) => `${n} per run`,
  },
  {
    id: "wider",
    name: "Wider Draft",
    short: "Drafts offer 4 choices",
    costs: [450],
    effect: (n) => `${3 + n} choices`,
  },
  {
    id: "primed",
    name: "Primed",
    short: "Start each run with a random common mutation",
    costs: [90],
    effect: (n) => (n > 0 ? "1 free mutation" : "None"),
  },
  {
    id: "splicer",
    name: "Splicer",
    short: "+10% DNA per level",
    costs: [35, 60, 95, 140, 200],
    effect: (n) => `+${pct(0.1 * n)} DNA`,
  },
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
