import { firstOf, gateOf } from "./director.ts";
import { TAU, len } from "./math.ts";
import type { Rng } from "./rng.ts";
import { bodyRadius, speciesById } from "./species.ts";
import type { Creature, SpeciesDef, StageDef } from "./types.ts";

export interface OpeningHost {
  stage: StageDef;
  playerX: number;
  playerY: number;
  playerR: number;
  spawnCreature(species: SpeciesDef, x: number, y: number, r: number, groupId: number): Creature;
}

export const OPENING = {
  firstMin: 45,
  firstMax: 62,
  stepMin: 22,
  stepMax: 27,
  turnMin: 0.55,
  turnMax: 0.75,
  foodReach: 86,
  reach: 104,
  ceiling: 14,
};

interface Spot {
  x: number;
  y: number;
}

function underCard(spots: ReadonlyArray<Spot>, foodR: number, foilR: number): boolean {
  return spots.some((s, i) => s.y - (i === spots.length - 1 ? foilR : foodR) < -OPENING.ceiling);
}

function layout(
  a: number,
  first: number,
  turn: number,
  steps: ReadonlyArray<number>,
  foodR: number,
  foilR: number,
): Array<Spot> {
  let last: Spot = { x: Math.cos(a) * first, y: Math.sin(a) * first };
  const food: Array<Spot> = [last];
  for (const [k, step] of steps.entries()) {
    const dir = a + (k + 1) * turn;
    const next = { x: last.x + Math.cos(dir) * step, y: last.y + Math.sin(dir) * step };
    if (len(next.x, next.y) + foodR > OPENING.foodReach) {
      break;
    }
    food.push(next);
    last = next;
  }
  const rho = Math.min(OPENING.reach - foilR, len(last.x, last.y) + foilR + 12);
  let fa = Math.atan2(last.y, last.x) + Math.sign(turn) * 0.38;
  let foil = { x: Math.cos(fa) * rho, y: Math.sin(fa) * rho };
  for (
    let i = 0;
    i < 8 && food.some((f) => len(f.x - foil.x, f.y - foil.y) < foodR + foilR + 8);
    i++
  ) {
    fa += Math.sign(turn) * 0.15;
    foil = { x: Math.cos(fa) * rho, y: Math.sin(fa) * rho };
  }
  return [...food, foil];
}

export function composeOpening(host: OpeningHost, rng: Rng): Array<Creature> {
  const foodDef = speciesById(host.stage.ladder[1] ?? "");
  const foilDef = speciesById(host.stage.ladder[2] ?? "");
  if (!foodDef || !foilDef) {
    return [];
  }
  const pr = host.playerR;
  const foodR = Math.min(bodyRadius(foodDef), pr * 0.8);
  const foilR = Math.max(bodyRadius(foilDef), pr * 1.25);
  const count = rng.chance(0.5) ? 3 : 2;
  const turn = rng.sign() * rng.range(OPENING.turnMin, OPENING.turnMax);
  const steps = Array.from({ length: count - 1 }, () =>
    rng.range(OPENING.stepMin, OPENING.stepMax),
  );
  const s = steps[0] ?? 0;
  const room = OPENING.foodReach - foodR;
  const fits = -s * Math.cos(turn) + Math.sqrt(s * s * Math.cos(turn) ** 2 - s * s + room * room);
  const first = Math.min(rng.range(OPENING.firstMin, OPENING.firstMax), fits - 1);
  let a = rng.angle();
  let spots = layout(a, first, turn, steps, foodR, foilR);
  for (let i = 0; i < 24 && underCard(spots, foodR, foilR); i++) {
    a += TAU / 24;
    spots = layout(a, first, turn, steps, foodR, foilR);
  }
  const staged = firstOf(host.stage, foilDef.id) !== undefined || gateOf(host.stage, foilDef) > 0;
  return (staged ? spots.slice(0, -1) : spots).map((s, i) => {
    const foil = i === spots.length - 1 && !staged;
    const c = host.spawnCreature(
      foil ? foilDef : foodDef,
      host.playerX + s.x,
      host.playerY + s.y,
      foil ? foilR : foodR,
      0,
    );
    c.heading = Math.atan2(s.y, s.x);
    c.vx = 0;
    c.vy = 0;
    return c;
  });
}
