import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import { Spring } from "../../juice/spring.ts";
import type { Rect } from "../../layout.ts";
import { boundsOf } from "../../ui/tips.ts";
import type { Brand } from "./card.ts";
import { icon } from "./icons.ts";

const BUTTON = 19;
const LINE = 9;
/** Below this a line of the screen has no room for "of 140". */
const ROOMY = 34;

export interface Face {
  brand: Brand;
  /** What he has typed so far. */
  typed: string;
  letters: number;
  full: number;
  /** Null until it can be sent. */
  send: { label: string } | null;
  /** While a frenzy lasts. `left` runs from 1 to 0. */
  frenzy: { multiplier: number; left: number; seconds: number } | null;
  night: boolean;
}

/** His phone: a draft that types itself as you click, and the button that sends it. */
export class Phone {
  readonly zone: Phaser.GameObjects.Zone;
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly draft: Phaser.GameObjects.BitmapText;
  private readonly count: Phaser.GameObjects.BitmapText;
  private readonly big: Phaser.GameObjects.BitmapText;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly moon: Phaser.GameObjects.Image;
  private readonly advances = new Map<string, number>();
  private readonly hop = new Spring(1, 420, 13);
  private readonly tilt = new Spring(0, 380, 10);
  private readonly calm: () => boolean;
  private size = { width: 46, height: 109 };
  private middle = 0;
  private time = 0;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.calm = calm;
    this.body = scene.add.graphics();
    this.draft = scene.add.bitmapText(0, 0, "label-plain", "").setLineSpacing(LINE - 11);
    this.count = scene.add.bitmapText(0, 0, "label-plain", "");
    this.big = scene.add.bitmapText(0, 0, "title", "").setOrigin(0.5).setTint(PALETTE.gold);
    this.label = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5);
    this.moon = scene.add.image(0, 0, icon("moon")).setTint(PALETTE.gold);
    this.root = scene.add
      .container(0, 0, [this.body, this.draft, this.count, this.big, this.label, this.moon])
      .setDepth(DEPTH.hud);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
  }

  /** The top of the screen, where the tooltip hangs. */
  get countBounds(): Rect | null {
    return boundsOf(this.count);
  }

  get bounds(): Rect {
    const { width, height } = this.size;
    return { x: this.root.x - width / 2, y: this.root.y - height / 2, width, height };
  }

  place({ x, y, width, height }: Rect): void {
    this.size = { width, height };
    this.middle = x + width / 2;
    this.root.setPosition(this.middle, y + height / 2);
    this.zone.setPosition(x, y).setSize(width, height);
  }

  tap(strength: number): void {
    this.hop.kick(1 + strength * 2.5);
  }

  jolt(): void {
    this.hop.kick(9);
    this.tilt.kick(6);
  }

  update(deltaMs: number, face: Face): void {
    this.time += deltaMs;
    const progress = Math.min(1, face.letters / face.full);
    const nervous = face.send || face.frenzy ? 1 : Math.max(0, progress - 0.7) / 0.3;
    const shiver = this.calm() ? 0 : Math.round(Math.sin(this.time * 0.05) * 1.4 * nervous);
    this.root
      .setScale(this.hop.update(deltaMs))
      .setRotation(this.tilt.update(deltaMs) * 0.06)
      .setX(this.middle + shiver);
    this.drawBody(face, progress);
    this.write(face);
  }

  private drawBody({ brand, send, frenzy, letters, full }: Face, progress: number): void {
    const { width, height } = this.size;
    const left = -width / 2;
    const top = -height / 2;
    const tall = height - BUTTON - 3;
    const lit = this.time % 440 < 220;
    const box = (colour: number, x: number, y: number, w: number, h: number): void => {
      this.body.fillStyle(colour).fillRect(left + x, top + y, w, h);
    };
    this.body.clear();
    box(PALETTE.ink, 1, 0, width - 2, tall);
    box(PALETTE.ink, 0, 1, width, tall - 2);
    box(0xe8_b4_3a, 1, 1, width - 2, tall - 2);
    box(0xff_f3_b0, 1, 1, width - 2, 1);
    box(0xff_f3_b0, 1, 1, 1, tall - 2);
    box(0x8a_53_10, 1, tall - 2, width - 2, 1);
    box(0x8a_53_10, width - 2, 2, 1, tall - 3);
    box(PALETTE.ink, 3, 5, width - 6, tall - 9);
    box(PALETTE.ink, width / 2 - 4, 3, 8, 1);
    const hot = send !== null || frenzy !== null;
    box(hot && lit ? brand.colour : 0x14_1a_24, 4, 6, width - 8, tall - 11);
    if (!hot) {
      box(brand.colour, 4, 6, width - 8, 1);
    }

    const y = tall + 3;
    box(PALETTE.ink, 0, y, width, BUTTON);
    if (send) {
      box(lit ? 0xff_e2_7a : PALETTE.gold, 1, y + 1, width - 2, BUTTON - 2);
      box(lit ? 0xe8_1c_2a : PALETTE.crimson, 2, y + 2, width - 4, BUTTON - 4);
      const over = Math.min(1, (letters - full) / full / 1.5);
      box(PALETTE.gold, 2, y + BUTTON - 4, Math.round((width - 4) * over), 2);
      return;
    }
    box(0x8a_53_10, 1, y + 1, width - 2, BUTTON - 2);
    box(0x2a_12_18, 2, y + 2, width - 4, BUTTON - 4);
    const fill = frenzy ? frenzy.left : progress;
    box(brand.colour, 2, y + 2, Math.round((width - 4) * fill), BUTTON - 4);
  }

  private write({ typed, letters, full, send, frenzy, night }: Face): void {
    const { width, height } = this.size;
    const left = -width / 2;
    const top = -height / 2;
    const tall = height - BUTTON - 3;
    const inside = width - 11;
    const rows = Math.floor((tall - 24) / LINE);
    const caret = this.time % 700 < 350 && !send ? "_" : "";
    const draft = this.lines(`${typed}${caret}`, inside).slice(-rows);
    this.count
      .setText(width - 8 > ROOMY && !night && !send ? `${letters}/${full}` : `${letters}`)
      .setPosition(left + 5, top + 8)
      .setTint(send ? 0xff_ff_ff : PALETTE.dim)
      .setVisible(!frenzy);
    this.draft
      .setText(draft)
      .setPosition(left + 5, top + 19)
      .setVisible(!frenzy);
    this.big.setVisible(frenzy !== null).setPosition(0, top + tall / 2);
    if (frenzy) {
      this.big.setFont("title", FONT_SIZE.title).setText(`X${frenzy.multiplier}`);
    }
    this.moon.setVisible(night && !frenzy).setPosition(-left - 8, top + 12);
    const middle = top + tall + 3 + BUTTON / 2;
    this.label
      .setText(
        frenzy ? `${frenzy.seconds}S` : (send?.label ?? `${Math.floor((letters / full) * 100)}%`),
      )
      .setPosition(0, middle)
      .setTint(send ? 0xff_ff_ff : PALETTE.gold);
  }

  /** How far a letter moves the next one along. Measured with the counter, before it is written. */
  private advance(letter: string): number {
    const known = this.advances.get(letter);
    if (known !== undefined) {
      return known;
    }
    const pair = this.count.setText(letter + letter).width;
    const measured = pair - this.count.setText(letter).width;
    this.advances.set(letter, measured);
    return measured;
  }

  /** Breaks anywhere, as he does. */
  private lines(text: string, width: number): Array<string> {
    const lines: Array<string> = [""];
    let used = 0;
    for (const letter of text) {
      const advance = this.advance(letter);
      if (used + advance > width) {
        lines.push("");
        used = 0;
      }
      if (used > 0 || letter !== " ") {
        lines[lines.length - 1] += letter;
        used += advance;
      }
    }
    return lines;
  }
}
