import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { CAMERA_LEAD } from "./camera/reaction.ts";
import { CARD_AFTER_PICK, FIRST_GAP, FIRST_HOLD, PICK_AFTER_CARD } from "./director.ts";
import { DraftPacer } from "./draftPacing.ts";
import { Sim } from "./sim.ts";
import { stageById, viewSpan } from "./stages.ts";
import type { ViewRect } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

/** Recorded on the staged entrances these rules describe; the stages no longer use them. */
pinStagedEntrances();

const dt = 1 / 60;
const ORDER = ["bacillus", "vibrio", "paramecium", "amoeba", "rotifer"];
/** The read after a card through which its example stays wholly in view, mark included. */
const READ = 0.4;

interface Debut {
  species: string;
  t: number;
  ratio: number;
  red: boolean;
  harmless: boolean;
  playerR: number;
}

/** A skill-1 bot swims the Dish feed on a phone view; returns each announcement and anything seen of a class before it. */
function swim(seed: number) {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.godMode = true;
  sim.setTouchInput(true);
  const debuts: Array<Debut> = [];
  const early: Array<string> = [];
  const drafts: Array<number> = [];
  const announced = new Set<string>();
  while (sim.phase === "feed" && sim.time < 400) {
    sim.setView(viewFor(sim, 393 / 681));
    sim.step(dt, botInput(sim, { skill: 1 }));
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut") {
        const c = sim.creatureById(e.id);
        announced.add(e.species);
        debuts.push({
          species: e.species,
          t: sim.time,
          ratio: c ? c.r / sim.player.r : 0,
          red: c ? c.r >= sim.edibleRadius() : false,
          harmless: c ? sim.giantCalm(c) : false,
          playerR: sim.player.r,
        });
      }
    }
    for (const c of sim.creatures) {
      if (c.alive && ORDER.includes(c.species.id) && !announced.has(c.species.id)) {
        if (c.r < sim.edibleRadius()) {
          early.push(`${c.species.id} ${c.id} edible at ${sim.time.toFixed(2)}`);
        }
      }
    }
    if (sim.pendingLevels > 0) {
      drafts.push(sim.time);
    }
    while (sim.pendingLevels > 0) {
      const offer = sim.rollDraft();
      if (offer[0]) {
        sim.applyMutation(offer[0].id);
      }
      sim.consumeLevel();
    }
  }
  return { debuts, early, drafts };
}

