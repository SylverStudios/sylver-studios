import type { Steer } from "./behaviors.ts";
import { len } from "./math.ts";
import { TUNING } from "./tuning.ts";
import { bodyRadius, speciesById } from "./species.ts";
import { inView, touchesView, underControl } from "./threatGate.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, SpeciesDef } from "./types.ts";
import { veinTell } from "./veinExit.ts";
import {
  VEIN_DAM,
  VEIN_LOCK,
  veinCommitted,
  veinPrime,
  veinRecovering,
  veinTelling,
} from "./veinBehaviors.ts";

/**
 * The Vein's dispatch. After `quiet` seconds with no attack in play (a volley counts until it is loosed), one
 * still-red hunter of her band is sent to a clear shoulder just past her next meal: an
 * off-screen one is moved to the screen's edge on that side, and it closes there, so its own
 * tell starts under every usual read rule, lock and exit proof, with no settling left before it. An
 * approach that fails (it falls behind her, turns to food or runs past `giveUp`) is dropped, and the
 * next dispatch repositions. From band 5, red attackers are kept on hand once every native one has
 * become food: up to `keep.count` keepers, the only bodies ever sized past their species, each reused
 * off screen for as long as it lives. There the quiet counts only dispatch's own attacks, so ambient
 * volleys do not hold back the next hunter.
 */
export const VEIN_DISPATCH = {
  quiet: 2,
  /** Quiet seconds after which the next hunter waits off screen on its shoulder, held from attacking until the quiet is up. */
  stage: 1,
  stageMax: 4,
  /** Her radius from which dispatch runs, and the seconds after she first reaches it before the first one. */
  fromR: 15,
  intro: 5,
  /** Hunters by her size band (band 0 is left to the intro). */
  roster: [[], ["neutrophil"], ["neutrophil", "bcell"], ["bcell"], ["bcell"]],
  /** Still red through the approach: at least this times her edible radius. */
  red: 1.06,
  /** Where her next meal is looked for: within this many seconds of her travel, this far off her line (cosine). */
  mealAhead: 2.2,
  mealCone: 0.5,
  /** With no meal ahead, the shoulder sits this many seconds of her travel ahead. */
  ahead: 1.2,
  /** How far off her line the shoulder sits, past both bodies: a lunger's share of its dash, a shooter's keep. */
  lungeOff: 0.7,
  shootOff: 0.6,
  giveUp: 3.5,
  /** Approach speed, as a multiple of the hunter's own top speed. */
  pace: 1.8,
  steer: 3,
  /** Band 5's keepers: at most `count`, each sized this far above her edible radius and at least its native size. */
  keep: { fromR: 47.5, species: "bcell", above: 1.12, count: 2 },
  /**
   * The band-4 peak: up to `count` times a Vein (the peak and its reprise, one at a time), a
   * B-cell sent in band 4 waits on the shoulder past the next rich red-cell run ahead of her
   * (at least `cells` edible red cells within `ahead` seconds of her travel and `cone` of her
   * line), rather than past the single next meal. Sent from off screen, it is sized there to stay
   * red by `margin` at the edible radius she reaches by eating that run and growing at her recent
   * rate for `lead` seconds plus its approach. It is skipped when band 4 has less than `fit`
   * seconds of her growth left, or when that size would pass critical mass. Its station is ahead of
   * her line as far as its whole body still shows (`inset` inside the view, below the `hud` band),
   * `berth` of her radius clear of her line on the side off the controls; while wholly out of view it
   * is kept on that offset. Its tell starts only from in front of her (its body past hers
   * along her line by `front` of her radius, now and at the lock), wholly in view and clear of the
   * controls, and only once it has held there for `fresh` seconds, her reaction. One that cannot get there by
   * `giveUp`, or that falls behind her, stands down: it swims off her line, held from any attack for
   * `standDown` seconds and until it is off screen, and nothing is owed.
   */
  intercept: {
    on: true,
    band: 3,
    count: 2,
    ahead: 4,
    cone: 0.45,
    cells: 3,
    margin: 1.06,
    lead: 2.2,
    fit: 4.5,
    front: 0.5,
    fresh: 0.4,
    berth: 1,
    hud: 0.2,
    inset: 8,
    standDown: 3,
  },
};

