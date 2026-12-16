import { len } from "../math.ts";
import { stepHands } from "../player/hands.ts";
import type { HandsDish, HandsStep, HandsTuning } from "../player/hands.ts";
import { dishClamp } from "./c3route.ts";
import { C3 } from "./colony3.ts";
import type { C3Config, C3Input, C3Kit, C3Player } from "./colony3.ts";

export function newHands(kit: C3Kit, x: number, y: number, d: number): C3Player {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    d,
    food: 0,
    capsid: kit.capsid,
    maxCapsid: kit.capsid,
    charges: kit.lungeCharges,
    rechargeT: 0,
    recovery: 0,
    grace: 0,
    lungeT: -1,
    lungeX: 0,
    lungeY: -1,
    lungeSeam: false,
    kickT: -1,
    kickX: 0,
    kickY: 0,
    kickNx: 0,
    kickNy: -1,
    kickSteer: false,
    faceX: 0,
    faceY: -1,
    dormantUsed: false,
    lastMoveX: 0,
    lastMoveY: -1,
  };
}

export function dishHands(cfg: C3Config, kit: C3Kit): HandsTuning {
  return {
    speed: C3.P,
    curve: C3.stickCurve,
    accelT: cfg.accelT,
    brakeT: cfg.brakeT,
    gripT: cfg.gripT,
    lungeTime: C3.lungeTime,
    lungeDist: cfg.lungeDist,
    recharge: cfg.lungeRecharge,
    charges: kit.lungeCharges,
  };
}

export function stepDishHands(
  p: C3Player,
  input: C3Input,
  h: HandsTuning,
  dt: number,
  dish: HandsDish,
  canLunge: boolean,
): HandsStep {
  p.recovery = Math.max(0, p.recovery - dt);
  p.grace = Math.max(0, p.grace - dt);
  const out = stepHands(p, input, h, dt, canLunge);
  const lunging = p.lungeT >= 0;
  if (dishClamp(p, dish.hw, dish.hh, dish.rc, p.d / 2) && lunging) {
    p.lungeT = -1;
    out.ended = true;
  }
  if (out.ended) {
    const sp = len(p.vx, p.vy);
    if (sp > h.speed) {
      p.vx *= h.speed / sp;
      p.vy *= h.speed / sp;
    }
  }
  const sp = len(p.vx, p.vy);
  if (sp > 8) {
    p.faceX = p.vx / sp;
    p.faceY = p.vy / sp;
  }
  return out;
}
