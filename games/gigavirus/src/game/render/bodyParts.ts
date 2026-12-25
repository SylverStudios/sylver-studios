import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";
import {
  BODY_PARTS,
  TWITCH_REST_ALPHA,
  partFrame,
  shownParts,
  whiskerBend,
} from "./bodyPartRules.ts";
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
    dash: null,
    latched: false,
    recovering: false,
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
  /** The DASH outcome read this frame, set by the scene from its DashMarks. */
  dash: PartState["dash"] = null;
  private bend = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly root: Phaser.GameObjects.Container,
  ) {
    for (const id of BODY_PARTS) {
      const info = services.art.get(`body.mut.${id}`);
      const s = scene.add.sprite(0, 0, info.tex, 0).setVisible(false);
      root.add(s);
      this.sprites.set(id, s);
    }
  }

  private alpha(id: BodyPartId, s: PartState, dashing: boolean, t: number): number {
    if (id === "twitch") {
      return dashing ? 1 : TWITCH_REST_ALPHA;
    }
    if (s.recovering && (id === "lysis" || id === "parasite")) {
      return 0.6 + 0.4 * Math.abs(Math.sin(t * 12));
    }
    if (id === "metabolism" && s.frenzy > 0) {
      return 0.65 + 0.35 * Math.sin(t * 9) * s.frenzy;
    }
    return 1;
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
      dash: this.dash,
      latched: sim.mut.latchId !== 0,
      recovering: sim.recovering(),
    };
    const shown = visible ? shownParts(state, this.timers, diameterPx) : [];
    const prey = sim.stats.chemotaxisRange > 0 ? sim.chemotaxisPrey() : null;
    const p = sim.player;
    const target = whiskerBend(
      prey ? Math.atan2(prey.y - p.y, prey.x - p.x) : null,
      this.root.rotation,
    );
    this.bend += (target - this.bend) * Math.min(1, dt * 10);
    for (const s of this.sprites.values()) {
      s.setVisible(false);
    }
    for (const part of shown) {
      const s = this.sprites.get(part.id);
      if (!s) {
        continue;
      }
      const info = services.art.get(`body.mut.${part.id}`);
      s.setVisible(true);
      s.setFrame(part.frame);
      s.setScale(bodyNative / info.bodyRadius);
      s.setRotation(part.id === "chemotaxis" ? this.bend : 0);
      s.setAlpha(this.alpha(part.id, state, sim.player.lungeActive > 0, t));
      this.root.bringToTop(s);
    }
  }
}