const EDGES = [15, 22.5, 32.5, 47.5];
const FLOW: Vec2 = { x: 0, y: 0 };
const AT: Vec2 = { x: 0, y: 0 };

function bandOf(r: number): number {
  let n = 0;
  while (n < EDGES.length && r >= EDGES[n]) {
    n++;
  }
  return n;
}

export class VeinDispatch {
  private id = 0;
  private staged = 0;
  private stagedAt = 0;
  private readonly keepers: Array<number> = [];
  private last = 0;
  private since = 0;
  private side = 1;
  private busyAt = Number.NEGATIVE_INFINITY;
  private firstAt = Number.NEGATIVE_INFINITY;
  /** Her area over the last few seconds, as time, area pairs. */
  private readonly grew: Array<number> = [];
  private interceptor = 0;
  private cutting = false;
  private standing = 0;
  private frontSince: number | undefined;
  private stoodAt = 0;
  readonly metrics = {
    sent: 0,
    moved: 0,
    spawned: 0,
    dropped: 0,
    keepers: 0,
    intercepts: 0,
    noRun: 0,
    tooLate: 0,
    outgrown: 0,
    resized: 0,
    fronted: 0,
    unfronted: 0,
    stoodDown: 0,
  };

  /** The hunter sent to cut across the next red-cell run, while it is out. */
  get interceptorId(): number {
    return this.interceptor;
  }

  get hunterId(): number {
    return this.id;
  }

  get keeperIds(): ReadonlyArray<number> {
    return this.keepers;
  }

  /** Whether this body's attack is dispatch's own: the hunter out now or last sent, or a keeper. */
  owns(id: number): boolean {
    return id !== 0 && (id === this.id || id === this.last || this.keepers.includes(id));
  }

  /** `busy`: a tell, lunge, dam or pursuit is in play. `skip`: bodies another rule already steers. */
  update(host: ThreatHost, busy: boolean, skip: ReadonlySet<number>, released = false): void {
    const t = host.time;
    const p = host.player;
    if (!host.active || !p.alive || host.graceR > 0 || p.r < VEIN_DISPATCH.fromR || released) {
      this.drop(host);
      this.busyAt = t;
      if (p.r < VEIN_DISPATCH.fromR) {
        this.firstAt = Number.NEGATIVE_INFINITY;
      }
      return;
    }
    if (this.firstAt === Number.NEGATIVE_INFINITY) {
      this.firstAt = t;
    }
    this.grew.push(t, p.r * p.r);
    while (this.grew.length > 4 && t - this.grew[0] > 3) {
      this.grew.splice(0, 2);
    }
    if (p.r >= VEIN_DISPATCH.keep.fromR ? this.keeping(host) : busy) {
      this.busyAt = t;
    }
    const c = this.id ? host.byId(this.id) : undefined;
    if (this.id && (!c || !this.holds(c, host))) {
      if (c && !veinTelling(c) && !veinCommitted(c)) {
        this.metrics.dropped++;
        if (c.id === this.interceptor) {
          this.standing = c.id;
          this.stoodAt = t;
          this.metrics.stoodDown++;
        }
      }
      this.drop(host);
    }
    const stood = this.standing ? host.byId(this.standing) : undefined;
    if (
      this.standing &&
      (!stood?.alive ||
        (t - this.stoodAt > VEIN_DISPATCH.intercept.standDown &&
          !touchesView(host.view, stood.x, stood.y, stood.r)))
    ) {
      if (stood) {
        stood.noCull = this.keepers.includes(stood.id);
      }
      if (this.standing === this.interceptor) {
        this.interceptor = 0;
      }
      this.standing = 0;
    }
    const icp =
      this.interceptor && this.interceptor !== this.standing
        ? host.byId(this.interceptor)
        : undefined;
    if (icp?.alive && !veinTelling(icp) && !veinCommitted(icp)) {
      this.hold(icp, host);
    }
    if (icp?.alive && !veinTelling(icp) && this.ahead(icp, host)) {
      this.frontSince ??= t;
    } else if (!icp || !veinTelling(icp)) {
      this.frontSince = undefined;
    }
    const staged = this.staged ? host.byId(this.staged) : undefined;
    if (this.staged && (!staged || !this.waits(staged, host))) {
      if (staged) {
        staged.noCull = this.keepers.includes(staged.id);
        if (staged.id === this.interceptor && !veinTelling(staged) && !veinCommitted(staged)) {
          this.standing = staged.id;
          this.stoodAt = t;
          this.metrics.stoodDown++;
        }
      }
      this.staged = 0;
    }
    const quiet = t - this.busyAt;
    if (this.id !== 0 || t - this.firstAt < VEIN_DISPATCH.intro) {
      return;
    }
    if (quiet >= VEIN_DISPATCH.quiet) {
      const next = this.staged ? host.byId(this.staged) : undefined;
      this.staged = 0;
      if (next) {
        this.start(next, host);
      } else {
        this.send(host, skip, false);
      }
    } else if (quiet >= VEIN_DISPATCH.stage && this.staged === 0) {
      this.send(host, skip, true);
    }
  }

