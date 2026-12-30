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

/** How long it takes to come out of his mouth, and to go back in. */
const COMES_MS = 120;
const GOES_MS = 150;
/** How long the tail takes to go in once he has said it. */
const HUSH_MS = 110;
/** The least there is of it on the way. */
const BUD = 9;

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
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly root: Phaser.GameObjects.Container;
  private readonly line = new Linger();
  private spots: Layout | null = null;
  private set: Set | null = null;
  /** What it looks like, and still does on its way back in. */
  private shape = { width: 0, height: 0, mouth: 0 };
  /** How much of it is out of his mouth, from 0 to 1. */
  private readonly out = { share: 0 };
  /** And how much of its tail. That is there only while he talks, so it leaves without one. */
  private readonly tail = { share: 0 };
  /** What the picture was drawn for. */
  private drawn = "";
  private words = "";
  private aloud = false;

  constructor(scene: Phaser.Scene, trump: Trump) {
    this.scene = scene;
    this.trump = trump;
    this.paper = scene.add.graphics();
    this.text = scene.add.bitmapText(0, 0, "body", "").setTint(PALETTE.ink).setCenterAlign();
    this.root = scene.add
      .container(0, 0, [this.paper, this.text])
      .setDepth(DEPTH.shout - 1)
      .setVisible(false);
    fetchTranscripts();
  }

  place(spots: Layout): void {
    this.spots = spots;
    this.drawn = "";
  }

  /** Where it is, or null when there is nothing in it to read. */
  get bounds(): Rect | null {
    return this.set?.bounds ?? null;
  }

  /** Where a card never covers his words. On a phone that leaves his money and the bar in sight. */
  get clear(): Rect {
    const { width, height } = this.scene.scale;
    const { x, y, width: wide } = this.room;
    const upright = height > width;
    const { era } = this.spots!;
    const left = upright ? EDGE : x + wide + RIM * 2;
    // Its frame lies on the edge of the bar. That pixel spares some cards from scrolling.
    const top = upright ? era.y + era.height + RIM - 1 : EDGE;
    const foot = upright ? y - TAIL - RIM : height - EDGE;
    return { x: left, y: top, width: width - EDGE - left, height: Math.ceil(foot - top) };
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
    } else if (this.set) {
      this.set = null;
      this.words = "";
      this.drawn = "";
      this.go(calm);
    }
    document.body.dataset.says = this.words;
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

  private draw({ words, aloud }: Said, calm: boolean): void {
    const { chin } = this.trump;
    const drawn = `${words} ${aloud} ${chin.y}`;
    if (drawn === this.drawn) {
      return;
    }
    this.drawn = drawn;
    this.set = this.lay(words);
    const { bounds, text } = this.set;
    this.root.setPosition(bounds.x, bounds.y);
    this.text.setPosition(text.x, text.y);
    const { width, height } = bounds;
    this.shape = { width, height, mouth: Math.round(chin.x) - bounds.x };
    if (words !== this.words) {
      this.words = words;
      this.come(calm);
    } else if (aloud !== this.aloud) {
      this.move(this.tail, aloud ? 1 : 0, calm ? 0 : HUSH_MS, "Linear");
    }
    this.aloud = aloud;
    this.show();
  }

  /** Whatever was there before, even on its way back, makes way at once. */
  private come(calm: boolean): void {
    this.scene.tweens.killTweensOf(this.tail);
    this.tail.share = 1;
    this.out.share = 0;
    this.root.setVisible(true);
    this.move(this.out, 1, calm ? 0 : COMES_MS, "Quad.easeOut");
  }

  private go(calm: boolean): void {
    this.move(this.tail, 0, calm ? 0 : HUSH_MS, "Linear");
    this.move(this.out, 0, calm ? 0 : GOES_MS, "Quad.easeIn", () => this.root.setVisible(false));
  }

  private move(
    what: { share: number },
    share: number,
    duration: number,
    ease: string,
    onComplete?: () => void,
  ): void {
    const { scene } = this;
    scene.tweens.killTweensOf(what);
    if (duration === 0) {
      what.share = share;
      this.show();
      onComplete?.();
      return;
    }
    scene.tweens.add({
      targets: what,
      share,
      duration,
      ease,
      onUpdate: () => this.show(),
      onComplete,
    });
  }

  /** On its way it is a smaller bubble, drawn anew so that its edges stay sharp, and its words are on it only at its full size. */
  private show(): void {
    const { share } = this.out;
    const { width, height, mouth } = this.shape;
    const size = (most: number): number => Math.max(BUD, Math.round(most * share));
    const [wide, tall] = [size(width), size(height)];
    const x = Math.round((mouth * wide) / width);
    this.text.setVisible(wide === width && tall === height);
    this.paper.setX(mouth - x);
    this.outline(wide, tall, x);
  }

  /** `mouth` is where along it the tail goes. */
  private outline(width: number, height: number, mouth: number): void {
    const g = this.paper.clear();
    const { share } = this.tail;
    const rim = share > 0 ? PALETTE.gold : PALETTE.goldDark;
    const round = (color: number, by: number): void => {
      const [wide, tall] = [width - by * 2, height - by * 2];
      g.fillStyle(color)
        .fillRect(by + 2, by, wide - 4, tall)
        .fillRect(by, by + 2, wide, tall - 4)
        .fillRect(by + 1, by + 1, wide - 2, tall - 2);
    };
    round(PALETTE.ink, 0);
    round(rim, 1);
    round(PAPER, 2);
    const tall = DROP + 5;
    const x = mouth - 3;
    // It goes in at its foot, so its tip is the last of it.
    const left = Math.round(tall * share);
    for (let i = 0; left > 2 && i < left; i++) {
      const wide = Math.ceil(((i + 1) / tall) * 6);
      const y = i + 2 - left;
      g.fillStyle(PALETTE.ink)
        .fillRect(x - 1, y, wide + 3, 1)
        .fillStyle(rim)
        .fillRect(x, y, wide + 1, 1);
      if (i > 1) {
        g.fillStyle(PAPER).fillRect(x + 1, y, wide - 1, 1);
      }
    }
  }
}
