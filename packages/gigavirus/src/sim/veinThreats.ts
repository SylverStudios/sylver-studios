import type { Steer } from "./behaviors.ts";
import type { HitCredit } from "./events.ts";
import { len, wrapAngle } from "./math.ts";
import { clearOfControls, CommitSlots, inView, ThreatGate, underControl } from "./threatGate.ts";
import type {
  CoverNumbers,
  RailSource,
  Sight,
  StageThreats,
  ThreatHost,
  ThreatReader,
} from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, HunterSlots } from "./types.ts";
import {
  cancelVeinTell,
  VEIN_DAM,
  VEIN_LOCK,
  veinAttack,
  veinCommitted,
  veinTelling,
} from "./veinBehaviors.ts";
import { VeinDispatch } from "./veinDispatch.ts";
import { bracketLane, bracketSpent, VEIN_BRACKET } from "./veinBracket.ts";
import {
  VEIN_EXIT,
  veinExitClear,
  veinHeldReaches,
  veinReact,
  veinSeamClear,
  veinTell,
} from "./veinExit.ts";
import { VEIN_LANES, VeinLanes } from "./veinLanes.ts";

export const VEIN_THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  seenBefore: 0.25,
  railScreens: 0.9,
  railClose: 0.1,
  railHorizon: 1.25,
  /** Volley groups reserved at their tell plus groups with a shot still alive; one per shooter. */
  volleys: 3,
  cancelRest: 0.6,
  readInset: 8,
  /** Unresolved reads by the player's size band: tells and pursuits in progress. */
  reads: [1, 2, 2, 2, 3],
  readEdges: [15, 22.5, 32.5, 47.5],
  /** Two attacks released this close together must share one swim response. */
  pairGap: VEIN_LOCK,
  /** Timing slack on that gap: a release lands up to one frame after its timer runs out. */
  pairSlack: 1 / 60,
  /** After a failed exit proof, the same body waits this long before it asks again. */
  proofRetry: 0.1,
  /**
   * From this swimmer radius no new feed tell starts, so the last stretch of band 5 (about the
   * last eighth of its growth by area) is a release of catches. Tells already shown play out.
   */
  release: 55,
} as const;

/**
 * A lunge or volley locks only once its visible lane has held steady for a full reaction:
 * while its aim, seen on screen, has swung more than `swing` within the last reaction time,
 * the same tell keeps winding up with its aim held still, so it locks one reaction later.
 */
export const VEIN_STEADY = {
  swing: 0.25,
};

/**
 * Where a monocyte may dam: from band 4, at the far end of red cells a swimmer is swimming
 * through, or ahead of her rim lap from the outer shoulder; beside her path (clear of it
 * now, across it after the reach), and only while a meal waits on her other shoulder.
 */
export const DAM_SPOT = {
  fromR: 32.5,
  /** Her ground speed, as a share of top speed. */
  minPace: 0.35,
  /** How far ahead the dam may sit, in seconds of her travel. */
  near: 0.9,
  ahead: 1.75,
  /** The most a rim lap may point in or out, as a share of her motion. */
  lapRadial: 0.35,
  /** Red cells between her and the dam, within this many of her radii of her line. */
  train: 1,
  trainSide: 2,
  /** The other shoulder's meal is within this many seconds of swimming. */
  meal: 1.5,
} as const;

export const VEIN_SLOTS: HunterSlots = {
  huntersEarly: 2,
  huntersLate: 3,
  huntersLateAt: 0.25,
  alertGap: 0.3,
};

const COVER: CoverNumbers = { reach: 2, slack: 0.5, step: 0.05 };

