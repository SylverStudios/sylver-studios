import { len } from "../math.ts";
import { C3 } from "./colony3.ts";
import type { C3Config, C3Input, C3Kit, C3Player } from "./colony3.ts";
import { dishClamp, steerRate } from "./c3route.ts";
import type { Vec } from "./c3feed.ts";

export interface HandsDish {
  hw: number;
  hh: number;
  rc: number;
}

export interface HandsStep {
  ready: boolean;
  lunge: { x: number; y: number; dx: number; dy: number } | null;
  ended: boolean;
}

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

export function lungeDir(p: C3Player, input: C3Input): Vec {
  const aim = len(input.aimX ?? 0, input.aimY ?? 0);
  const mag = len(input.moveX, input.moveY);
  if (aim > 1e-6) {
    return { x: (input.aimX ?? 0) / aim, y: (input.aimY ?? 0) / aim };
  }
  if (mag > 0.02) {
    return { x: input.moveX / mag, y: input.moveY / mag };
  }
  return { x: p.lastMoveX, y: p.lastMoveY };
}

export function stepHands(
  p: C3Player,
  input: C3Input,
  cfg: C3Config,
  kit: C3Kit,
  dt: number,
  dish: HandsDish,
  canLunge: boolean,
): HandsStep {
  const out: HandsStep = { ready: false, lunge: null, ended: false };
  const bodyR = p.d / 2;
  const mag = Math.min(1, len(input.moveX, input.moveY));
  if (mag > 0.02) {
    p.lastMoveX = input.moveX / mag;
    p.lastMoveY = input.moveY / mag;
  }
  p.recovery = Math.max(0, p.recovery - dt);
  p.grace = Math.max(0, p.grace - dt);
  if (p.charges < kit.lungeCharges) {
    p.rechargeT += dt;
    if (p.rechargeT >= cfg.lungeRecharge) {
      p.rechargeT = 0;
      p.charges++;
      out.ready = true;
    }
  }
  if (input.lunge && p.lungeT < 0 && p.charges > 0 && canLunge) {
    const dir = lungeDir(p, input);
    p.lungeT = 0;
    p.lungeX = dir.x;
    p.lungeY = dir.y;
    p.lungeSeam = false;
    p.kickT = -1;
    p.charges--;
    out.lunge = { x: p.x, y: p.y, dx: dir.x, dy: dir.y };
  }
  if (p.lungeT >= 0) {
    const T = C3.lungeTime;
    const v0 = (2 * cfg.lungeDist) / T;
    const a = p.lungeT;
    const b = Math.min(T, a + dt);
    const d = v0 * (b - a - (b * b - a * a) / (2 * T));
    p.x += p.lungeX * d;
    p.y += p.lungeY * d;
    p.lungeT = b;
    const v = v0 * (1 - b / T);
    p.vx = p.lungeX * v;
    p.vy = p.lungeY * v;
    if (dishClamp(p, dish.hw, dish.hh, dish.rc, bodyR)) {
      p.lungeT = T;
    }
    if (p.lungeT >= T) {
      p.lungeT = -1;
      const sp = len(p.vx, p.vy);
      if (sp > C3.P) {
        p.vx *= C3.P / sp;
        p.vy *= C3.P / sp;
      }
      out.ended = true;
    }
  } else {
    const speed = C3.P * Math.pow(mag, C3.stickCurve);
    const tx = mag > 0 ? (input.moveX / mag) * speed : 0;
    const ty = mag > 0 ? (input.moveY / mag) * speed : 0;
    const k = steerRate(
      p.vx,
      p.vy,
      tx,
      ty,
      1 - Math.exp((-Math.LN10 / cfg.accelT) * dt),
      1 - Math.exp((-Math.LN10 / cfg.brakeT) * dt),
    );
    p.vx += (tx - p.vx) * k;
    p.vy += (ty - p.vy) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  dishClamp(p, dish.hw, dish.hh, dish.rc, bodyR);
  const sp = len(p.vx, p.vy);
  if (sp > 8) {
    p.faceX = p.vx / sp;
    p.faceY = p.vy / sp;
  }
  return out;
}