  /** Whether this body waits off screen for the quiet to end: it is not to start an attack yet. */
  held(id: number): boolean {
    return id !== 0 && (id === this.staged || id === this.standing);
  }

  /** Whether `c` may start its tell: the interceptor only from in front of her line, now and at its lock. */
  fronts(c: Creature, host: ThreatHost): boolean {
    if (c.id === 0 || c.id !== this.interceptor) {
      return true;
    }
    if (
      this.ahead(c, host) &&
      this.frontSince !== undefined &&
      host.time - this.frontSince >= VEIN_DISPATCH.intercept.fresh - 1e-9
    ) {
      return true;
    }
    this.metrics.unfronted++;
    return false;
  }

  /** Keeps an interceptor that is wholly out of view on its offset from her line, as far ahead of her as it is. */
  private hold(c: Creature, host: ThreatHost): void {
    const v = host.view;
    if (touchesView(v, c.x, c.y, c.r + 6)) {
      return;
    }
    const p = host.player;
    const u = this.travel(host);
    const along = (c.x - p.x) * u.x + (c.y - p.y) * u.y;
    if (along <= 0) {
      return;
    }
    const off = this.crossing(c.r, host);
    const x = p.x + u.x * along - u.y * this.side * off;
    const y = p.y + u.y * along + u.x * this.side * off;
    if (!touchesView(v, x, y, c.r + 6) && this.clear(host, x, y, c.r, c.id) > 0) {
      c.x = x;
      c.y = y;
    }
  }

  /** Whether `c` is past her along her line by its berth, now and at its lock, and shown whole, off the controls. */
  private ahead(c: Creature, host: ThreatHost): boolean {
    const v = host.view;
    if (!inView(v, c.x, c.y, c.r) || underControl(v, host.zones, c.x, c.y, c.r)) {
      return false;
    }
    const p = host.player;
    const u = this.travel(host);
    const f = host.flowAt(p.x, p.y, FLOW);
    const lead = Math.max(0, veinTell(c) - VEIN_LOCK);
    const need = p.r + c.r + p.r * VEIN_DISPATCH.intercept.front;
    const now = (c.x - p.x) * u.x + (c.y - p.y) * u.y;
    const atLock = now - ((p.vx + f.x) * u.x + (p.vy + f.y) * u.y) * lead;
    return now >= need && atLock >= need;
  }

  private waits(c: Creature, host: ThreatHost): boolean {
    if (!c.alive || c.r < host.edibleR * VEIN_DISPATCH.red || veinTelling(c) || veinCommitted(c)) {
      return false;
    }
    if (host.time - this.stagedAt > VEIN_DISPATCH.stageMax) {
      return false;
    }
    const p = host.player;
    const u = this.travel(host);
    return (c.x - p.x) * u.x + (c.y - p.y) * u.y > -(p.r + c.r);
  }