describe("Dish staging", () => {
  const firsts = stageById("dish").director?.firsts ?? {};

  it("announces each class once, in ladder order, at least FIRST_GAP apart, on a red first example at its ratio", () => {
    for (const seed of [1, 2, 3]) {
      const { debuts, drafts } = swim(seed);
      expect(debuts.map((d) => d.species)).toEqual(ORDER);
      for (const [i, d] of debuts.entries()) {
        const f = firsts[d.species];
        expect(d.red, `${seed} ${d.species}`).toBe(true);
        expect(d.playerR).toBeGreaterThanOrEqual(f.r);
        expect(Math.abs(d.ratio - f.ratio), `${seed} ${d.species} ratio ${d.ratio}`).toBeLessThan(
          0.1,
        );
        if (i > 0) {
          expect(d.t - debuts[i - 1].t).toBeGreaterThanOrEqual(FIRST_GAP - 1e-9);
        }
        expect(drafts.some((t) => Math.abs(t - d.t) < dt / 2)).toBe(false);
      }
    }
  }, 60_000);

  it("keeps every class out of the Dish until its announcement: no edible rod or school before the first red one", () => {
    for (const seed of [4, 5]) {
      expect(swim(seed).early).toEqual([]);
    }
  }, 60_000);

  it("brings each giant's first example in harmless, through the giants encounter", () => {
    for (const seed of [6, 8, 9]) {
      const giants = swim(seed).debuts.filter(
        (d) => d.species === "amoeba" || d.species === "rotifer",
      );
      expect(giants).toHaveLength(2);
      expect(giants.every((d) => d.harmless)).toBe(true);
    }
  }, 60_000);

  it("shows one red actor per card window: no other red member in view and no other member's tell until the example's read or its hold", () => {
    for (const seed of [1, 2, 3]) {
      const w = paced(seed);
      const shown = w.cards.map((c) => c.species);
      expect(shown.length, `${seed}`).toBeGreaterThanOrEqual(4);
      expect(shown, `${seed}`).toEqual(ORDER.slice(0, shown.length));
      expect(w.crowded, `${seed}`).toEqual([]);
      expect(w.strayTells, `${seed}`).toEqual([]);
    }
  }, 60_000);

  it("spaces the cards: FIRST_GAP apart, clear of a pick, after the last first tell, with a pick due under a card banked", () => {
    for (const seed of [1, 2, 3]) {
      const w = paced(seed);
      for (const [i, c] of w.cards.entries()) {
        if (i > 0) {
          expect(c.t - w.cards[i - 1].t, `${seed} ${c.species}`).toBeGreaterThanOrEqual(
            FIRST_GAP - 1e-9,
          );
        }
        const before = w.picks.filter((t) => t <= c.t).at(-1);
        if (before !== undefined) {
          expect(c.t - before, `${seed} ${c.species}`).toBeGreaterThanOrEqual(
            CARD_AFTER_PICK - 1e-9,
          );
        }
        expect(
          w.picks.some((t) => t > c.t && t - c.t < PICK_AFTER_CARD - 1e-9),
          `${seed} ${c.species}`,
        ).toBe(false);
        expect(c.telling, `${seed} ${c.species}`).toBe(false);
        expect(c.warned, `${seed} ${c.species} inside another tell`).toBe(false);
      }
      expect(w.picks.length + w.pending).toBe(w.earned);
    }
  }, 60_000);

  it("lets nothing of a class touch her before its card when she steers once at the first red Vibrio and holds the bearing", () => {
    for (const seed of [8, 7, 16]) {
      const r = rush(seed, "vibrio");
      expect(r.locked, `${seed}`).toBe(true);
      expect(r.hits, `${seed}`).toEqual([]);
      expect(r.contacts, `${seed}`).toEqual([]);
    }
  }, 60_000);

  it("keeps each example's body and mark inset in the camera's view for .40 s after its card, at 20 and 60 Hz", () => {
    for (const hz of [20, 60]) {
      for (const seed of [1, 2, 3]) {
        const r = settled(seed, hz);
        expect(r.cards, `${hz} Hz seed ${seed}`).toBeGreaterThanOrEqual(4);
        expect(r.clipped, `${hz} Hz seed ${seed}`).toEqual([]);
      }
    }
  }, 120_000);

  it("waits with a card while the game has no place for it clear of other threats", () => {
    const sim = new Sim({ seed: 1, stageId: "dish" });
    sim.godMode = true;
    sim.setTouchInput(true);
    const asked: Array<number> = [];
    sim.setCardCheck((c) => {
      asked.push(c.id);
      return sim.time >= 16;
    });
    let first: { t: number; id: number } | undefined;
    while (!first && sim.time < 60) {
      sim.setView(viewFor(sim, 393 / 681));
      sim.step(dt, botInput(sim, { skill: 1 }));
      for (const e of sim.drainEvents()) {
        if (e.type === "threatDebut" && e.species === "bacillus") {
          first = { t: sim.time, id: e.id };
        }
      }
      while (sim.pendingLevels > 0) {
        sim.consumeLevel();
      }
    }
    expect(asked.length).toBeGreaterThan(0);
    expect(first?.t ?? 0).toBeGreaterThanOrEqual(16);
    expect(asked).toContain(first?.id);
  }, 30_000);

  it("starts no class card inside the apex warning", () => {
    const sim = new Sim({ seed: 2, stageId: "dish" });
    sim.godMode = true;
    sim.setTouchInput(true);
    const named: Array<string> = [];
    let critical = Number.NaN;
    while (sim.time < 200 && sim.phase !== "boss") {
      sim.setView(viewFor(sim, 393 / 681));
      sim.step(dt, botInput(sim, { skill: 1 }));
      for (const e of sim.drainEvents()) {
        if (e.type === "threatDebut") {
          named.push(`${e.species} ${sim.phase} ${sim.time.toFixed(2)}`);
        }
      }
      if (named.some((n) => n.startsWith("amoeba")) && Number.isNaN(critical)) {
        critical = sim.time;
        sim.player.r = sim.stage.criticalRadius;
      }
      while (sim.pendingLevels > 0) {
        sim.consumeLevel();
      }
    }
    expect(sim.phase).toBe("boss");
    expect(named.filter((n) => !n.includes(" feed "))).toEqual([]);
  }, 30_000);
});

