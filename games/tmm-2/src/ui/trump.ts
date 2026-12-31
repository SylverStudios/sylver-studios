import Phaser from "phaser";
import { Accordion } from "./accordion.ts";
import {
  DOZE_FRAMES,
  FOLDED_ARMS,
  FONT_SIZE,
  NAPS,
  napSheet,
  PALETTE,
  TALK_FRAMES,
  TRUMP_FRAMES,
} from "../art/art.ts";
import type { Nap } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import { overlap } from "../layout.ts";
import type { Rect } from "../layout.ts";
import type { Spot } from "./guide.ts";
import { Naps, noddingAt } from "./naps.ts";
import type { Doze } from "./naps.ts";

/** He is cut off at the waist, so he stands behind the ledge deep enough to hop. */
const SUNK = 12;
/** From the middle of him to the edge of his hand, and from the top of his picture to his hair. */
const HAND = 118;
const HAIR = 8;
/** How far into his hair a crown sinks. */
const BRIM = 20;
/** How much further than that they go when he hops or throws them. */
const HOP = { up: 20, out: 9 };
/** The widest his hands go while he talks and holds them near. */
const NEAR_REACH = 2;
/** With nothing to do, he finds something. */
const FIDGET = { least: 3500, most: 9000 };
/** How loud he has to be to open his mouth, and to open it wide. */
const MOUTH = { half: 0.3, wide: 0.7 };
/** A mouth that changes faster than this is only a flicker. */
const MOUTH_MS = 75;

/**
 * From the mark he stands on: how far his face reaches to each side and up, and his hands, wide and near.
 * Every pose is inside them.
 */
const FACE = { left: 57, right: 55, from: 254, to: 106 };
const HANDS = { up: 126, wide: 117, near: 86 };
/** And how far up his mouth is while he sleeps. */
const LAMP = 140;

/** One breath of his sleep. */
const BREATH_MS = 2800;
const START_MS = 750;
/** How far his head is to the right in the frames for a phone, and how long he takes to slump over there. */
const ASIDE = { by: 16, ms: 400 };
type Head = "chin-down" | "head-back";
const headOf = (nap: Nap): Head => (nap.endsWith("chin-down") ? "chin-down" : "head-back");
type Lean = readonly [right: number, down: number, tilt: number];
/** Where the top of his hair goes, and a crown with it, while he nods off and once he is asleep. */
const NODDED: Record<"wide" | "near", Partial<Record<Doze | Head, Lean>>> = {
  wide: {
    low: [-8, 2, -6],
    yawn: [-8, -3, -6],
    nod: [-10, 5, -8],
    dip: [2, 10, 0],
    start: [0, -2, 0],
    "chin-down": [-12, 15, -9],
    "head-back": [-11, -1, -5],
  },
  near: {
    droop: [16, 0, 0],
    low: [11, 2, -6],
    yawn: [11, -3, -6],
    nod: [11, 5, -8],
    dip: [18, 4, 0],
    start: [16, -2, 0],
    "chin-down": [15, 6, -9],
    "head-back": [11, -1, -5],
  },
};
/** How much lower his chin comes as he nods off and sleeps. */
const DROOPS = { near: 1, "head-back": 6, "chin-down": 12 };
/** How much lower his head is as he breathes out. */
const SINKS = { wide: 2, near: 1 };
/** From his mark to where his laced or crossed arms end, as they are drawn for a phone. */
const FOLDED = 63;
/** The frames in which he has them so. */
const HELD: ReadonlySet<Doze> = new Set(["nod", "dip", "asleep", "breath"]);
/** The Zs, rising from his hair. On a phone there is only room for them over his shoulder. */
const SNORES = {
  wide: [
    { x: 82, y: 196, scale: 1, tilt: -8 },
    { x: 94, y: 216, scale: 1.5, tilt: 8 },
    { x: 110, y: 244, scale: 2, tilt: -6 },
  ],
  near: [
    { x: 70, y: 244, scale: 1, tilt: 0 },
    { x: 55, y: 255, scale: 1, tilt: 0 },
    { x: 39, y: 259, scale: 1, tilt: 0 },
  ],
} as const;
/** How tall one is at its smallest. On a phone they stay under the row over his head. */
const Z = 16;
const RISE_MS = 700;
/** Where an arrow to wake him goes, from his mark: clear of his chin, and of his hands under it. */
const WAKE: Record<Nap, { right: number; up: number }> = {
  "A-chin-down": { right: 0, up: 91 },
  "A-head-back": { right: 0, up: 99 },
  "B-chin-down": { right: -32, up: 97 },
  "B-head-back": { right: 0, up: 110 },
  "C-chin-down": { right: 6, up: 91 },
  "C-head-back": { right: 6, up: 110 },
};
/** On a phone it goes under his arms, and needs this much there. Where there is less, the words stand beside him. */
const WAKE_NEAR = { under: 61, needs: 47, beside: { x: 19, up: 129 } };