  /** Steers the dispatched hunter onto its shoulder until its own attack begins; a staged one holds still. */
  guide(c: Creature, host: ThreatHost, out: Steer): boolean {
    if (c.id !== 0 && c.id === this.standing) {
      const p = host.player;
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      const top = c.species.params.speed * (host.creatureSpeed ?? 1);
      out.ax = ((dx / d) * top - c.vx) * VEIN_DISPATCH.steer;
      out.ay = ((dy / d) * top - c.vy) * VEIN_DISPATCH.steer;
      out.cap = top;
      return true;
    }
    if (c.id !== 0 && c.id === this.staged) {
      out.ax = -c.vx * VEIN_DISPATCH.steer;
      out.ay = -c.vy * VEIN_DISPATCH.steer;
      out.cap = c.species.params.speed;
      return true;
    }
    if (c.id !== this.id || veinTelling(c) || veinCommitted(c) || veinRecovering(c)) {
      return false;
    }
    this.cutting = c.id === this.interceptor;
    this.shoulder(c, host, this.side, AT);
    this.cutting = false;
    const dx = AT.x - c.x;
    const dy = AT.y - c.y;
    const d = len(dx, dy);
    const top = c.species.params.speed * VEIN_DISPATCH.pace * (host.creatureSpeed ?? 1);
    const v = Math.min(top, d * 2);
    const ux = d > 1 ? dx / d : 0;
    const uy = d > 1 ? dy / d : 0;
    out.ax = (ux * v - c.vx) * VEIN_DISPATCH.steer;
    out.ay = (uy * v - c.vy) * VEIN_DISPATCH.steer;
    out.cap = top;
    return true;
  }

  forget(id: number): void {
    if (id === this.id) {
      this.id = 0;
    }
    if (id === this.last) {
      this.last = 0;
    }
    if (id === this.staged) {
      this.staged = 0;
    }
    if (id === this.interceptor) {
      this.interceptor = 0;
    }
    if (id === this.standing) {
      this.standing = 0;
    }
    const k = this.keepers.indexOf(id);
    if (k >= 0) {
      this.keepers.splice(k, 1);
    }
  }

  private holds(c: Creature, host: ThreatHost): boolean {
    if (!c.alive || c.r < host.edibleR) {
      return false;
    }
    if (veinTelling(c) || veinCommitted(c)) {
      return false;
    }
    if (host.time - this.since > VEIN_DISPATCH.giveUp) {
      return false;
    }
    const p = host.player;
    const u = this.travel(host);
    const along = (c.x - p.x) * u.x + (c.y - p.y) * u.y;
    return along > -(p.r + c.r);
  }

  private drop(host: ThreatHost): void {
    const c = this.id ? host.byId(this.id) : undefined;
    if (c) {
      c.noCull = this.keepers.includes(c.id);
    }
    this.id = 0;
  }

  /** Her direction of travel over the ground, or toward the middle while she idles. */
  private travel(host: ThreatHost): Vec2 {
    const p = host.player;
    const f = host.flowAt(p.x, p.y, FLOW);
    const vx = p.vx + f.x;
    const vy = p.vy + f.y;
    const s = len(vx, vy);
    if (s > 20) {
      return { x: vx / s, y: vy / s };
    }
    const d = len(p.x, p.y) || 1;
    return { x: -p.x / d, y: -p.y / d };
  }

  /** The meal she is heading for: the best food ahead of her within a couple of seconds of travel. */
  private meal(host: ThreatHost, u: Vec2): Creature | undefined {
    const p = host.player;
    const reach = host.topSpeed * VEIN_DISPATCH.mealAhead;
    let best: Creature | undefined;
    let score = 0;
    for (const o of host.creatures) {
      if (!o.alive || o.species.hazard || o.r >= host.edibleR || o.species.spawnWeight <= 0) {
        continue;
      }
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = len(dx, dy) || 1;
      if (d > reach || (dx * u.x + dy * u.y) / d < VEIN_DISPATCH.mealCone) {
        continue;
      }
      const s = (o.r * o.r) / Math.pow(d + 20, 1.35);
      if (s > score) {
        score = s;
        best = o;
      }
    }
    return best;
  }

  /** Her area's growth rate over the last few seconds. */
  private growth(): number {
    const g = this.grew;
    const span = g.length >= 4 ? (g.at(-2) ?? 0) - g[0] : 0;
    return span > 0.5 ? Math.max(0, ((g.at(-1) ?? 0) - g[1]) / span) : 0;
  }