function touches(sim: Sim, x: number, y: number, r: number): boolean {
  const v = sim.view;
  return x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h;
}

/** The feed with level-ups taken through the draft pacer: cards, picks, red members in view under each card and stray first tells. */
function paced(seed: number) {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.godMode = true;
  sim.setTouchInput(true);
  const pacer = new DraftPacer();
  const cards: Array<{ species: string; t: number; telling: boolean; warned: boolean }> = [];
  const picks: Array<number> = [];
  const crowded: Array<string> = [];
  const strayTells: Array<string> = [];
  const examples = new Map<string, { id: number; t: number }>();
  const held = (id: string): number | undefined => {
    const ex = examples.get(id);
    return ex && sim.time - ex.t < FIRST_HOLD && !sim.threats?.firstRead(id) ? ex.id : undefined;
  };
  let earned = 0;
  while (sim.phase === "feed" && sim.time < 400) {
    sim.setView(viewFor(sim, 393 / 681));
    const telling = sim.threats?.firstTelling(sim.time) ?? false;
    const warned = sim.creatures.some(
      (c) => c.alive && c.telegraph > 0 && touches(sim, c.x, c.y, c.r),
    );
    sim.step(dt, botInput(sim, { skill: 1 }));
    pacer.tick(dt);
    for (const e of sim.drainEvents()) {
      if (e.type === "level") {
        earned++;
      } else if (e.type === "threatDebut" && ORDER.includes(e.species)) {
        cards.push({ species: e.species, t: sim.time, telling, warned });
        examples.set(e.species, { id: e.id, t: sim.time });
      } else if (e.type === "dishTell") {
        const c = sim.creatureById(e.id);
        const ex = c && held(c.species.id);
        if (c && ex !== undefined && ex !== c.id) {
          strayTells.push(
            `${c.species.id} ${c.id} told ${e.kind} at ${sim.time.toFixed(2)} over example ${ex}`,
          );
        }
      }
    }
    for (const id of ORDER) {
      const ex = held(id);
      if (ex === undefined) {
        continue;
      }
      for (const c of sim.creatures) {
        if (
          c.alive &&
          c.species.id === id &&
          c.id !== ex &&
          c.r >= sim.edibleRadius() &&
          touches(sim, c.x, c.y, c.r)
        ) {
          crowded.push(`${id} ${c.id} in view beside example ${ex} at ${sim.time.toFixed(2)}`);
        }
      }
    }
    if (pacer.ready(sim)) {
      const offer = sim.rollDraft();
      if (offer[0]) {
        sim.applyMutation(offer[0].id);
      }
      sim.consumeLevel();
      picks.push(sim.time);
      pacer.returned();
    }
  }
  return { cards, picks, crowded, strayTells, earned, pending: sim.pendingLevels };
}

