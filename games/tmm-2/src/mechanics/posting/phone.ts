import type Phaser from "phaser";
import { number, object, parse, record, string } from "valibot";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import { Spring } from "../../juice/spring.ts";
import type { Rect } from "../../layout.ts";
import type { Brand } from "./card.ts";
import { lay, typedSoFar } from "./draft.ts";
import type { Laid, Print } from "./draft.ts";
import type { Spot } from "./spot.ts";
import { icon } from "./icons.ts";
import { drawSmallPrint, inCapitals, SMALL_PRINT, smallAdvance } from "./small-print.ts";

/** In front of the table, and behind him. Where there is hardly any room it is in front of the edge of his hair. */
const LAYER = { wide: DEPTH.trumpInFront - 0.5, narrow: DEPTH.trumpInFront + 0.1 };
/** Of the case, and from there to the words. */
const EDGE = 4;
/** The same where there is hardly any room. */
const THIN = 3;
const MARGIN = 2;
const BUTTON = 15;
const SMALL_BUTTON = 13;
/** A strip over the words for the moon, on the nights when it is out. */
const STRIP = 8;
const DARK = 0x14_1a_24;
const FACES: ReadonlyArray<{ font: FontKey; lead: number }> = [
  { font: "title-plain", lead: 16 },
  { font: "body", lead: 11 },
  { font: "label-plain", lead: 9 },
];
/** The lines of a short post stand this much further apart, to fill the screen. */
const LOOSEST = 1.4;
/** What Phaser reads from a font but leaves out of its types. */
const LETTERS = record(
  string(),
  object({ xAdvance: number(), yOffset: number(), height: number() }),
);
type Type = Print & { font: string; size: number; tall: number };

export interface Face {
  brand: Brand;
  /** The whole of what he is typing. */
  text: string;
  /** How much of it he has typed, from 0 to 1. */
  progress: number;
  /** Null until it can be sent. Then with this many exclamation marks. */
  send: number | null;
  /** Everybody is reading the last one. */
  frenzy: boolean;
  /** He has no account to post from. */
  banned: boolean;
  /** Something else has to be answered first. */
  waits: boolean;
  /** He is, so nothing can be sent, and it does not look as if it could. */
  asleep: boolean;
  night: boolean;
}