  /** Whether this band-4 send is the peak's interception, counting why not once it could be. */
  private intercepting(c: { species: SpeciesDef }, host: ThreatHost): boolean {
    const q = VEIN_DISPATCH.intercept;
    const p = host.player;
    if (
      !q.on ||
      c.species.behavior !== "shooter" ||
      bandOf(p.r) !== q.band ||
      this.metrics.intercepts >= q.count
    ) {
      return false;
    }
    const rate = this.growth();
    const top = EDGES[q.band] ?? TUNING.criticalRadius;
    if (rate > 0 && (top * top - p.r * p.r) / rate < q.fit) {
      this.metrics.tooLate++;
      return false;
    }
    if (!this.run(host, this.travel(host))) {
      this.metrics.noRun++;
      return false;
    }
    if (this.interceptReach(p, host) > Math.max(p.r, TUNING.criticalRadius)) {
      this.metrics.outgrown++;
      return false;
    }
    return true;
  }

  /** The next rich red-cell run ahead of her: the area-weighted middle of its edible cells, and their total area. */
  private run(
    host: ThreatHost,
    u: Vec2,
  ): { x: number; y: number; r: number; area: number } | undefined {
    const q = VEIN_DISPATCH.intercept;
    const p = host.player;
    const reach = host.topSpeed * q.ahead;
    let n = 0;
    let w = 0;
    let x = 0;
    let y = 0;
    let far = 0;
    for (const o of host.creatures) {
      if (!o.alive || o.species.id !== "redcell" || o.r >= host.edibleR) {
        continue;
      }
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = len(dx, dy) || 1;
      if (d > reach || (dx * u.x + dy * u.y) / d < q.cone) {
        continue;
      }
      const a = o.r * o.r;
      n++;
      w += a;
      x += o.x * a;
      y += o.y * a;
      far = Math.max(far, dx * u.x + dy * u.y);
    }
    if (n < q.cells || w <= 0) {
      return undefined;
    }
    x /= w;
    y /= w;
    const along = (x - p.x) * u.x + (y - p.y) * u.y;
    return { x, y, r: Math.max(0, far - along), area: w };
  }

  /** Her radius after the run ahead (at her meal gain) or her recent growth over `lead` plus the approach from `c`. */
  private interceptReach(c: { x: number; y: number }, host: ThreatHost): number {
    const q = VEIN_DISPATCH.intercept;
    const p = host.player;
    const run = this.run(host, this.travel(host));
    const burst = run ? run.area * (host.mealGain ?? 1) : 0;
    const after = q.lead + len(c.x - p.x, c.y - p.y) / Math.max(1, host.topSpeed);
    return Math.sqrt(p.r * p.r + Math.max(this.growth() * after, burst));
  }

  /** The radius an interceptor sent from `c` needs to stay red through its release, times `margin`. */
  private interceptSize(c: { x: number; y: number }, host: ThreatHost): number {
    const p = host.player;
    const r = Math.min(this.interceptReach(c, host), Math.max(p.r, TUNING.criticalRadius));
    return (host.edibleR / p.r) * r * VEIN_DISPATCH.intercept.margin;
  }

  /** How far off her line a hunter of this kind waits for her. */
  private offset(def: SpeciesDef, r: number, host: ThreatHost): number {
    const p = host.player;
    const q = def.params;
    if (def.behavior === "lumber") {
      return r + p.r * 0.5 + VEIN_DAM.frac * r * 0.5;
    }
    if (def.behavior === "shooter") {
      return p.r + r + (q.keepDistance ?? 220) * VEIN_DISPATCH.shootOff + p.r;
    }
    const dash = (q.dashSpeed ?? 480) * (q.dashTime ?? 0.4) * (host.creatureSpeed ?? 1);
    return p.r + r + dash * VEIN_DISPATCH.lungeOff;
  }