/** SLOP-19's repro: the bot swims until a red member of the class shows, then she steers at it once and holds the bearing. */
function rush(seed: number, species: string) {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.setTouchInput(true);
  const named = new Set<string>();
  const hits: Array<string> = [];
  const contacts: Array<string> = [];
  const touching = new Set<number>();
  let bearing: number | undefined;
  let until = 400;
  while (sim.player.alive && sim.phase === "feed" && sim.time < until) {
    sim.setView(viewFor(sim, 393 / 681));
    const p = sim.player;
    if (bearing === undefined) {
      const t = sim.creatures.find(
        (c) =>
          c.alive &&
          c.species.id === species &&
          c.r >= sim.edibleRadius() &&
          touches(sim, c.x, c.y, c.r),
      );
      if (t) {
        bearing = Math.atan2(t.y - p.y, t.x - p.x);
        until = sim.time + 15;
      }
    }
    const input =
      bearing === undefined
        ? botInput(sim, { skill: 1 })
        : {
            ...botInput(sim, { skill: 1 }),
            moveX: Math.cos(bearing),
            moveY: Math.sin(bearing),
            lunge: false,
          };
    sim.step(dt, input);
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut") {
        named.add(e.species);
      } else if (e.type === "hit" && ORDER.includes(e.bySpecies) && !named.has(e.bySpecies)) {
        hits.push(`${e.bySpecies} ${e.byId} at ${sim.time.toFixed(2)}`);
      }
    }
    for (const c of sim.creatures) {
      if (
        !c.alive ||
        !ORDER.includes(c.species.id) ||
        named.has(c.species.id) ||
        c.r < sim.edibleRadius()
      ) {
        continue;
      }
      const gap = Math.hypot(c.x - p.x, c.y - p.y) - c.r - p.r;
      if (gap < 0 && !touching.has(c.id)) {
        touching.add(c.id);
        contacts.push(`${c.species.id} ${c.id} at ${sim.time.toFixed(2)}`);
      } else if (gap >= 0) {
        touching.delete(c.id);
      }
    }
    while (sim.pendingLevels > 0) {
      const offer = sim.rollDraft();
      if (offer[0]) {
        sim.applyMutation(offer[0].id);
      }
      sim.consumeLevel();
    }
  }
  return { locked: bearing !== undefined, hits, contacts };
}

/** PlayScene's camera on a 393x681 phone: aimed CAMERA_LEAD ahead of her, easing at 7/s and zooming at 2.4/s. */
class PhoneCamera {
  private x = 0;
  private y = 0;
  private short = 0;

  constructor(sim: Sim) {
    this.x = sim.player.x;
    this.y = sim.player.y;
    this.short = sim.player.r * viewSpan(sim.progress(), sim.stage.viewFloor);
  }

  update(sim: Sim, step: number): ViewRect {
    const p = sim.player;
    const tx = p.x + (p.vx + sim.drift.x) * CAMERA_LEAD;
    const ty = p.y + (p.vy + sim.drift.y) * CAMERA_LEAD;
    const k = 1 - Math.exp(-7 * step);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    const target = p.r * viewSpan(sim.progress(), sim.stage.viewFloor);
    const zk = 1 - Math.exp(-2.4 * step);
    this.short = Math.exp(Math.log(this.short) + (Math.log(target) - Math.log(this.short)) * zk);
    const w = this.short;
    const h = (this.short * 681) / 393;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }
}

/** Each staged card's example through READ after it, against the lagging phone camera at `hz` steps a second. */
function settled(seed: number, hz: number) {
  const step = 1 / hz;
  const sim = new Sim({ seed, stageId: "dish" });
  sim.godMode = true;
  sim.setTouchInput(true);
  const cam = new PhoneCamera(sim);
  const watching = new Map<number, number>();
  const clipped: Array<string> = [];
  let cards = 0;
  let v = cam.update(sim, 0);
  while (sim.phase === "feed" && sim.time < 400) {
    sim.setView(v);
    sim.step(step, botInput(sim, { skill: 1 }));
    v = cam.update(sim, step);
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut" && ORDER.includes(e.species)) {
        cards++;
        watching.set(e.id, sim.time);
      }
    }
    for (const [id, at] of watching) {
      const c = sim.creatureById(id);
      if (!c || sim.time - at > READ + 1e-9) {
        watching.delete(id);
        continue;
      }
      const mark = c.y - c.r * 1.3 - v.h * 0.03;
      if (
        c.x - c.r < v.x ||
        c.x + c.r > v.x + v.w ||
        c.y + c.r > v.y + v.h ||
        mark < v.y + v.h * 0.25
      ) {
        clipped.push(`${c.species.id} ${id} +${(sim.time - at).toFixed(3)} s`);
      }
    }
    while (sim.pendingLevels > 0) {
      sim.consumeLevel();
    }
  }
  return { cards, clipped };
}