/** His phone. The draft types itself as you click, and when the screen is full of it, it can be sent. */
export class Phone {
  readonly zone: Phaser.GameObjects.Zone;
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly draft: Phaser.GameObjects.BitmapText;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly heart: Phaser.GameObjects.Image;
  private readonly moon: Phaser.GameObjects.Image;
  private readonly types: ReadonlyArray<Type>;
  private readonly hop = new Spring(1, 420, 13);
  private readonly tilt = new Spring(0, 380, 10);
  private readonly calm: () => boolean;
  private area: Spot = { x: 0, y: 0, width: 46, height: 96, narrow: false };
  private laid: { key: string; draft: Laid<Type> } | null = null;
  private time = 0;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.calm = calm;
    drawSmallPrint(scene);
    this.draft = scene.add.bitmapText(0, 0, "label-plain", "").setTint(0xf4_f4_f4);
    this.types = [
      ...FACES.map(({ font, lead }) => ({
        font,
        lead,
        size: FONT_SIZE[font],
        ...this.measure(font),
      })),
      {
        font: SMALL_PRINT.font,
        lead: SMALL_PRINT.lead,
        size: SMALL_PRINT.size,
        tall: SMALL_PRINT.lead,
        foot: SMALL_PRINT.lead,
        advance: smallAdvance,
      },
    ];
    this.body = scene.add.graphics();
    this.label = scene.add.bitmapText(0, 0, "label", "").setCenterAlign();
    this.heart = scene.add.image(0, 0, icon("heart"));
    this.moon = scene.add.image(0, 0, icon("moon")).setTint(PALETTE.gold);
    this.root = scene.add
      .container(0, 0, [this.body, this.draft, this.label, this.heart, this.moon])
      .setDepth(LAYER.wide);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
  }

  get bounds(): Rect {
    return this.area;
  }

  get middle(): Point {
    const { x, y, width, height } = this.area;
    return { x: x + width / 2, y: y + height / 2 };
  }

  place(area: Spot): void {
    this.area = area;
    this.laid = null;
    this.root.setDepth(this.narrow ? LAYER.narrow : LAYER.wide);
  }

  show(visible: boolean): void {
    this.root.setVisible(visible);
    this.zone.input!.enabled = visible;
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
    const { progress, send, frenzy, banned, waits, night } = face;
    const nervous = frenzy || send !== null ? 1 : Math.max(0, progress - 0.7) / 0.3;
    const still = this.calm() || banned || waits;
    const shiver = still ? 0 : Math.round(Math.sin(this.time * 0.05) * 1.4 * nervous);
    const { x, y } = this.middle;
    this.root
      .setPosition(x + shiver, y)
      .setScale(this.hop.update(deltaMs))
      .setRotation(this.tilt.update(deltaMs) * 0.06)
      .setAlpha(waits ? 0.75 : 1);
    this.drawBody(face);
    this.write(face);
    const { width, height } = this.area;
    const inset = this.narrow ? THIN + 5 : EDGE + MARGIN + 3;
    this.moon
      .setVisible(night && !frenzy && !banned)
      .setPosition(Math.round(width / 2) - inset, -Math.round(height / 2) + 10);
  }

  private get narrow(): boolean {
    return this.area.narrow;
  }

  /** It takes a second line for the exclamation marks where there is no room beside the word. */
  private buttonFor(send: number | null): number {
    return this.narrow ? (send ? SMALL_BUTTON + SMALL_PRINT.lead : SMALL_BUTTON) : BUTTON;
  }

  private drawBody({ brand, send, frenzy, banned, asleep }: Face): void {
    const { width, height } = this.area;
    const left = -width / 2;
    const top = -height / 2;
    const lit = this.time % 440 < 220 || this.calm();
    const box = (color: number, x: number, y: number, w: number, h: number): void => {
      this.body.fillStyle(color).fillRect(left + x, top + y, w, h);
    };
    this.body.clear();
    box(PALETTE.ink, 1, 0, width - 2, height);
    box(PALETTE.ink, 0, 1, width, height - 2);
    box(0xe8_b4_3a, 1, 1, width - 2, height - 2);
    box(0xff_f3_b0, 1, 1, width - 2, 1);
    box(0xff_f3_b0, 1, 1, 1, height - 2);
    box(0x8a_53_10, 1, height - 2, width - 2, 1);
    box(0x8a_53_10, width - 2, 2, 1, height - 3);
    if (!this.narrow) {
      box(PALETTE.ink, 2, 4, width - 4, height - 8);
    }
    box(PALETTE.ink, Math.round(width / 2) - 4, 2, 8, 1);
    const side = this.narrow ? 2 : 3;
    const [w, h] = [width - side * 2, height - 10];
    if (banned) {
      box(0x2a_2c_33, side, 5, w, h);
      this.cross();
      return;
    }
    const hot = (send !== null && !asleep) || frenzy;
    box(hot && lit ? brand.color : DARK, side, 5, w, h);
    box(brand.color, side, 5, w, 1);
    if (frenzy) {
      return;
    }
    const button = this.buttonFor(send);
    const y = height - 5 - button;
    if (send === null || asleep) {
      box(0x2b_34_44, side + 1, y + 1, w - 2, button - 2);
    } else {
      box(lit ? 0xff_e2_7a : PALETTE.gold, side, y, w, button);
      box(lit ? 0xe8_1c_2a : PALETTE.crimson, side + 1, y + 1, w - 2, button - 2);
    }
  }

  /** What Twitter thought of him in the end. */
  private cross(): void {
    const r = Math.min(this.area.width / 2 - 7, 12);
    this.body
      .lineStyle(3, PALETTE.red)
      .strokeCircle(0, 0, r)
      .lineBetween(-r * 0.7, -r * 0.7, r * 0.7, r * 0.7);
  }

  private write({ text, progress, send, frenzy, banned, brand, asleep, night }: Face): void {
    const { width, height } = this.area;
    const strip = night ? STRIP : 0;
    const writes = !frenzy && !banned;
    this.draft.setVisible(writes);
    this.label.setVisible(writes);
    this.heart.setVisible(frenzy);
    if (frenzy) {
      const beat = this.calm() ? 0 : Math.floor(this.time / 150) % 2;
      this.heart

        .setScale(Math.floor((width - 6) / 7) - beat)
        .setTint(this.time % 440 < 220 || this.calm() ? 0xff_ff_ff : 0xff_3a_5e);
      return;
    }
    if (banned) {
      return;
    }
    const inside = {
      width: this.narrow ? width - THIN * 2 + 1 : width - (EDGE + MARGIN) * 2 + 2,
      height: height - 9 - this.buttonFor(send) - MARGIN - strip,
    };
    const key = `${brand.name} ${inside.height} ${text}`;
    if (this.laid?.key !== key) {
      const draft = lay(text, inside, this.types);
      this.laid = { key, draft };
      const { print, lines } = draft;
      const lead = Math.min(
        print.lead * LOOSEST,
        (inside.height - print.foot) / Math.max(1, lines.length - 1),
      );
      this.draft
        .setFont(print.font, print.size)
        .setLineSpacing(Math.max(print.lead, Math.floor(lead)) - print.tall);
    }
    const { draft } = this.laid;
    const letters = Math.ceil(progress * text.length);
    const typed = typedSoFar(draft, letters, inside.height).join("\n");
    const words = draft.print.font === SMALL_PRINT.font ? inCapitals(typed) : typed;
    const caret = this.time % 700 < 350 && send === null ? "_" : "";
    this.draft.setText(`${words}${caret}`);
    // After a full line there is no room for it on the screen of the phone.
    if (this.draft.width > inside.width) {
      this.draft.setText(words);
    }
    this.draft.setPosition(
      -width / 2 + (this.narrow ? THIN : EDGE + MARGIN - 1),
      -height / 2 + 7 + strip,
    );
    const { narrow } = this;
    const marks = "!".repeat(send ?? 0);
    const post = narrow && marks !== "" ? `POST\n${marks}` : `POST${marks}`;
    this.label
      .setFont(narrow ? SMALL_PRINT.font : "label", narrow ? SMALL_PRINT.size : FONT_SIZE.label)
      .setText(post)
      .setTint(send === null || asleep ? 0x6b_76_88 : 0xff_ff_ff);
    // Whole pixels from the corner, or these small letters lose their middles.
    const { width: wide, height: tall } = this.label;
    const button = this.buttonFor(send);
    this.label.setPosition(
      Math.round((width - wide) / 2) - width / 2,
      height / 2 - 5 - button + Math.round((button - tall) / 2) + Number(narrow),
    );
  }

  private measure(font: FontKey): Pick<Type, "tall" | "foot" | "advance"> {
    const { chars, lineHeight } = this.draft.setFont(font, FONT_SIZE[font]).fontData;
    const wide = parse(LETTERS, chars);
    const capital = wide["M".codePointAt(0)!]!;
    return {
      tall: lineHeight,
      foot: capital.yOffset + capital.height,
      advance: (letter) => wide[letter.codePointAt(0)!]?.xAdvance ?? 0,
    };
  }
}