  /** How far ahead of her along `u` a body of radius `r` still shows whole, below the HUD band. */
  private reach(r: number, host: ThreatHost, u: Vec2): number {
    const v = host.view;
    const p = host.player;
    const m = r + VEIN_DISPATCH.intercept.inset;
    const top = v.y + v.h * VEIN_DISPATCH.intercept.hud;
    let k = Number.POSITIVE_INFINITY;
    if (u.x > 1e-6) {
      k = Math.min(k, (v.x + v.w - m - p.x) / u.x);
    } else if (u.x < -1e-6) {
      k = Math.min(k, (v.x + m - p.x) / u.x);
    }
    if (u.y > 1e-6) {
      k = Math.min(k, (v.y + v.h - m - p.y) / u.y);
    } else if (u.y < -1e-6) {
      k = Math.min(k, (top + m - p.y) / u.y);
    }
    return Math.max(0, k);
  }

  /** The interceptor's offset from her line: its body clear of hers by `berth` of her radius, so its tell shows in view. */
  private crossing(r: number, host: ThreatHost): number {
    return host.player.r * (1 + VEIN_DISPATCH.intercept.berth) + r;
  }

  /** The side of her line where the interceptor shows below the HUD and off the controls, if only one does. */
  private shownSide(host: ThreatHost, c: { species: SpeciesDef; r: number; id?: number }): number {
    const v = host.view;
    const u = this.travel(host);
    const off = this.crossing(c.r, host);
    const shown = [1, -1].filter((side) => {
      const x = v.x + v.w / 2 - u.y * side * off;
      const y = v.y + v.h / 2 + u.x * side * off;
      return (
        y - c.r > v.y + v.h * VEIN_DISPATCH.intercept.hud && !underControl(v, host.zones, x, y, c.r)
      );
    });
    if (shown.length !== 1) {
      return 0;
    }
    const spot: Vec2 = { x: 0, y: 0 };
    this.cutting = true;
    this.shoulder(c, host, shown[0], spot);
    this.cutting = false;
    return this.clear(host, spot.x, spot.y, c.r, c.id ?? -1) > 0 ? shown[0] : 0;
  }

  /** The shoulder on `side` of her travel, just past her next meal. */
  private shoulder(
    c: { species: SpeciesDef; r: number },
    host: ThreatHost,
    side: number,
    out: Vec2,
  ): void {
    const p = host.player;
    const u = this.travel(host);
    const run = this.cutting ? this.run(host, u) : undefined;
    const m = run ?? this.meal(host, u);
    let ax: number;
    let ay: number;
    if (m) {
      ax = m.x + u.x * (m.r + c.r);
      ay = m.y + u.y * (m.r + c.r);
    } else {
      const s = Math.max(len(p.vx, p.vy), host.topSpeed * 0.5);
      ax = p.x + u.x * s * VEIN_DISPATCH.ahead;
      ay = p.y + u.y * s * VEIN_DISPATCH.ahead;
    }
    if (this.cutting) {
      const along = this.reach(c.r, host, u);
      ax = p.x + u.x * along;
      ay = p.y + u.y * along;
    } else if (c.species.behavior === "lumber") {
      const s = Math.max(len(p.vx, p.vy), host.topSpeed * 0.5);
      const along = Math.max((ax - p.x) * u.x + (ay - p.y) * u.y, s * 1.3);
      ax = p.x + u.x * along;
      ay = p.y + u.y * along;
    }
    const off = this.cutting ? this.crossing(c.r, host) : this.offset(c.species, c.r, host);
    out.x = ax - u.y * side * off;
    out.y = ay + u.x * side * off;
  }

  /** Room for a body of radius `r` at a spot: inside the wall and clear of other red bodies. */
  private clear(host: ThreatHost, x: number, y: number, r: number, skip: number): number {
    if (len(x, y) > host.arenaR - r - 8) {
      return -1;
    }
    let room = Number.POSITIVE_INFINITY;
    for (const o of host.creatures) {
      if (!o.alive || o.id === skip || (!o.species.hazard && o.r < host.edibleR)) {
        continue;
      }
      room = Math.min(room, len(o.x - x, o.y - y) - o.r - r);
    }
    return room;
  }

