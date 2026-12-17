import { describe, expect, it } from "vite-plus/test";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { touchesView } from "./threatGate.ts";
import type { StageThreats } from "./threatGate.ts";
import type { SimInput, ViewRect } from "./types.ts";
import { VEIN_DISPATCH } from "./veinDispatch.ts";
import type { VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;

function phone(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * 16;
  const h = (w * 681) / 393;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

/** Steers her out to a ring 450 units from the middle and around it. */
function lap(sim: Sim): SimInput {
  const p = sim.player;
  const d = len(p.x, p.y);
  if (d < 300) {
    return { moveX: 1, moveY: 0, lunge: false };
  }
  const a = Math.atan2(p.y, p.x);
  const out = (d - 450) / 450;
  return {
    moveX: -Math.sin(a) - out * Math.cos(a),
    moveY: Math.cos(a) - out * Math.sin(a),
    lunge: false,
  };
}

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "dispatch" in t && "lanes" in t;
}

function threats(sim: Sim): VeinThreats {
  const t = sim.stageThreats;
  if (!isVein(t)) {
    throw new TypeError("not the Vein");
  }
  return t;
}

/** A Vein run at radius `r`, its threats of `ids` already introduced and the arena cleared. */
function veinAt(r: number, ids: ReadonlyArray<string>): Sim {
  const sim = new Sim({ seed: 7, stageId: "vein" });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(r);
  for (const id of ids) {
    sim.clearCreatures();
    sim.player.x = 450;
    sim.player.y = 0;
    sim.setView(phone(sim));
    const v = sim.view;
    sim.debugSpawn(id, v.x + v.w * 0.5, v.y + v.h * 0.2, r * 1.25);
    let shown = false;
    for (let i = 0; i < 8 * 60 && !shown; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      shown = sim.drainEvents().some((e) => e.type === "threatDebut" && e.species === id);
    }
  }
  sim.clearCreatures();
  sim.player.x = 450;
  sim.player.y = 0;
  sim.setView(phone(sim));
  sim.drainEvents();
  return sim;
}

interface Sent {
  quiet: number;
  ahead: number;
  hidden: boolean;
  red: boolean;
  told: boolean;
}

/** Every dispatch over `seconds` of laps: how long it had been quiet, where its hunter stood, and whether it told. */
function dispatches(sim: Sim, seconds: number): Array<Sent> {
  const d = threats(sim).dispatch;
  const sent: Array<Sent & { id: number; at: number }> = [];
  let busyAt = sim.time;
  let last = 0;
  for (let i = 0; i < seconds * 60; i++) {
    sim.setView(phone(sim));
    sim.step(dt, lap(sim));
    const events = sim.drainEvents();
    for (const e of events) {
      if (e.type === "enemyWindup") {
        const s = sent.find((x) => x.id === e.id && sim.time - x.at < VEIN_DISPATCH.giveUp + 0.5);
        if (s) {
          s.told = true;
        }
      }
    }
    if (d.hunterId !== 0 && d.hunterId !== last) {
      const c = sim.creatures.find((x) => x.id === d.hunterId)!;
      const p = sim.player;
      const sp = len(p.vx, p.vy) || 1;
      sent.push({
        id: c.id,
        at: sim.time,
        quiet: sim.time - busyAt,
        ahead: ((c.x - p.x) * p.vx + (c.y - p.y) * p.vy) / sp,
        hidden: !touchesView(sim.view, c.x, c.y, c.r),
        red: c.r >= sim.edibleRadius() * VEIN_DISPATCH.red,
        told: false,
      });
    }
    last = d.hunterId;
    const busy = sim.creatures.some(
      (c) => c.alive && (c.telegraph > 0 || (c.species.id === "antibody" && c.parentId !== 0)),
    );
    if (busy) {
      busyAt = sim.time;
    }
  }
  return sent;
}

describe("Vein dispatch", () => {
  it("sends one red hunter, after two quiet seconds, from off screen to a shoulder ahead of her, and it tells", () => {
    const sent = dispatches(veinAt(20, ["neutrophil"]), 30);
    expect(sent.length).toBeGreaterThan(2);
    for (const s of sent) {
      expect(s.quiet).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
      expect(s.red).toBe(true);
      if (s.hidden) {
        expect(s.ahead).toBeGreaterThan(0);
      }
    }
    expect(sent.some((s) => s.hidden)).toBe(true);
    expect(sent.filter((s) => s.told).length / sent.length).toBeGreaterThan(0.4);
  });

  it("leaves the intro band alone", () => {
    const sim = veinAt(12, []);
    dispatches(sim, 12);
    expect(threats(sim).dispatch.metrics.sent).toBe(0);
  });

  it("keeps band 5 supplied with a red hunter", () => {
    const sent = dispatches(veinAt(52, ["bcell", "monocyte"]), 20);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.every((s) => s.red)).toBe(true);
  });
});
