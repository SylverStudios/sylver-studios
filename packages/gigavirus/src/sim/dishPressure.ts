import type { Creature, HunterSlots } from "./types.ts";

export interface DishPressure {
  largerShareEnd: number;
  amoebaCap: number;
  rotiferCap: number;
  chaseSpeed: number;
  chaseSpeedEarly: number;
  chaseRampFrom: number;
  chaseRampTo: number;
  chaseAccel: number;
  chaseSense: number;
  chaseGiveUp: number;
  chaseMost: number;
  chaseRest: number;
  chaseRead: number;
  huntersEarly: number;
  huntersLate: number;
  huntersLateAt: number;
  alertGap: number;
  pullStrength: number;
  pullRange: number;
  pullPlayer: number;
  wallLane: number;
  followBand: number;
  followReach: number;
  followAhead: number;
  soloR: number;
}

export const DISH_PRESSURE_OFF: Readonly<DishPressure> = {
  largerShareEnd: 0.15,
  amoebaCap: 4,
  rotiferCap: 2,
  chaseSpeed: 64,
  chaseSpeedEarly: 64,
  chaseRampFrom: 0.25,
  chaseRampTo: 0.5,
  chaseAccel: 90,
  chaseSense: 300,
  chaseGiveUp: 2.4,
  chaseMost: Number.POSITIVE_INFINITY,
  chaseRest: 0,
  chaseRead: 0,
  huntersEarly: 99,
  huntersLate: 99,
  huntersLateAt: 1,
  alertGap: 0,
  pullStrength: 270,
  pullRange: 4.6,
  pullPlayer: 1,
  wallLane: 0,
  followBand: 0,
  followReach: 0,
  followAhead: 0,
  soloR: 0,
};

export const DISH_PRESSURE: DishPressure = {
  largerShareEnd: 0.34,
  amoebaCap: 6,
  rotiferCap: 4,
  chaseSpeed: 140,
  chaseSpeedEarly: 140,
  chaseRampFrom: 0.25,
  chaseRampTo: 0.5,
  chaseAccel: 300,
  chaseSense: 440,
  chaseGiveUp: 1.4,
  chaseMost: 2.5,
  chaseRest: 2,
  chaseRead: 1,
  huntersEarly: 1,
  huntersLate: 2,
  huntersLateAt: 0.65,
  alertGap: 1.5,
  pullStrength: 340,
  pullRange: 4.9,
  pullPlayer: 0.15,
  wallLane: 80,
  followBand: 200,
  followReach: 1400,
  followAhead: 1.4,
  soloR: 15,
};

export function setDishPressure(over: Partial<DishPressure>): void {
  Object.assign(DISH_PRESSURE, over);
}

function isKey(key: string): key is keyof DishPressure {
  return Object.hasOwn(DISH_PRESSURE_OFF, key);
}

export function parseDishPressure(spec: string): Partial<DishPressure> {
  const out: Partial<DishPressure> = {};
  for (const part of spec.split(",")) {
    const [key = "", raw = ""] = part.split(":").map((s) => s.trim());
    if (key === "off") {
      Object.assign(out, DISH_PRESSURE_OFF);
      continue;
    }
    const v = Number.parseFloat(raw);
    if (isKey(key) && Number.isFinite(v) && v >= 0) {
      out[key] = v;
    }
  }
  return out;
}

export function dishCap(speciesId: string): number | undefined {
  if (speciesId === "amoeba") {
    return DISH_PRESSURE.amoebaCap;
  }
  return speciesId === "rotifer" ? DISH_PRESSURE.rotiferCap : undefined;
}

export function vortexRange(c: Creature): number {
  return c.r * DISH_PRESSURE.pullRange;
}

export function chaseSpeed(progress: number): number {
  const p = DISH_PRESSURE;
  const span = Math.max(1e-6, p.chaseRampTo - p.chaseRampFrom);
  const u = Math.min(1, Math.max(0, (progress - p.chaseRampFrom) / span));
  return p.chaseSpeedEarly + (p.chaseSpeed - p.chaseSpeedEarly) * u;
}

export function huntersAllowed(slots: HunterSlots, progress: number): number {
  return progress < slots.huntersLateAt ? slots.huntersEarly : slots.huntersLate;
}
