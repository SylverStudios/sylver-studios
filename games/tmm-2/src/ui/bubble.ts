import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import type { FontKey } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import { Linger } from "../audio/linger.ts";
import type { Said } from "../audio/linger.ts";
import { fetchTranscripts, transcriptOf } from "../audio/transcripts.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Layout, Rect } from "../layout.ts";
import type { Trump } from "./trump.ts";

const PAPER = 0xf6_f1_e4;
const SPENT = 0xd8_cf_bb;
/** The narrowest it gets. */
const LEAST = 44;
/** On a wide screen: where the counter begins over the news, and half of a decision card with its frame. */
const WIDE = { counter: 33, card: 156 };
const EDGE = 5;
/** Below his chin for as long as he talks, for the tail, if there is room. */
const DROP = 5;
/** How far the tail goes over his chin, and the frame of a card. */
const TAIL = 4;
const RIM = 3;

interface Fit {
  font: FontKey;
  x: number;
  y: number;
  /** Between two lines. */
  gap: number;
}
/** As large as there is room for. */
const FITS: ReadonlyArray<Fit> = [
  { font: "body", x: 8, y: 6, gap: 1 },
  { font: "body", x: 6, y: 4, gap: 1 },
  { font: "body-small", x: 6, y: 4, gap: 1 },
  { font: "body-small", x: 3, y: 2, gap: 1 },
  { font: "body-small", x: 3, y: 2, gap: 0 },
];

/** Where it goes, and how its words are printed. */
interface Set {
  bounds: Rect;
  text: Point;
}

/** What is on the screen besides him. */
export interface Around {
  asleep: boolean;
  /** The whole game is covered, so nobody can read it. */
  covered: boolean;
  /** A curtain or the last page is over it all, and nothing from before that comes back. */
  swept: boolean;
  calm: boolean;
}

/** The one place for whatever he says out loud: under his chin, over his tie. It takes no press. */
export class Bubble {
  private readonly scene: Phaser.Scene;
  private readonly trump: Trump;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly foot: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly root: Phaser.GameObjects.Container;
  private readonly line = new Linger();
  private spots: Layout | null = null;
  private set: Set | null = null;
  /** What the picture was drawn for. */
  private drawn = "";
  private words = "";

  constructor(scene: Phaser.Scene, trump: Trump) {
    this.scene = scene;
    this.trump = trump;
    this.paper = scene.add.graphics();
    this.foot = scene.add.graphics();
    this.text = scene.add.bitmapText(0, 0, "body", "").setTint(PALETTE.ink).setCenterAlign();
    this.root = scene.add
      .container(0, 0, [this.paper, this.foot, this.text])
      .setDepth(DEPTH.shout - 1)
      .setVisible(false);
    fetchTranscripts();
  }

  place(spots: Layout): void {
    this.spots = spots;
    this.drawn = "";
  }

  /** Where it is, or null when nobody can see it. */
  get bounds(): Rect | null {
    return this.root.visible && this.set ? this.set.bounds : null;
  }

  /** Where a card never covers his words, from the best place down. On a phone that leaves his money and the bar in sight, if it can. */
  get clear(): ReadonlyArray<Rect> {
    const { width, height } = this.scene.scale;
    const { x, y, width: wide } = this.room;
    if (width >= height) {
      const left = x + wide + RIM * 2;
      return [{ x: left, y: EDGE, width: width - EDGE - left, height: height - EDGE * 2 }];
    }
    const { era } = this.spots!;
    return [era.y + era.height + RIM, EDGE].map((top) => ({
      x: EDGE,
      y: top,
      width: width - EDGE * 2,
      height: y - TAIL - RIM - top,
    }));
  }

  update(deltaMs: number, audio: AudioDirector, around: Around): void {
    const { asleep, covered, swept, calm } = around;
    const { line } = this;
    const clip = audio.saying?.clip ?? null;
    if (swept && clip === null) {
      line.clear();
    }
    line.update(deltaMs, clip, clip === null ? undefined : transcriptOf(clip), asleep || covered);
    const { said } = line;
    if (said) {
      this.draw(said, calm);
    } else {
      this.set = null;
      this.words = "";
      this.drawn = "";
    }
    this.root.setVisible(said !== null);
    document.body.dataset.says = this.root.visible ? this.words : "";
  }