export interface VeinThreatMetrics {
  heldBack: number;
  starts: number;
  cancelled: number;
  /** Close pairs proven at commitment, and those refused. */
  paired: number;
  pairRefused: number;
  /** Lone tells proven at commitment (every dam, a point-blank lunge at the rim), and those refused. */
  solo: number;
  soloRefused: number;
  /** Close pairs re-proven at a lock, and tells retimed there because the proof failed. */
  lockProofs: number;
  retimed: number;
  /** Locks put off because the tell's visible lane had not yet held steady. */
  lockHolds: number;
  /** Lane brackets started, laid, refused at their lock for want of a proven seam, and B-cell tells refused for want of a lane. */
  brackets: number;
  bracketsLaid: number;
  seamRefused: number;
  noLane: number;
}

/** A volley group: reserved at its tell, live from release until its last shot is gone. */
interface VolleyGroup {
  start: number;
  firedAt: number | undefined;
  shots: Set<number>;
}

interface Partner {
  c: Creature | undefined;
  start: number;
  telling: boolean;
}

const FLOW_A: Vec2 = { x: 0, y: 0 };
const FLOW_B: Vec2 = { x: 0, y: 0 };

export class VeinThreats implements StageThreats, ThreatReader {
  readonly metrics: VeinThreatMetrics = {
    heldBack: 0,
    starts: 0,
    cancelled: 0,
    paired: 0,
    pairRefused: 0,
    solo: 0,
    soloRefused: 0,
    lockProofs: 0,
    retimed: 0,
    lockHolds: 0,
    brackets: 0,
    bracketsLaid: 0,
    seamRefused: 0,
    noLane: 0,
  };
  readonly gate: ThreatGate = new ThreatGate(
    {
      visible: VEIN_THREAT.visibleBudget,
      edge: VEIN_THREAT.edgeBudget,
      bornAge: -1,
      heldGap: VEIN_THREAT.heldGap,
    },
    this.metrics,
  );
  readonly lanes = new VeinLanes();
  readonly dispatch = new VeinDispatch();
  private readonly steered = new Set<number>();
  private readonly slots = new CommitSlots(VEIN_SLOTS);
  private readonly tells = new Map<number, number>();
  private readonly full = new Map<number, number>();
  private readonly groups = new Map<number, VolleyGroup>();
  private readonly released = new Map<number, number>();
  private readonly retryAt = new Map<number, number>();
  /** Each aimed tell's heading while it is read on screen: time, heading. */
  private readonly aims = new Map<number, Array<number>>();
  private readonly holding = new Set<number>();
  /** Bodies whose tell a lock of dispatch's own retimed: their retry owes the same fresh proof until it releases. */
  private readonly owed = new Set<number>();
  private recuedAt = Number.NEGATIVE_INFINITY;

  get budget(): number {
    return this.gate.budget;
  }

  get hidden(): number {
    return this.gate.hidden;
  }

  update(host: ThreatHost, _dt: number): void {
    this.gate.update(host, this);
    this.trackFull(host);
    this.trackGroups(host);
    this.watchTells(host);
    this.watchAims(host);
    this.trackBrackets(host);
    this.lanes.update(host);
    this.steered.clear();
    this.steered.add(this.lanes.sentryId);
    this.steered.add(this.lanes.rollerId);
    this.dispatch.update(
      host,
      this.attacking(host),
      this.steered,
      host.player.r >= VEIN_THREAT.release,
    );
  }