const SHOULDER = { right: 78, up: 74 };

type Pose = keyof typeof TRUMP_FRAMES;
type Sheet = "trump" | "trump-near";

/**
 * How clicking excites him. Each click adds `click`, and it drains by a factor of e every `lasts` seconds, so
 * at a steady rate it settles, and fewer than six clicks a second settle below `cheers` however long they are
 * kept up. Six get there in about four seconds and ten in one. He goes on smiling until it is below `calms`,
 * or he would stop between one click and the next.
 */
const GIDDY = { click: 0.1326, lasts: 1, cheers: 0.85, calms: 0.65 };

/** The trust fund himself. Squashes from the waist, leans away from pokes and gets giddy with speed. */
export class Trump {
  /** 0 when bored, 1 when being clicked as fast as a person can click. */
  excitement = 0;
  private giddy = false;
  readonly zone: Phaser.GameObjects.Zone;
  private readonly sprite: Phaser.GameObjects.Sprite;
  /** Which of his pictures there is room for. */
  private sheet: Sheet = "trump";
  private posing: Pose = "idle";
  /** Stand in for the sprite while his hands are up. */
  private readonly body: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  /** Stands in for all of them while he nods off, sleeps and starts. */
  private readonly dozer: Phaser.GameObjects.Image;
  private readonly arms: Phaser.GameObjects.Image;
  private readonly naps = new Naps();
  private nap: Nap = NAPS[0];
  private drowsy = false;
  /** How much of the way over he has slumped, from 0 to 1. */
  private aside = 0;
  private readonly snores: ReadonlyArray<Phaser.GameObjects.BitmapText>;
  private snoreMs = 0;
  /** What is open to be read. A Z that would be half behind one is not there. */
  reading: ReadonlyArray<Rect> = [];
  private startMs = 0;
  /** Where his part of the screen begins, and where the news under him does. */
  private side = 0;
  private floor = 0;
  private readonly rays: Phaser.GameObjects.Graphics;
  private readonly halo: Phaser.GameObjects.Graphics;
  private readonly squash = new Spring(0, 520, 13);
  private readonly lean = new Spring(0, 340, 12);
  private readonly hop = new Spring(0, 460, 18);
  /** What he has on his head. */
  private readonly crown: Phaser.GameObjects.Image;
  /** The middle of him, and his mark on the floor. */
  private feet = { x: 0, y: 0 };
  /** Which side of him has room beside it: 1 is right, and -1 is left. */
  open: 1 | -1 = 1;
  /** How far below his mark he is, while he makes an entrance. */
  private readonly below = new Spring(0, 120, 11);
  private fidgetMs = FIDGET.least;
  private time = 0;
  private cheerMs = 0;
  private shoutMs = 0;
  private readonly accordion = new Accordion();
  private mouth = 0;
  private mouthMs = 0;

