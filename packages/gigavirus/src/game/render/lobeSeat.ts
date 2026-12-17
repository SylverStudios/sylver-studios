import type { AlphaMask, BodyPose } from "./foldSeat.ts";

/**
 * The Macrophage's recruit lobe: where it seats on the tissue her body frame actually draws,
 * and which strip frame shows at a point in the recruit tell.
 */
export const LOBE = {
  rays: 720,
  reach: 122,
  solid: 96,
  run: 5,
  /** Elapsed tell, in seconds, at which each strip frame starts. */
  starts: [0, 0.1, 0.24, 0.4, 0.64],
  /** How long the red bud plays on a freshly released recruit, one cell per even step. */
  budSkin: 0.1,
} as const;

/**
 * For each of `LOBE.rays` local bearings from the art pivot, the outermost centre of
 * `LOBE.run` consecutive solid samples at whole-texel steps, so a lone tooth or speck never
 * becomes a perch. 0 where no run exists.
 */
export function lobeRadii(mask: AlphaMask, originX: number, originY: number): Float32Array {
  const out = new Float32Array(LOBE.rays);
  const half = Math.floor(LOBE.run / 2);
  for (let k = 0; k < LOBE.rays; k++) {
    const a = (k * 2 * Math.PI) / LOBE.rays;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let streak = 0;
    let best = 0;
    for (let d = 0; d <= LOBE.reach; d++) {
      const x = Math.floor(originX + d * c);
      const y = Math.floor(originY + d * s);
      const solid =
        x >= 0 && y >= 0 && x < mask.w && y < mask.h && mask.a[y * mask.w + x] > LOBE.solid;
      streak = solid ? streak + 1 : 0;
      if (streak >= LOBE.run) {
        best = d - half;
      }
    }
    out[k] = best;
  }
  return out;
}

/**
 * The lobe's root for world `bearing` on a body drawn at `pose`: the ray goes into body-local
 * space through the drawn rotation and scale, takes that bearing's seat, and comes back out.
 */
export function lobeSeat(
  radii: Float32Array,
  pose: BodyPose,
  bearing: number,
  out: { x: number; y: number },
): void {
  const lx = Math.cos(bearing - pose.rotation) / pose.scaleX;
  const ly = Math.sin(bearing - pose.rotation) / pose.scaleY;
  const l = Math.hypot(lx, ly) || 1;
  const n = radii.length;
  const k = Math.round((Math.atan2(ly, lx) / (2 * Math.PI)) * n);
  const rho = radii[((k % n) + n) % n];
  const px = (lx / l) * rho * pose.scaleX;
  const py = (ly / l) * rho * pose.scaleY;
  const c = Math.cos(pose.rotation);
  const s = Math.sin(pose.rotation);
  out.x = pose.x + px * c - py * s;
  out.y = pose.y + px * s + py * c;
}

/** The strip frame `elapsed` seconds into the tell, skipping any steps a slow frame missed. */
export function lobeFrame(elapsed: number): number {
  let f = 0;
  for (let i = 0; i < LOBE.starts.length; i++) {
    if (elapsed >= LOBE.starts[i]) {
      f = i;
    }
  }
  return f;
}

/** The bud cell on a recruit `age` seconds after release, or -1 once it is its own body. */
export function budCell(age: number, cells: number): number {
  if (age < 0 || age >= LOBE.budSkin) {
    return -1;
  }
  return Math.min(cells - 1, Math.floor((age / LOBE.budSkin) * cells + 1e-9));
}