  /** Under his chin, down to the news or the counter. On a wide screen it stops short of a decision card. */
  private get room(): Rect {
    const { trump } = this.spots!;
    const { width, height } = this.scene.scale;
    const { chin } = this.trump;
    const upright = height > width;
    const x = upright ? trump.x + 1 : EDGE;
    const right = upright
      ? trump.x + trump.width - 1
      : Math.max(Math.floor(width / 2) - WIDE.card, chin.x + LEAST);
    const foot = upright ? trump.y + trump.height : this.spots!.ticker.y - WIDE.counter;
    return { x, y: chin.y, width: right - x, height: foot - chin.y };
  }

  /** Prints the words as large as fits, and finds their place. */
  private lay(words: string): Set {
    const { x, y, width, height } = this.room;
    const { text } = this;
    let [wide, tall] = [0, 0];
    let pad: Fit = FITS[0]!;
    for (const fit of FITS) {
      pad = fit;
      text
        .setFont(fit.font, FONT_SIZE[fit.font])
        .setLineSpacing(fit.gap)
        .setMaxWidth(width - fit.x * 2 + 1)
        .setText(`“${words}”`);
      wide = Math.max(Math.ceil(text.width) + fit.x * 2, LEAST);
      tall = Math.ceil(text.height) + fit.y * 2;
      if (tall <= height && wide <= width) {
        break;
      }
    }
    const left = Math.round(Math.min(x + width - wide, Math.max(x, this.trump.chin.x - wide / 2)));
    const top = y + Math.min(DROP, Math.max(0, height - tall - 2));
    return {
      bounds: { x: left, y: top, width: wide, height: tall },
      text: { x: Math.round((wide - text.width) / 2), y: pad.y },
    };
  }

  private draw({ words, left }: Said, calm: boolean): void {
    const { chin } = this.trump;
    const drawn = `${words} ${left === null} ${chin.y}`;
    if (drawn !== this.drawn) {
      this.set = this.lay(words);
      this.drawn = drawn;
      const { x, y, width, height } = this.set.bounds;
      this.root.setPosition(x, y);
      this.text.setPosition(this.set.text.x, this.set.text.y);
      this.outline(width, height, left === null ? { x: chin.x - x, y: chin.y - y } : null);
      if (words !== this.words) {
        this.words = words;
        this.pop(calm);
      }
    }
    this.foot.clear();
    if (left !== null) {
      const { width, height } = this.set!.bounds;
      this.foot
        .fillStyle(SPENT)
        .fillRect(2, height - 2, width - 4, 2)
        .fillStyle(PALETTE.crimson)
        .fillRect(2, height - 2, Math.ceil((width - 4) * left), 2);
    }
  }

  /** Out of his mouth. */
  private pop(calm: boolean): void {
    this.scene.tweens.killTweensOf(this.root);
    this.root.setAlpha(calm ? 1 : 0.3);
    this.scene.tweens.add({ targets: this.root, alpha: 1, duration: calm ? 1 : 90 });
  }

  /** `mouth` is where the tail goes. */
  private outline(width: number, height: number, mouth: Point | null): void {
    const g = this.paper.clear();
    const round = (color: number, by: number, alpha = 1, drop = 0): void => {
      const at = by + drop;
      const [wide, tall] = [width - by * 2, height - by * 2];
      g.fillStyle(color, alpha)
        .fillRect(at + 2, at, wide - 4, tall)
        .fillRect(at, at + 2, wide, tall - 4)
        .fillRect(at + 1, at + 1, wide - 2, tall - 2);
    };
    round(PALETTE.ink, 0);
    round(mouth ? PALETTE.gold : PALETTE.goldDark, 1);
    round(PAPER, 2);
    if (!mouth) {
      return;
    }
    const tall = DROP + 5;
    const x = Math.round(mouth.x) - 3;
    for (let i = 0; i < tall; i++) {
      const wide = Math.ceil(((i + 1) / tall) * 6);
      const y = i + 2 - tall;
      g.fillStyle(PALETTE.ink)
        .fillRect(x - 1, y, wide + 3, 1)
        .fillStyle(PALETTE.gold)
        .fillRect(x, y, wide + 1, 1);
      if (i > 1) {
        g.fillStyle(PAPER).fillRect(x + 1, y, wide - 1, 1);
      }
    }
  }
}