  /** Where a body leaves the screen heading from her line out through `spot`, just off the edge. */
  private entry(host: ThreatHost, spot: Vec2, r: number, out: Vec2): boolean {
    const v = host.view;
    const p = host.player;
    let dx = spot.x - p.x;
    let dy = spot.y - p.y;
    const d = len(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const tx =
      dx > 0 ? (v.x + v.w - spot.x) / dx : dx < 0 ? (v.x - spot.x) / dx : Number.POSITIVE_INFINITY;
    const ty =
      dy > 0 ? (v.y + v.h - spot.y) / dy : dy < 0 ? (v.y - spot.y) / dy : Number.POSITIVE_INFINITY;
    const k = Math.max(0, Math.min(tx, ty)) + r + 12;
    out.x = spot.x + dx * k;
    out.y = spot.y + dy * k;
    return !touchesView(v, out.x, out.y, r + 6) && len(out.x, out.y) < host.arenaR - r - 6;
  }

  /** Sends a hunter now, or with `stage` only places one off screen on its shoulder to wait. */
  private send(host: ThreatHost, skip: ReadonlySet<number>, stage: boolean): void {
    const p = host.player;
    const band = bandOf(p.r);
    const roster: ReadonlyArray<string> = VEIN_DISPATCH.roster[band] ?? [];
    const red = host.edibleR * VEIN_DISPATCH.red;
    const spot: Vec2 = { x: 0, y: 0 };
    const door: Vec2 = { x: 0, y: 0 };
    let pick: Creature | undefined;
    let pickD = Number.POSITIVE_INFINITY;
    let onScreen: Creature | undefined;
    for (const c of host.creatures) {
      if (
        !c.alive ||
        !roster.includes(c.species.id) ||
        c.r < red ||
        skip.has(c.id) ||
        c.lifetime !== Number.POSITIVE_INFINITY ||
        veinTelling(c) ||
        veinCommitted(c) ||
        veinRecovering(c) ||
        !this.introduced(c.species, host)
      ) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (touchesView(host.view, c.x, c.y, c.r + 6)) {
        const u = this.travel(host);
        if (!onScreen && (c.x - p.x) * u.x + (c.y - p.y) * u.y > 0) {
          onScreen = c;
        }
        continue;
      }
      if (d < pickD) {
        pickD = d;
        pick = c;
      }
    }
    const kept = pick ? undefined : this.reuse(host, roster, skip);
    pick ??= kept;
    const ready = pick ?? (stage ? undefined : onScreen);
    const spare = ready ? undefined : this.reserve(host, roster, red);
    const found = ready ?? spare;
    if (!found) {
      return;
    }
    const template = kept
      ? { species: kept.species, r: this.keptSize(kept, host, red), id: kept.id }
      : found;
    let side = this.pickSide(host, template);
    if (side === 0) {
      return;
    }
    const cut = this.intercepting(template, host);
    if (cut) {
      side = this.shownSide(host, template) || side;
    }
    this.side = side;
    this.cutting = cut;
    this.shoulder(template, host, side, spot);
    this.cutting = false;
    if (pick) {
      if (!this.entry(host, spot, template.r, door)) {
        return;
      }
      pick.x = door.x;
      pick.y = door.y;
      if (pick === kept) {
        pick.r = template.r;
        pick.spawnR = template.r;
      }
      if (cut) {
        const need = this.interceptSize(door, host);
        if (pick.r < need) {
          pick.r = need;
          pick.spawnR = need;
          this.metrics.resized++;
        }
        this.interceptor = pick.id;
        this.metrics.intercepts++;
      }
      pick.vx = 0;
      pick.vy = 0;
      pick.heading = Math.atan2(spot.y - door.y, spot.x - door.x);
      pick.noCull = true;
      this.metrics.moved++;
      this.begin(pick, host, stage);
      return;
    }
    if (onScreen && !stage) {
      onScreen.noCull = true;
      this.start(onScreen, host);
      return;
    }
    const def = template.species;
    if (!this.entry(host, spot, template.r, door)) {
      return;
    }
    const born = host.spawn(
      def,
      door.x,
      door.y,
      cut ? Math.max(template.r, this.interceptSize(door, host)) : template.r,
    );
    if (cut) {
      this.interceptor = born.id;
      this.metrics.intercepts++;
    }
    born.heading = Math.atan2(spot.y - door.y, spot.x - door.x);
    born.noCull = true;
    this.metrics.spawned++;
    if (spare?.keep) {
      this.keepers.push(born.id);
      this.metrics.keepers++;
    }
    this.begin(born, host, stage);
  }

  private begin(c: Creature, host: ThreatHost, stage: boolean): void {
    if (stage) {
      this.staged = c.id;
      this.stagedAt = host.time;
    } else {
      this.start(c, host);
    }
  }

  private start(c: Creature, host: ThreatHost): void {
    veinPrime(c);
    this.id = c.id;
    this.last = c.id;
    this.since = host.time;
    this.metrics.sent++;
  }

  /** The side of her travel whose shoulder has room, the roomier of the two. */
  private pickSide(host: ThreatHost, c: { species: SpeciesDef; r: number; id?: number }): number {
    const spot: Vec2 = { x: 0, y: 0 };
    let best = 0;
    let bestRoom = 0;
    for (const side of [this.side, -this.side]) {
      this.shoulder(c, host, side, spot);
      const room = this.clear(host, spot.x, spot.y, c.r, c.id ?? -1);
      if (room > bestRoom + 1e-6 || (best === 0 && room > 0)) {
        if (room > 0) {
          best = side;
          bestRoom = room;
        }
      }
    }
    return best;
  }

  private introduced(def: SpeciesDef, host: ThreatHost): boolean {
    return (def.minProgress ?? 0) <= 0 || !host.debuted || host.debuted.has(def.id);
  }

  /** The nearest keeper off screen and free but no longer red, to be sized back up out of sight and sent again. */
  private reuse(
    host: ThreatHost,
    roster: ReadonlyArray<string>,
    skip: ReadonlySet<number>,
  ): Creature | undefined {
    const p = host.player;
    let best: Creature | undefined;
    let bestD = Number.POSITIVE_INFINITY;
    for (const id of this.keepers) {
      const c = host.byId(id);
      if (
        !c?.alive ||
        !roster.includes(c.species.id) ||
        skip.has(c.id) ||
        touchesView(host.view, c.x, c.y, c.r + 6) ||
        veinTelling(c) ||
        veinCommitted(c) ||
        veinRecovering(c)
      ) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /** Whether an attack of dispatch's own is in play, a keeper's or the last hunter sent: band 5's quiet clock counts only these. */
  private keeping(host: ThreatHost): boolean {
    return [...this.keepers, this.last].some((id) => {
      const k = id ? host.byId(id) : undefined;
      return (
        k?.alive === true &&
        (veinTelling(k) || (veinCommitted(k) && k.species.behavior !== "shooter"))
      );
    });
  }

  /** Keepers still alive. */
  private living(host: ThreatHost): number {
    let n = 0;
    for (const id of this.keepers) {
      if (host.byId(id)?.alive) {
        n++;
      }
    }
    return n;
  }

  /** The size the keeper is sent at: as it is while still red, else back up to the keeper's size. */
  private keptSize(c: Creature, host: ThreatHost, red: number): number {
    return c.r >= red
      ? c.r
      : Math.max(bodyRadius(c.species), host.edibleR * VEIN_DISPATCH.keep.above);
  }

  /** A body to bring in when none of the roster is red and free: a native size that is still red, or one more band-5 keeper while fewer than `keep.count` live. */
  private reserve(
    host: ThreatHost,
    roster: ReadonlyArray<string>,
    red: number,
  ): { species: SpeciesDef; r: number; keep?: boolean } | undefined {
    const p = host.player;
    for (const id of roster) {
      const def = speciesById(id);
      if (
        !def ||
        !this.introduced(def, host) ||
        this.alive(host, id) >= (def.maxAlive ?? Infinity)
      ) {
        continue;
      }
      const top = bodyRadius(def) * 1.25;
      if (top >= red) {
        return { species: def, r: Math.max(bodyRadius(def), Math.min(top, red * 1.04)) };
      }
    }
    const k = VEIN_DISPATCH.keep;
    const def = speciesById(k.species);
    if (p.r >= k.fromR && def && this.living(host) < k.count) {
      return { species: def, r: Math.max(bodyRadius(def), host.edibleR * k.above), keep: true };
    }
    return undefined;
  }

  /** Live bodies of a species. */
  private alive(host: ThreatHost, id: string): number {
    let n = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species.id === id) {
        n++;
      }
    }
    return n;
  }
}