  /** A tell, lunge, dam or pursuit in play; a volley counts until it is loosed. */
  private attacking(host: ThreatHost): boolean {
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      if (c?.alive && (veinTelling(c) || (veinCommitted(c) && c.species.behavior !== "shooter"))) {
        return true;
      }
    }
    return false;
  }

  guide(c: Creature, host: ThreatHost, out: Steer): void {
    if (!this.dispatch.guide(c, host, out)) {
      this.lanes.guide(c, host, out);
    }
  }

  tracked(c: Creature, host: ThreatHost): boolean {
    return c.species.hazard || (c.r >= host.edibleR && c.species.spawnWeight > 0);
  }

  sight(c: Creature, host: ThreatHost): Sight {
    const v = host.view;
    if (c.x < v.x || c.x > v.x + v.w || c.y < v.y || c.y > v.y + v.h) {
      return "hidden";
    }
    return underControl(v, host.zones, c.x, c.y) ? "covered" : "seen";
  }

  railed(c: Creature, host: ThreatHost): boolean {
    const v = host.view;
    const ex = Math.max(v.x - c.x, 0, c.x - (v.x + v.w));
    const ey = Math.max(v.y - c.y, 0, c.y - (v.y + v.h));
    const out = len(ex, ey) - c.r;
    if (out > Math.max(v.w, v.h) * VEIN_THREAT.railScreens) {
      return false;
    }
    const p = host.player;
    const fp = host.flowAt(p.x, p.y, FLOW_A);
    const closing = this.closing(c, host, p.vx + fp.x, p.vy + fp.y);
    return (
      closing >= host.topSpeed * VEIN_THREAT.railClose && out < closing * VEIN_THREAT.railHorizon
    );
  }

  incoming(_c: Creature, _host: ThreatHost): boolean {
    return true;
  }

  allowHit(c: Creature, host: ThreatHost): boolean {
    if (bracketSpent(c)) {
      return false;
    }
    return this.gate.allowHit(c, host, this);
  }

  credit(c: Creature, host: ThreatHost): HitCredit {
    return this.gate.credit(c, host);
  }

  admitAlert(c: Creature, host: ThreatHost): boolean {
    const t = host.time;
    if (this.dispatch.held(c.id) || (host.active && host.player.r >= VEIN_THREAT.release)) {
      return false;
    }
    if (!this.slots.ready(t)) {
      return false;
    }
    if ((c.species.minProgress ?? 0) > 0 && host.debuted && !host.debuted.has(c.species.id)) {
      return false;
    }
    if (host.firstTellClear && !host.firstTellClear(c.species.id)) {
      return false;
    }
    const since = this.full.get(c.id);
    if (since === undefined || t - since < VEIN_THREAT.seenBefore || !this.fullySeen(c, host)) {
      return false;
    }
    const p = c.species.params;
    if (!clearOfControls(c, p.alertTime ?? p.windup ?? 0.75, host, COVER)) {
      return false;
    }
    const shooter = c.species.behavior === "shooter";
    if (shooter && (this.groups.size >= VEIN_THREAT.volleys || this.groups.has(c.id))) {
      return false;
    }
    if (c.species.behavior === "lumber" && !this.damSpot(c, host)) {
      return false;
    }
    if (!this.slots.room(this.live(host), host.progress)) {
      return false;
    }
    if (this.openReads(host) >= VEIN_THREAT.reads[VeinThreats.band(host.player.r)]) {
      return false;
    }
    if (t < (this.retryAt.get(c.id) ?? Number.NEGATIVE_INFINITY)) {
      return false;
    }
    c.bracket = null;
    if (shooter && VEIN_BRACKET.on && host.active) {
      const lane = bracketLane(host, c.r);
      if (!lane) {
        this.metrics.noLane++;
        return false;
      }
      c.bracket = lane;
    }
    const paired = this.partners(c.id, t + veinTell(c), host).length > 0;
    if (paired || this.soloProof(c, host)) {
      if (!veinExitClear(host, veinReact(host), c, undefined, true)) {
        this.metrics[paired ? "pairRefused" : "soloRefused"]++;
        this.retryAt.set(c.id, t + VEIN_THREAT.proofRetry);
        c.bracket = null;
        return false;
      }
      this.metrics[paired ? "paired" : "solo"]++;
    }
    if (c.bracket) {
      this.metrics.brackets++;
    }
    this.slots.take(t);
    this.tells.set(c.id, t);
    if (shooter) {
      this.groups.set(c.id, { start: t, firedAt: undefined, shots: new Set() });
    }
    this.metrics.starts++;
    return true;
  }

  /**
   * Whether an aimed tell at its lock must keep winding up: its visible lane swung more than
   * VEIN_STEADY.swing within the last reaction time, so shown tell time cannot count as read.
   */
  holdLock(c: Creature, host: ThreatHost): boolean {
    const t = host.time;
    const react = veinReact(host);
    const seen = this.aims.get(c.id) ?? [];
    let swing = 0;
    for (let i = 0; i < seen.length; i += 2) {
      if (t - seen[i] <= react + 1e-6) {
        swing = Math.max(swing, Math.abs(wrapAngle(seen[i + 1] - c.heading)));
      }
    }
    if (swing <= VEIN_STEADY.swing) {
      this.holding.delete(c.id);
      return false;
    }
    if (!this.holding.has(c.id)) {
      this.holding.add(c.id);
      this.metrics.lockHolds++;
    }
    return true;
  }

  /**
   * As a tell enters its last .40 s: a lunge or volley freezes its aim there, a pursuit's
   * alert keeps tracking. When another body's attack lands
   * within the pair gap of this one, both must still be beatable by one swim response
   * from the newest cue; if not, the newest tell is retimed (cancelled to come again).
   * A lone tell that needs its own proof (see soloProof), or that locks while any other
   * attack is live, is re-proven too, and cancelled if it fails. Dispatch's own attack locking while any other attack is live owes a fresh
   * reaction from now, with no credit for tell time already shown, and so does the retry of
   * a partner one of its locks retimed, until that partner releases.
   */
  lockTell(c: Creature, host: ThreatHost): boolean {
    const start = this.tells.get(c.id);
    if (start === undefined) {
      return true;
    }
    if (c.bracket) {
      c.bracket.frozen = true;
      if (!veinSeamClear(host, c, veinReact(host))) {
        this.metrics.seamRefused++;
        this.cancel(c, host, "blocked");
        return false;
      }
    }
    const t = host.time;
    const release = t + Math.max(0, c.timer);
    const live = this.overLive(c, host);
    const fresh = live && (this.dispatch.owns(c.id) || this.owed.has(c.id));
    const owed = (from: number) =>
      fresh ? veinReact(host) : Math.max(0, veinReact(host) - (t - from));
    for (;;) {
      const close = this.partners(c.id, release, host);
      if (close.length === 0) {
        if (live || this.soloProof(c, host)) {
          this.metrics.lockProofs++;
          if (!veinExitClear(host, owed(start), undefined, undefined, true)) {
            this.metrics.retimed++;
            this.cancel(c, host, "blocked");
            return false;
          }
        }
        break;
      }
      this.metrics.lockProofs++;
      const newest = Math.max(start, ...close.map((q) => q.start));
      if (veinExitClear(host, owed(newest), undefined, undefined, true)) {
        break;
      }
      let latest: Partner | undefined;
      for (const q of close) {
        if (q.telling && q.c && q.start > start && (!latest || q.start > latest.start)) {
          latest = q;
        }
      }
      this.metrics.retimed++;
      if (!latest?.c) {
        this.cancel(c, host, "blocked");
        return false;
      }
      if (this.dispatch.owns(c.id)) {
        this.owed.add(latest.c.id);
      }
      this.cancel(latest.c, host, "blocked");
    }
    host.emit({ type: "attackLock", id: c.id });
    return true;
  }

  railSources(host: ThreatHost): Array<RailSource> {
    return this.gate.railSources(host, this, (c) => (c.species.hazard ? "volley" : "mother"));
  }

  recue(time: number): void {
    this.gate.recue(time);
    this.recuedAt = time;
    this.full.clear();
  }

  updateBudgets(reversal: number): void {
    this.gate.updateBudgets(reversal);
  }

  forget(id: number): void {
    this.lanes.forget(id);
    this.dispatch.forget(id);
    this.gate.forget(id);
    this.tells.delete(id);
    this.released.delete(id);
    this.retryAt.delete(id);
    this.full.delete(id);
    this.aims.delete(id);
    this.holding.delete(id);
    this.owed.delete(id);
    if (this.groups.get(id)?.firedAt === undefined) {
      this.groups.delete(id);
    }
  }

  /**
   * A tell the exit test proves even with no partner: every dam, a lunge at point-blank range
   * while she is against the rim, and any tell whose own body the stick she holds carries her
   * into within one reaction.
   */
  private soloProof(c: Creature, host: ThreatHost): boolean {
    const b = c.species.behavior;
    if (b === "lumber") {
      return true;
    }
    const p = host.player;
    if (b === "lunger" && host.arenaR - len(p.x, p.y) - p.r < VEIN_EXIT.rimBand) {
      const q = c.species.params;
      const dash = (q.dashSpeed ?? 480) * (host.creatureSpeed ?? 1) * (q.dashTime ?? 0.4);
      if (len(c.x - p.x, c.y - p.y) - c.r - p.r < dash) {
        return true;
      }
    }
    return veinHeldReaches(host, c, veinReact(host));
  }

  /** Whether any other attack is live as this one locks: a tell, a commit or a volley in flight, however recently begun. */
  private overLive(c: Creature, host: ThreatHost): boolean {
    for (const o of host.creatures) {
      if (!o.alive || o.id === c.id) {
        continue;
      }
      if (o.species.id === "antibody" ? o.parentId !== c.id : veinTelling(o) || veinCommitted(o)) {
        return true;
      }
    }
    return false;
  }

  /** Whether this monocyte stands where a dam would close a real exit (see DAM_SPOT). */
  private damSpot(c: Creature, host: ThreatHost): boolean {
    const p = host.player;
    if (p.r < DAM_SPOT.fromR) {
      return false;
    }
    const f = host.flowAt(p.x, p.y, FLOW_A);
    const vx = p.vx + f.x;
    const vy = p.vy + f.y;
    const s = len(vx, vy);
    if (s < host.topSpeed * DAM_SPOT.minPace) {
      return false;
    }
    const ux = vx / s;
    const uy = vy / s;
    const along = (c.x - p.x) * ux + (c.y - p.y) * uy;
    const side = ux * (c.y - p.y) - uy * (c.x - p.x);
    const edge = c.r + p.r * 0.5;
    if (along < s * DAM_SPOT.near || along > s * DAM_SPOT.ahead) {
      return false;
    }
    if (Math.abs(side) <= edge || Math.abs(side) >= edge + VEIN_DAM.frac * c.r) {
      return false;
    }
    const d = len(p.x, p.y) || 1;
    const lap =
      host.arenaR - d - p.r < VEIN_LANES.rimReach &&
      Math.abs(ux * p.x + uy * p.y) / d <= DAM_SPOT.lapRadial &&
      len(c.x, c.y) > d;
    if (!lap && !this.onTrain(host, ux, uy, along)) {
      return false;
    }
    return this.sideMeal(host, ux, uy, side);
  }

  private onTrain(host: ThreatHost, ux: number, uy: number, until: number): boolean {
    const p = host.player;
    let n = 0;
    for (const o of host.creatures) {
      if (!o.alive || o.species.behavior !== "stream" || o.r >= host.edibleR) {
        continue;
      }
      const along = (o.x - p.x) * ux + (o.y - p.y) * uy;
      const aside = Math.abs(ux * (o.y - p.y) - uy * (o.x - p.x));
      if (along > 0 && along < until && aside < p.r * DAM_SPOT.trainSide) {
        n++;
      }
    }
    return n >= DAM_SPOT.train;
  }

  private sideMeal(host: ThreatHost, ux: number, uy: number, side: number): boolean {
    const p = host.player;
    const reach = host.topSpeed * DAM_SPOT.meal;
    for (const o of host.creatures) {
      if (!o.alive || o.species.hazard || o.r >= host.edibleR) {
        continue;
      }
      const aside = ux * (o.y - p.y) - uy * (o.x - p.x);
      if (aside * side < 0 && len(o.x - p.x, o.y - p.y) - o.r - p.r < reach) {
        return true;
      }
    }
    return false;
  }

  private static band(r: number): number {
    let n = 0;
    while (n < VEIN_THREAT.readEdges.length && r >= VEIN_THREAT.readEdges[n]) {
      n++;
    }
    return n;
  }

  /** Tells not yet released, and pursuits still running. */
  private openReads(host: ThreatHost): number {
    let n = 0;
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      const a = c?.alive ? veinAttack(c) : undefined;
      if (a && (a.telling || a.kind === "chase")) {
        n++;
      }
    }
    return n;
  }

  /** Other bodies' attacks whose release lands within the pair gap of `release`. */
  private partners(id: number, release: number, host: ThreatHost): Array<Partner> {
    const t = host.time;
    const out: Array<Partner> = [];
    for (const [oid, start] of this.tells) {
      const o = oid === id ? undefined : host.byId(oid);
      const a = o?.alive ? veinAttack(o) : undefined;
      if (!a) {
        continue;
      }
      const at = a.telling ? t + a.left : (this.released.get(oid) ?? t);
      if (Math.abs(at - release) < VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack) {
        out.push({ c: o, start, telling: a.telling });
      }
    }
    for (const [oid, g] of this.groups) {
      if (
        oid !== id &&
        g.firedAt !== undefined &&
        Math.abs(g.firedAt - release) < VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack
      ) {
        out.push({ c: undefined, start: g.start, telling: false });
      }
    }
    return out;
  }

  private closing(c: Creature, host: ThreatHost, pvx: number, pvy: number): number {
    const p = host.player;
    const fc = host.flowAt(c.x, c.y, FLOW_B);
    const k = c.species.flowFactor ?? 1;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    return ((c.vx + fc.x * k - pvx) * dx + (c.vy + fc.y * k - pvy) * dy) / d;
  }

  releaseTell(c: Creature, host: ThreatHost): boolean {
    if (this.unread(c, host, this.tells.get(c.id))) {
      this.cancel(c, host);
      return false;
    }
    this.released.set(c.id, host.time);
    this.owed.delete(c.id);
    if (c.bracket) {
      this.metrics.bracketsLaid++;
    }
    const g = this.groups.get(c.id);
    if (g && g.firedAt === undefined) {
      g.firedAt = host.time;
    }
    return true;
  }

  private fullySeen(c: Creature, host: ThreatHost): boolean {
    return (
      inView(host.view, c.x, c.y, c.r, VEIN_THREAT.readInset) &&
      !underControl(host.view, host.zones, c.x, c.y, c.r)
    );
  }

  private readable(c: Creature, host: ThreatHost): boolean {
    return inView(host.view, c.x, c.y, 0, VEIN_THREAT.readInset) && this.sight(c, host) === "seen";
  }

  private unread(c: Creature, host: ThreatHost, start: number | undefined): boolean {
    return (
      start === undefined ||
      start <= this.recuedAt ||
      !host.active ||
      !host.player.alive ||
      c.stun > 0 ||
      c.r < host.edibleR ||
      !this.readable(c, host)
    );
  }

  private cancel(c: Creature, host: ThreatHost, reason?: "blocked"): void {
    c.bracket = null;
    if (cancelVeinTell(c, VEIN_THREAT.cancelRest)) {
      this.metrics.cancelled++;
      host.emit(
        reason ? { type: "tellCancel", id: c.id, reason } : { type: "tellCancel", id: c.id },
      );
    }
    this.tells.delete(c.id);
    this.unreserve(c.id);
  }

  private abandon(c: Creature, host: ThreatHost): void {
    c.bracket = null;
    c.telegraph = 0;
    c.telegraphKind = 0;
    c.alert = 0;
    this.metrics.cancelled++;
    host.emit({ type: "tellCancel", id: c.id });
    this.unreserve(c.id);
  }

  private unreserve(id: number): void {
    if (this.groups.get(id)?.firedAt === undefined) {
      this.groups.delete(id);
    }
  }

  private trackFull(host: ThreatHost): void {
    const t = host.time;
    for (const c of host.creatures) {
      if (!c.alive || c.species.hazard || !this.tracked(c, host)) {
        this.full.delete(c.id);
        continue;
      }
      if (this.fullySeen(c, host)) {
        if (!this.full.has(c.id)) {
          this.full.set(c.id, t);
        }
      } else {
        this.full.delete(c.id);
      }
    }
  }

  private trackGroups(host: ThreatHost): void {
    for (const c of host.creatures) {
      if (!c.alive || !c.species.hazard || c.parentId === 0) {
        continue;
      }
      if (this.gate.ownerOf(c.id) === undefined) {
        this.gate.adopt(c.id, c.parentId, this.tells.get(c.parentId));
      }
      const g = this.groups.get(c.parentId);
      if (g?.firedAt !== undefined) {
        g.shots.add(c.id);
      }
    }
    for (const [id, g] of this.groups) {
      if (g.firedAt === undefined) {
        continue;
      }
      for (const s of g.shots) {
        if (!host.byId(s)?.alive) {
          g.shots.delete(s);
        }
      }
      if (g.shots.size === 0 && host.time > g.firedAt) {
        this.groups.delete(id);
      }
    }
  }

  /** Moves each telling bracket's spots with her lane until its lock freezes them. */
  private trackBrackets(host: ThreatHost): void {
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      if (!c?.alive || !c.bracket || c.bracket.frozen || !veinTelling(c)) {
        continue;
      }
      const lane = bracketLane(host, c.r);
      if (lane) {
        c.bracket = lane;
      }
    }
  }

  private watchAims(host: ThreatHost): void {
    const t = host.time;
    const keep = veinReact(host) + 0.1;
    for (const [id, seen] of this.aims) {
      const c = host.byId(id);
      if (!c?.alive || !veinTelling(c)) {
        this.aims.delete(id);
        this.holding.delete(id);
        continue;
      }
      while (seen.length > 0 && t - seen[0] > keep) {
        seen.splice(0, 2);
      }
    }
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      const b = c?.species.behavior;
      if (!c?.alive || (b !== "lunger" && b !== "shooter") || !veinTelling(c)) {
        continue;
      }
      if (this.readable(c, host)) {
        let seen = this.aims.get(id);
        if (!seen) {
          seen = [];
          this.aims.set(id, seen);
        }
        seen.push(t, c.heading);
      }
    }
  }

  private watchTells(host: ThreatHost): void {
    for (const [id, start] of this.tells) {
      const c = host.byId(id);
      if (!c || !c.alive) {
        this.tells.delete(id);
        this.released.delete(id);
        this.unreserve(id);
        continue;
      }
      if (veinTelling(c)) {
        if (this.unread(c, host, start)) {
          this.cancel(c, host);
        }
      } else if (veinCommitted(c) || this.groups.get(id)?.firedAt !== undefined) {
        if (!this.released.has(id)) {
          this.released.set(id, host.time);
        }
      } else {
        if (!this.released.delete(id)) {
          this.abandon(c, host);
        }
        this.tells.delete(id);
      }
    }
  }

  private live(host: ThreatHost): number {
    let n = 0;
    for (const g of this.groups.values()) {
      if (g.firedAt !== undefined) {
        n++;
      }
    }
    for (const id of this.tells.keys()) {
      const c = host.byId(id);
      if (c?.alive && c.r >= host.edibleR && veinCommitted(c)) {
        n++;
      }
    }
    return n;
  }
}
