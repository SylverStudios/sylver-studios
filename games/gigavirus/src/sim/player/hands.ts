export interface HandsTuning {
  speed: number;
  curve: number;
  accelT: number;
  brakeT: number;
  gripT: number;
  lungeTime: number;
  lungeDist: number;
  recharge: number;
  charges: number;
}

export interface HandsVelocity {
  vx: number;
  vy: number;
}

export interface HandsBody extends HandsVelocity {
  x: number;
  y: number;
  charges: number;
  rechargeT: number;
  lungeT: number;
  lungeX: number;
  lungeY: number;
  lastMoveX: number;
  lastMoveY: number;
}

export interface HandsInput {
  moveX: number;
  moveY: number;
  lunge: boolean;
  aimX?: number;
  aimY?: number;
}

export interface HandsDir {
  x: number;
  y: number;
}

export interface HandsLunge {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface HandsStep {
  ready: boolean;
  lunge: HandsLunge | null;
  ended: boolean;
}

export interface HandsDish {
  hw: number;
  hh: number;
  rc: number;
}

export function steerRate(
  vx: number,
  vy: number,
  tx: number,
  ty: number,
  accel: number,
  brake: number,
): number {
  if (accel === brake) {
    return accel;
  }
  const sp = Math.sqrt(vx * vx + vy * vy);
  const tl = Math.sqrt(tx * tx + ty * ty);
  return tl < sp - 1 || tx * vx + ty * vy < 0.7 * tl * sp ? brake : accel;
}

export function t90Factor(t90: number, dt: number): number {
  return 1 - Math.exp((-Math.LN10 / t90) * dt);
}

export function steerFactors(
  v: HandsVelocity,
  tx: number,
  ty: number,
  a: number,
  b: number,
  g: number,
): void {
  if (g <= 0) {
    const k = steerRate(v.vx, v.vy, tx, ty, a, b);
    v.vx += (tx - v.vx) * k;
    v.vy += (ty - v.vy) * k;
    return;
  }
  const tl = Math.sqrt(tx * tx + ty * ty);
  if (tl < 1e-6) {
    v.vx -= v.vx * g;
    v.vy -= v.vy * g;
    return;
  }
  const ux = tx / tl;
  const uy = ty / tl;
  const par = v.vx * ux + v.vy * uy;
  const px = v.vx - par * ux;
  const py = v.vy - par * uy;
  const kp = par >= 0 && par < tl ? a : g;
  const np = par + (tl - par) * kp;
  v.vx = np * ux + px * (1 - g);
  v.vy = np * uy + py * (1 - g);
}

export function steerHands(
  v: HandsVelocity,
  tx: number,
  ty: number,
  h: HandsTuning,
  dt: number,
): void {
  steerFactors(
    v,
    tx,
    ty,
    t90Factor(h.accelT, dt),
    t90Factor(h.brakeT, dt),
    h.gripT > 0 ? t90Factor(h.gripT, dt) : 0,
  );
}

export function stickTarget(input: HandsInput, h: HandsTuning): HandsDir {
  const mag = Math.min(1, Math.hypot(input.moveX, input.moveY));
  if (mag <= 0) {
    return { x: 0, y: 0 };
  }
  const speed = h.speed * mag ** h.curve;
  return { x: (input.moveX / mag) * speed, y: (input.moveY / mag) * speed };
}

export function noteMove(p: HandsBody, input: HandsInput): void {
  const mag = Math.min(1, Math.hypot(input.moveX, input.moveY));
  if (mag > 0.02) {
    p.lastMoveX = input.moveX / mag;
    p.lastMoveY = input.moveY / mag;
  }
}

export function lungeDir(p: HandsBody, input: HandsInput): HandsDir {
  const aim = Math.hypot(input.aimX ?? 0, input.aimY ?? 0);
  const mag = Math.hypot(input.moveX, input.moveY);
  if (aim > 1e-6) {
    return { x: (input.aimX ?? 0) / aim, y: (input.aimY ?? 0) / aim };
  }
  if (mag > 0.02) {
    return { x: input.moveX / mag, y: input.moveY / mag };
  }
  return { x: p.lastMoveX, y: p.lastMoveY };
}

export function rechargeStep(p: HandsBody, h: HandsTuning, dt: number): boolean {
  if (p.charges >= h.charges) {
    return false;
  }
  p.rechargeT += dt;
  if (p.rechargeT < h.recharge) {
    return false;
  }
  p.rechargeT = 0;
  p.charges++;
  return true;
}

export function lungeStep(p: HandsBody, h: HandsTuning, dt: number): void {
  const T = h.lungeTime;
  const v0 = (2 * h.lungeDist) / T;
  const a = p.lungeT;
  const b = Math.min(T, a + dt);
  const d = v0 * (b - a - (b * b - a * a) / (2 * T));
  p.x += p.lungeX * d;
  p.y += p.lungeY * d;
  p.lungeT = b;
  const v = v0 * (1 - b / T);
  p.vx = p.lungeX * v;
  p.vy = p.lungeY * v;
}

export function reversalTime(h: HandsTuning): number {
  if (h.gripT <= 0) {
    return (h.accelT * Math.log(20)) / Math.LN10;
  }
  const dt = 1 / 240;
  const v: HandsVelocity = { vx: -h.speed, vy: 0 };
  let t = 0;
  while (v.vx < 0.9 * h.speed && t < 5) {
    steerHands(v, h.speed, 0, h, dt);
    t += dt;
  }
  return t;
}

export function stepHands(
  p: HandsBody,
  input: HandsInput,
  h: HandsTuning,
  dt: number,
  canLunge: boolean,
): HandsStep {
  noteMove(p, input);
  const ready = rechargeStep(p, h, dt);
  let lunge: HandsLunge | null = null;
  if (canLunge && input.lunge && p.lungeT < 0 && p.charges > 0) {
    const dir = lungeDir(p, input);
    p.lungeT = 0;
    p.lungeX = dir.x;
    p.lungeY = dir.y;
    p.charges--;
    lunge = { x: p.x, y: p.y, dx: dir.x, dy: dir.y };
  }
  let ended = false;
  if (p.lungeT >= 0) {
    lungeStep(p, h, dt);
    if (p.lungeT >= h.lungeTime) {
      p.lungeT = -1;
      ended = true;
    }
  } else {
    const tgt = stickTarget(input, h);
    steerHands(p, tgt.x, tgt.y, h, dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  return { ready, lunge, ended };
}
