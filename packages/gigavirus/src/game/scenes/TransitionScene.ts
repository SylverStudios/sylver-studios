import Phaser from "phaser";
import { services } from "../services.ts";

export type TransitionKind = "iris" | "zoom";

let pending: (() => void) | null = null;
let busy = false;

export function transitionBusy(): boolean {
  return busy;
}

export function transitionTo(
  from: Phaser.Scene,
  run: () => void,
  kind: TransitionKind = "iris",
): void {
  if (busy) {
    return;
  }
  busy = true;
  pending = run;
  const mgr = from.scene;
  if (mgr.isActive("Transition")) {
    mgr.stop("Transition");
  }
  mgr.run("Transition", { kind });
  mgr.bringToTop("Transition");
}

export class TransitionScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private radius = 0;
  private kind: TransitionKind = "iris";

  constructor() {
    super("Transition");
  }

  init(data: { kind?: TransitionKind }): void {
    this.kind = data.kind ?? "iris";
  }

  create(): void {
    this.g = this.add.graphics();
    const { w, h } = services.layout;
    const full = Math.hypot(w, h) / 2 + 4;
    this.radius = full;
    const state = { r: full };
    this.tweens.add({
      targets: state,
      r: 0,
      duration: this.kind === "zoom" ? 380 : 340,
      ease: "Cubic.In",
      onUpdate: () => {
        this.radius = state.r;
      },
      onComplete: () => {
        const run = pending;
        pending = null;
        run?.();
        this.scene.bringToTop();
        this.time.delayedCall(60, () => {
          this.tweens.add({
            targets: state,
            r: full,
            duration: 420,
            ease: "Cubic.Out",
            onUpdate: () => {
              this.radius = state.r;
            },
            onComplete: () => {
              busy = false;
              this.scene.stop();
            },
          });
        });
      },
    });
  }

  update(): void {
    const { w, h } = services.layout;
    const g = this.g;
    g.clear();
    const r = Math.max(0, this.radius);
    const full = Math.hypot(w, h);
    if (r <= 0.5) {
      g.fillStyle(0x02_08_09, 1);
      g.fillRect(0, 0, w, h);
      return;
    }
    const thickness = full;
    g.lineStyle(thickness, 0x02_08_09, 1);
    g.strokeCircle(w / 2, h / 2, r + thickness / 2);
    g.lineStyle(Math.max(2, services.layout.ui), 0xe0_3c_ff, 0.9);
    g.strokeCircle(w / 2, h / 2, r);
  }
}
