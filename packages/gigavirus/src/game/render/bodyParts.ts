import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";
import { BODY_PARTS, partFrame, partsAtLod } from "./bodyPartRules.ts";
import type { BodyPartId, PartState } from "./bodyPartRules.ts";

/** How long the one-shot states (snap, launched, fired) hold. */
const SNAP_S = 0.3;
const LAUNCHED_S = 0.6;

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

  /** `bodyNative` is the strain sheet's body radius in its own pixels; `diameterPx` the body on screen in CSS pixels. */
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