  constructor(scene: Phaser.Scene) {
    for (const sheet of ["trump", "trump-near"] satisfies Array<Sheet>) {
      for (const [pose, { frames, fps, repeat }] of Object.entries(TRUMP_FRAMES)) {
        scene.anims.create({
          key: `${sheet}-${pose}`,
          frames: scene.anims.generateFrameNumbers(sheet, { frames }),
          frameRate: fps,
          repeat,
        });
      }
    }
    this.rays = scene.add.graphics().setDepth(DEPTH.rays);
    this.halo = scene.add.graphics().setDepth(DEPTH.rays);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      this.rays
        .fillStyle(PALETTE.rays, 1)
        .fillTriangle(
          0,
          0,
          Math.cos(angle) * 420,
          Math.sin(angle) * 420,
          Math.cos(angle + 0.26) * 420,
          Math.sin(angle + 0.26) * 420,
        );
    }
    for (let i = 5; i > 0; i--) {
      this.halo.fillStyle(PALETTE.gold, 0.09).fillCircle(0, 0, i * 20);
    }
    this.sprite = scene.add.sprite(0, 0, "trump").setOrigin(0.5, 1);
    this.body = scene.add.image(0, 0, "trump-talk").setOrigin(0.5, 1).setVisible(false);
    this.head = scene.add.image(0, 0, "trump-talk").setOrigin(0.5, 1).setVisible(false);
    this.dozer = scene.add
      .image(0, 0, napSheet(this.nap, false))
      .setOrigin(0.5, 1)
      .setVisible(false);
    this.arms = scene.add.image(0, 0, napSheet(this.nap, true)).setOrigin(0.5, 1).setVisible(false);
    this.snores = SNORES.wide.map(() =>
      scene.add
        .bitmapText(0, 0, "title", "Z", FONT_SIZE.title)
        .setOrigin(0.5)
        .setDepth(DEPTH.sleep)
        .setVisible(false),
    );
    for (const part of [this.sprite, this.body, this.head, this.dozer, this.arms]) {
      part.setDepth(DEPTH.trumpInFront);
    }
    this.crown = scene.add.image(0, 0, "trump").setVisible(false);
    this.crown.setDepth(DEPTH.counter + 0.5);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.pose("idle");
  }

  get handPoint(): Point {
    return { x: this.feet.x, y: this.feet.y - this.sprite.height * 0.6 };
  }

  /** Everywhere his hands go, hopping and all, so that nothing is ever put there. */
  get reach(): Rect {
    const { x, y, width, height } = this.grasp;
    return { x: x - HOP.out, y: y - HOP.up, width: width + HOP.out * 2, height };
  }

  /** The knot of his tie. */
  get chest(): Point {
    return { x: this.feet.x, y: this.feet.y - this.sprite.height * 0.47 };
  }

  /** On his tie, right under his chin and between his hands. */
  get tie(): Point {
    return { x: this.feet.x, y: this.feet.y - FACE.to };
  }

  /** Right under the lowest his chin goes, which is lower from when he starts to nod. */
  get chin(): Point {
    const { x, y } = this.tie;
    return { x, y: y + (this.drowsy ? DROOPS[this.near ? "near" : headOf(this.nap)] : 0) };
  }

  /** His face, and his hands, which nothing may cover. */
  get face(): Rect {
    const { x, y } = this.feet;
    return {
      x: x - FACE.left,
      y: y - FACE.from,
      width: FACE.left + FACE.right,
      height: FACE.from - FACE.to,
    };
  }

  get grasp(): Rect {
    const { x, y } = this.feet;
    const reach = this.near ? HANDS.near : HANDS.wide;
    return { x: x - reach, y: y - HANDS.up, width: reach * 2, height: HANDS.up };
  }

  /** The middle of the light on him while he sleeps: his mouth, whichever way his head has gone. */
  get lamp(): Point {
    return { x: this.feet.x, y: this.feet.y - LAMP };
  }

  /** Where to point to have him woken, clear of his face, his hands and the news at `floor`, and of his words where he has some. */
  wakeSpot(floor: number, speaks: boolean): Spot {
    if (speaks) {
      return this.shoulder;
    }
    const { x, y } = this.feet;
    if (!this.near) {
      const { right, up } = WAKE[this.nap];
      return { x: x + right, y: y - up, way: "up" };
    }
    const { under, needs } = WAKE_NEAR;
    return y - under + needs <= floor && !this.folded
      ? { x, y: y - under, way: "up" }
      : this.shoulder;
  }

  /** Beside his chin, for a few words that stand alone. */
  get shoulder(): Spot {
    const { x, y } = this.feet;
    const { beside } = WAKE_NEAR;
    return this.near
      ? { x: this.side + beside.x, y: y - beside.up, way: "up", alone: true }
      : { x: x + SHOULDER.right, y: y - SHOULDER.up, way: "up", alone: true };
  }

  /** The top of his hair, where a crown goes. */
  get hair(): Point {
    return { x: this.feet.x, y: this.feet.y - this.sprite.height + HAIR };
  }

  /** Puts something on his head, or takes it off. */
  wear(art: string | null): void {
    this.crown.setVisible(art !== null);
    if (art !== null && this.crown.texture.key !== art) {
      this.crown.setTexture(art);
      const { height } = this.crown;
      this.crown.setOrigin(0.5, (this.sprite.height - HAIR - BRIM + height) / height);
    }
  }

  /** Comes up from under the counter like a man on a stage lift. */
  enter(calm: boolean): void {
    if (!calm) {
      this.below.value = this.sprite.height * 0.9;
    }
    this.cheer(1600);
  }

  /** Whether he holds his hands in front of him, for want of room. */
  private get near(): boolean {
    return this.sheet === "trump-near";
  }

  /** Whether he sleeps with his hands laced or his arms crossed, and not hanging down. */
  private get folded(): boolean {
    return !this.nap.startsWith("A");
  }

  /** A shrug, a sway, a word to nobody. */
  private fidget(): void {
    const mood = Math.random();
    if (mood < 0.4) {
      this.lean.kick(Math.random() < 0.5 ? 0.9 : -0.9);
    } else if (mood < 0.75) {
      this.squash.kick(-1.6);
      this.pose("grab", true);
    } else {
      this.hop.kick(-110);
      this.squash.kick(1.6);
    }
  }

  /** He is never drawn smaller. Where there is no room for his hands, he holds them nearer. */
  place(rect: Rect): void {
    const right = rect.x + rect.width;
    const tall = this.sprite.height;
    this.feet = {
      x: Math.round(
        rect.x === 0
          ? Math.max(rect.width / 2, this.sprite.width * 0.45)
          : Math.max(rect.x + rect.width / 2, right - HAND),
      ),
      y: Math.max(rect.y + rect.height + SUNK, rect.y + tall - HAIR),
    };
    this.open = rect.x > 0 ? 1 : -1;
    this.side = rect.x;
    this.floor = rect.y + rect.height;
    const sheet = rect.x > 0 && rect.width < HAND * 2 ? "trump-near" : "trump";
    if (sheet !== this.sheet) {
      this.sheet = sheet;
      this.pose(this.posing);
    }
    this.zone.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    for (const light of [this.rays, this.halo]) {
      light.setPosition(this.handPoint.x, this.handPoint.y);
    }
  }

  /** Somebody has pressed him awake. */
  wake(calm: boolean): void {
    this.startMs = START_MS;
    if (!calm) {
      this.hop.kick(-260);
      this.squash.kick(4);
    }
  }

  poke(x: number): void {
    this.excitement = Math.min(1, this.excitement + GIDDY.click);
    this.giddy ||= this.excitement >= GIDDY.cheers;
    this.squash.kick(-2.4 - this.excitement * 1.2);
    this.lean.kick(x < this.feet.x ? 1.5 : -1.5);
    if (!this.giddy && this.cheerMs <= 0 && this.shoutMs <= 0) {
      this.pose("grab", true);
    }
  }

  /** Bellows with his mouth wide open. */
  shout(ms: number): void {
    this.shoutMs = ms;
    this.hop.kick(-200);
    this.squash.kick(-5);
    this.pose("grab", true);
  }

  cheer(ms: number): void {
    this.cheerMs = Math.max(this.cheerMs, ms);
    this.hop.kick(-300);
    this.squash.kick(4);
  }

  /** `voice` is how loud he is talking, or null when he is not. `left` is how many seconds he will still be awake. */
  update(deltaMs: number, calm: boolean, voice: number | null, left: number): void {
    this.time += deltaMs;
    const calmer = this.excitement * Math.exp(-deltaMs / 1000 / GIDDY.lasts);
    this.excitement = calmer < 0.02 ? 0 : calmer;
    this.giddy &&= this.excitement >= GIDDY.calms;
    this.cheerMs = Math.max(0, this.cheerMs - deltaMs);
    this.shoutMs = Math.max(0, this.shoutMs - deltaMs);
    if (this.shoutMs > 0) {
      if (this.posing !== "grab") {
        this.pose("grab");
      }
    } else if (this.cheerMs > 0 || this.giddy) {
      this.pose("cheer");
    } else if (this.posing !== "grab" || !this.sprite.anims.isPlaying) {
      this.pose("idle");
    }
    this.startMs = Math.max(0, this.startMs - deltaMs);
    if ((noddingAt(left) !== null) !== this.drowsy) {
      this.drowsy = !this.drowsy;
      this.nap = this.drowsy ? this.naps.next() : this.nap;
    }
    const acting = this.cheerMs + this.shoutMs > 0 || voice !== null;
    const doze = this.dozing(left, calm, acting);
    const busy = this.excitement > 0 || acting || doze !== null;
    this.fidgetMs -= deltaMs;
    if (busy || this.fidgetMs <= 0) {
      if (!busy && !calm) {
        this.fidget();
      }
      this.fidgetMs = FIDGET.least + Math.random() * (FIDGET.most - FIDGET.least);
    }
    const breath = Math.sin(this.time * 0.0032) * 0.012;
    const squash = Phaser.Math.Clamp(this.squash.update(deltaMs) + breath, -0.3, 0.3);
    const lift = Math.min(0, this.hop.update(deltaMs));
    const y = this.feet.y + lift + Math.max(0, this.below.update(deltaMs));
    const tilt = this.lean.update(deltaMs) * 0.5;
    for (const part of [this.sprite, this.body, this.head, this.dozer, this.arms, this.crown]) {
      part
        .setPosition(this.feet.x, y)
        .setScale(1 - squash * 0.8, 1 + squash)
        .setRotation(tilt);
    }
    this.gesture(deltaMs, calm, doze === null ? voice : null);
    this.slump(deltaMs, calm, doze);
    this.nod(doze);
    this.snore(deltaMs, calm, left <= 0);
    const glow = Math.max(this.excitement, this.cheerMs > 0 ? 0.8 : 0);
    this.rays.rotation += calm ? 0 : (deltaMs / 1000) * (0.1 + glow * 1.4);
    this.rays.setAlpha(0.22 + glow * 0.4).setVisible(left > 0);
    // Asleep, it is all the light there is, and it keeps still.
    const [bright, wide] = left > 0 ? [0.5 + glow * 0.5, 1.5 + glow * 0.5] : [1, 1.9];
    this.halo.setAlpha(bright).setScale(wide);
  }

  /** What he looks like on his way to sleep, asleep, and torn out of it. Null while he is wide awake. */
  private dozing(left: number, calm: boolean, acting: boolean): Doze | null {
    if (this.startMs > 0) {
      return "start";
    }
    if (left <= 0) {
      return !calm && this.time % BREATH_MS > BREATH_MS / 2 ? "breath" : "asleep";
    }
    return acting ? null : noddingAt(left);
  }

  /** On a phone he slumps to one side, and sits up again as he starts. */
  private slump(deltaMs: number, calm: boolean, doze: Doze | null): void {
    const to = Number(this.near && doze !== null && doze !== "start");
    const most = calm || doze === null ? 1 : deltaMs / ASIDE.ms;
    this.aside += Phaser.Math.Clamp(to - this.aside, -most, most);
  }

  private nod(doze: Doze | null): void {
    this.dozer.setVisible(doze !== null);
    const held = doze !== null && this.near && this.folded && HELD.has(doze);
    this.arms.setVisible(held);
    if (held) {
      this.arms.setTexture(napSheet(this.nap, true), FOLDED_ARMS);
    }
    if (doze === null) {
      return;
    }
    for (const part of [this.sprite, this.body, this.head]) {
      part.setVisible(false);
    }
    const upright = this.near ? Math.round(ASIDE.by * (1 - this.aside)) : 0;
    this.dozer.setTexture(napSheet(this.nap, this.near), DOZE_FRAMES.indexOf(doze));
    this.dozer.x -= upright;
    this.arms.x -= upright;
    this.arms.y += this.floor - this.feet.y + FOLDED;
    const size = this.near ? "near" : "wide";
    const sleeping = doze === "asleep" || doze === "breath";
    const [right, down, tilt] = NODDED[size][sleeping ? headOf(this.nap) : doze] ?? [0, 0, 0];
    const sunk = doze === "breath" ? SINKS[size] : 0;
    const angle = Phaser.Math.DegToRad(tilt);
    const tall = this.sprite.height - HAIR;
    this.crown
      .setPosition(
        this.crown.x + right - upright - tall * Math.sin(angle),
        this.crown.y + down + sunk - tall * (1 - Math.cos(angle)),
      )
      .setRotation(this.crown.rotation + angle);
  }

  /** One Z after another, and then all over again. With less motion they are simply there. */
  private snore(deltaMs: number, calm: boolean, asleep: boolean): void {
    this.snoreMs = asleep ? this.snoreMs + deltaMs : 0;
    const spots = SNORES[this.near ? "near" : "wide"];
    const beat = Math.floor(this.snoreMs / RISE_MS) % (spots.length + 2);
    this.snores.forEach((letter, i) => {
      const { x, y, scale, tilt } = spots[i]!;
      letter
        .setScale(scale)
        .setAngle(tilt)
        .setPosition(
          this.feet.x + x,
          Math.max(this.feet.y - y, this.near ? this.zone.y + Z / 2 : 0),
        );
      const shows = asleep && (calm || beat > i);
      letter.setVisible(shows && !this.reading.some((each) => overlap(each, letter.getBounds())));
    });
  }

  /** Puts his hands up while he talks, under whatever face he is making. */
  private gesture(deltaMs: number, calm: boolean, voice: number | null): void {
    const reach = this.accordion.update(deltaMs, voice !== null, calm);
    this.sprite.setVisible(reach === null);
    this.body.setVisible(reach !== null);
    this.head.setVisible(reach !== null);
    this.mouthMs -= deltaMs;
    if (this.mouthMs <= 0) {
      const loud = voice ?? 0;
      const mouth = Number(loud > MOUTH.half) + Number(loud > MOUTH.wide);
      this.mouthMs = mouth === this.mouth ? 0 : MOUTH_MS;
      this.mouth = mouth;
    }
    if (reach === null) {
      return;
    }
    const reacting = this.posing !== "idle";
    this.body.setTexture("trump-talk", this.near ? Math.min(reach, NEAR_REACH) : reach);
    this.head.setTexture(
      "trump-talk",
      reacting
        ? TALK_FRAMES.heads + Number(this.sprite.frame.name)
        : TALK_FRAMES.mouths[this.mouth],
    );
  }

  private pose(pose: Pose, restart = false): void {
    this.posing = pose;
    this.sprite.play(`${this.sheet}-${pose}`, !restart);
  }
}
