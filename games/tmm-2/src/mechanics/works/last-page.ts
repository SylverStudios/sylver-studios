import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { clock } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import { isPlaytest } from "../../playtest/playtest.ts";
import type { Stage } from "../../stage/stage.ts";
import { between } from "../../ui/typography.ts";
import { PACE, PLAYED } from "./balance.ts";
import { works } from "./model.ts";
import { reckoning } from "./words.ts";

const COUNT = ["NO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX"];
const ROW = 15;
const BUTTON = 26;

/** The last page: how long it took him, and what came of it. */
export class LastPage {
  private readonly stage: Stage;
  private root: Phaser.GameObjects.Container | null = null;
  private left = false;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  get open(): boolean {
    return this.root !== null;
  }

  show(): void {
    this.root?.destroy();
    const { scene, state } = this.stage;
    const { width: W, height: H } = scene.scale;
    const { won, best, pace } = works.of(state);
    const seconds = won ?? state.seconds;
    const width = Math.min(380, W - 12);
    const height = Math.min(286, H - 12);
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    const inner = width - 44;
    const add = (y: number, font: "label" | "title" | "cash", words: string, tint: number) =>
      scene.add.bitmapText(0, y, font, words).setOrigin(0.5, 0).setTint(tint);
    const head = add(top + 18, "title", `${COUNT[PLAYED.length]} ERAS IN`, PALETTE.dim);
    const time = add(head.y + 17, "cash", clock(seconds), 0xff_ff_ff);
    const closing =
      PLAYTEST && isPlaytest(state)
        ? "A PLAYTEST, SO IT DOES NOT COUNT"
        : best !== null && best < seconds
          ? `YOUR BEST IS ${clock(best)}`
          : pace === PACE
            ? "THAT IS YOUR BEST TIME"
            : "YOUR NEXT GAME IS A LONGER ONE";
    const record = add(
      Math.round(time.y + time.height) + between("paragraph", "cash", "label"),
      "label",
      closing,
      PALETTE.green,
    );
    const from = Math.round(record.y + record.height) + between("section", "label", "label");
    const rows = reckoning(state).flatMap(([label, value], i) => {
      const y = from + i * ROW;
      const words = (x: number, text: string, origin: number, tint: number) =>
        scene.add.bitmapText(x, y, "label", text).setOrigin(origin, 0).setTint(tint);
      return [words(-inner / 2, label, 0, PALETTE.dim), words(inner / 2, value, 1, PALETTE.gold)];
    });
    const foot = top + height - 18 - BUTTON / 2;
    const plate = scene.add
      .rectangle(0, foot, Math.min(200, inner), BUTTON, PALETTE.crimson)
      .setStrokeStyle(2, PALETTE.gold)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => plate.setFillStyle(0xd0_1c_2a))
      .on("pointerout", () => plate.setFillStyle(PALETTE.crimson))
      .on("pointerdown", () => this.again());
    this.root = scene.add
      .container(Math.round(W / 2), Math.round(H / 2), [
        scene.add.rectangle(0, 0, W + 80, H + 80, 0x12_06_0a, 0.85).setInteractive(),
        scene.add.rectangle(0, 0, width - 12, height - 12, PALETTE.velvet),
        scene.add.nineslice(left, top, "frame", 0, width, height, 20, 20, 20, 20).setOrigin(0),
        head,
        time,
        record,
        ...rows,
        plate,
        scene.add.bitmapText(0, foot, "label", "DO IT ALL AGAIN").setOrigin(0.5),
      ])
      .setDepth(DEPTH.overlay);
  }

  again(): void {
    if (!this.left) {
      this.left = true;
      this.stage.audio.play("ui-press", 0.5);
      this.stage.restart();
    }
  }
}
