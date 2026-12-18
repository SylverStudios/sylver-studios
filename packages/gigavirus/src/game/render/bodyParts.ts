import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";

/** Body-part overlays drawn over the strain sheet, in draw priority: the armed part first. */
export const BODY_PARTS = [
  "gigantism",
  "chain",
  "singularity",
  "receptor",
  "chemotaxis",
  "enzymes",
  "metabolism",
  "twitch",
  "adrenaline",
] as const;

export type BodyPartId = (typeof BODY_PARTS)[number];

/** Below this projected body diameter only the armed part and one family mark are drawn. */
export const LOD_DIAMETER = 20;
/** How long the one-shot states (snap, launched, fired) hold. */
const SNAP_S = 0.3;
const LAUNCHED_S = 0.6;

/** What the overlays read from the run: ranks plus the few live states the frames show. */
export interface PartState {
  stacks: ReadonlyMap<string, number>;
  bigPrimed: boolean;
  pulling: boolean;
  frenzy: number;
}

/** Each overlay's frame for its rank and state, or -1 when the card is not held. */
export function partFrame(
  id: BodyPartId,
  s: PartState,
  timers: { snap: number; launched: number; fired: number },
): number {
  const n = s.stacks.get(id) ?? 0;
  if (n <= 0) {
    return -1;
  }
  switch (id) {
    case "gigantism":
      return timers.snap > 0 ? 2 : s.bigPrimed ? 1 : 0;
    case "chain":
      return timers.launched > 0 ? 2 : Math.min(n, 2) - 1;
    case "singularity":
      return s.pulling ? 1 : 0;
    case "receptor":
      return Math.min(n, 2) - 1;
    case "chemotaxis":
      return n <= 2 ? 0 : n <= 4 ? 1 : 2;
    case "adrenaline":
      return timers.fired > 0 ? 1 : 0;
    case "enzymes":
    case "metabolism":
    case "twitch":
      return Math.min(n, 3) - 1;
  }
}

/** The overlays drawn at a projected body diameter: all of them, or at phone-far sizes the first two. */
export function partsAtLod(held: ReadonlyArray<BodyPartId>, diameterPx: number): Array<BodyPartId> {
  return diameterPx < LOD_DIAMETER ? held.slice(0, 2) : [...held];
}

/** A still of the player's body with every held overlay at rest, `r` ui pixels in radius. */
export function bodyPortrait(
  scene: Phaser.Scene,
  sim: Sim,
  strainKey: string,
  r: number,
): Phaser.GameObjects.Container {
  const body = services.art.get(strainKey);
  const root = scene.add.container(0, 0, [
    scene.add.sprite(0, 0, body.tex, 0).setOrigin(body.originX, body.originY),
  ]);
  const state: PartState = {
    stacks: sim.stacks,
    bigPrimed: sim.mut.bigPrimed,
    pulling: false,
    frenzy: 0,
  };
  const rest = { snap: 0, launched: 0, fired: 0 };
  for (const id of BODY_PARTS) {
    const frame = partFrame(id, state, rest);
    if (frame >= 0) {
      const info = services.art.get(`body.mut.${id}`);
      root.add(scene.add.sprite(0, 0, info.tex, frame).setScale(body.bodyRadius / info.bodyRadius));
    }
  }
  root.setScale(r / body.bodyRadius);
  return root;
}

/** The `body.mut.*` overlays, children of the player's rotating, breathing root container. */
export class BodyParts {
  private readonly sprites = new Map<BodyPartId, Phaser.GameObjects.Sprite>();
  private readonly timers = { snap: 0, launched: 0, fired: 0 };

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container) {
    for (const id of BODY_PARTS) {
      const info = services.art.get(`body.mut.${id}`);
      const s = scene.add.sprite(0, 0, info.tex, 0).setVisible(false);
      root.add(s);
      this.sprites.set(id, s);
    }
  }

  onEvent(e: SimEvent): void {
    if (e.type === "bigGame" && e.state === "paid") {
      this.timers.snap = SNAP_S;
    } else if (e.type === "chainBurst") {
      this.timers.launched = LAUNCHED_S;
    } else if (e.type === "adrenaline") {
      this.timers.fired = e.duration;
    }
  }

  /** `bodyNative` is the strain sheet's body radius in its own pixels; `diameterPx` the body on screen. */
  update(
    sim: Sim,
    dt: number,
    bodyNative: number,
    diameterPx: number,
    visible: boolean,
    t: number,
  ): void {
    this.timers.snap = Math.max(0, this.timers.snap - dt);
    this.timers.launched = Math.max(0, this.timers.launched - dt);
    this.timers.fired = Math.max(0, this.timers.fired - dt);
    const state: PartState = {
      stacks: sim.stacks,
      bigPrimed: sim.mut.bigPrimed,
      pulling: sim.mut.singularityT > 0,
      frenzy:
        sim.player.frenzyT > 0 ? sim.player.frenzyT / Math.max(sim.stats.frenzyWindow, 0.01) : 0,
    };
    const held = BODY_PARTS.filter((id) => partFrame(id, state, this.timers) >= 0);
    const shown = new Set(partsAtLod(held, diameterPx));
    for (const id of BODY_PARTS) {
      const s = this.sprites.get(id);
      if (!s) {
        continue;
      }
      const frame = partFrame(id, state, this.timers);
      const on = visible && frame >= 0 && shown.has(id);
      s.setVisible(on);
      if (!on) {
        continue;
      }
      const info = services.art.get(`body.mut.${id}`);
      s.setFrame(frame);
      s.setScale(bodyNative / info.bodyRadius);
      s.setAlpha(
        id === "metabolism" && state.frenzy > 0 ? 0.65 + 0.35 * Math.sin(t * 9) * state.frenzy : 1,
      );
    }
  }
}
