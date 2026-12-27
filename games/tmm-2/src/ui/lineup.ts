import type Phaser from "phaser";
import { PALETTE, PERSON_FRAMES, personSheet } from "../art/art.ts";
import { chair, PHOTO, photograph, silhouette } from "../art/cronies.ts";
import { counterKey, FIRST_LOOK, lipKey } from "../art/looks.ts";
import type { AudioDirector } from "../audio/director.ts";
import { PRONOUNS, saving, TIPS } from "../content/tips.ts";
import {
  around,
  canGo,
  chanceFor,
  CHAIRS,
  leavingOf,
  PEOPLE,
  person,
  stayOf,
} from "../economy/cronies.ts";
import {
  applicants,
  canAfford,
  cronyOf,
  hire,
  needsChair,
  personPrice,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  worth,
} from "../economy/economy.ts";
import { isHeld } from "../economy/mechanics.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { factor, roughMoney, tightMoney } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import type { Tips } from "./tips.ts";

/** How much of the counter shows under them. */
const DESK = 8;
/** From here on down the counter hides them, whichever way they lean. On a phone he is right under it. */
const HIDES = 3;
/** People are cut off at the waist, so they stand this deep behind the counter. */
const SUNK = 9;
/** Those at the back stand on a step this high, so that a chin clears the hair in front of it. */
const RAISED = 32;
/** How tall their pictures are. */
const PERSON = 72;
/** The least a finger can press, in pixels of the real screen. */
const THUMB = 44;
/** Nobody gets more room than this. */
const PLACE = 70;
/** The chairs, whoever is at the door, and whoever comes next. */
const FRONT = CHAIRS + 2;
/** Somebody who is not ready to go has to be pressed twice, this soon after the first. */
const SURE_MS = 3000;
/** Under those who can be fired: dark, and filling with red the nearer they are to their chance. */
const TAG = { dark: 0x2e_1c_22, ripe: 0xa0_1a_26, tall: 31 };
/** From the counter up, a head and shoulders. */
const TALL = 54;
/** How many photographs hang here, with people at the back and without. RECEIPTS has the others. */
const HUNG = { crowded: 3, roomy: 4, crowdedWidth: 36, width: 44 };
/** They hold something out to the side, so they stand behind whoever is next to them. */
const REACHES: ReadonlySet<string> = new Set([
  "elon-musk",
  "fred-trump",
  "ivana-trump",
  "mike-lindell",
  "omarosa",
  "sidney-powell",
]);
/** Arms go up in a panic, so whoever can be fired stands behind the faces on either side. */
const PANICS = 0.015;
/** Merchandise lies along the near edge of the table here, where the photographs hang elsewhere. So a photograph stands at the end of the row for a moment, and then goes into RECEIPTS. */
const NO_WALL: ReadonlySet<EraId> = new Set(["exile"]);
/** As long as what the screen says about them. */
const GLIMPSE_MS = 7000;
const RED = 0xc8_14_22;
const ALARM = 0xff_2a_1a;
/** The red button: how much bigger it gets by the end, and how many seconds before that it goes wild. */
const BUTTON = { grows: 0.4, wild: 10, height: 32 };
/** The seconds left are printed in here, on the corner of the button. */
const BADGE = 8;
/** Everybody does their job, and says what it brought, this often. */
const WORK_MS = 4000;
/** How fast somebody gets to a new place. */
const STEP_MS = 110;
/** How long the line takes to move up by one, and how hard whoever gets to the door comes down there. */
const MOVE_UP = { ms: 480, bob: 3, lands: 110 };
/** When things happen on the way to the door, as shares of it: the question goes, the person shows, and the price opens. */
const ON_THE_WAY = { question: [0, 0.35], person: [0.15, 0.85], price: [0.65, 1] } as const;
/** Whoever has waited in vain ducks behind the counter, and the line moves up once their face is out of the way. */
const DUCK = { ms: 320, clear: 240 };
/** Bars come down on whoever goes to jail. */
const CELL = { bars: 7, width: 64, height: 62 };
/** A photograph goes up once whoever is on it has left. */
const GONE_MS = { fired: 2100, left: 1700, jail: 2700, sink: 1700 };

/** The chairs, by which crony is in them. */
type Taken = ReadonlyArray<string | null>;

type Look = "hidden" | "next" | "offered" | "working" | "chance" | "gone";

interface Crony {
  id: string;
  look: Look | null;
  /** Where they belong, how wide that is, and where they are on their way there. */
  x: number;
  base: number;
  width: number;
  depth: number;
  at: Point | null;
  front: boolean;
  /** The photograph waits this long for whoever is on it to be out of the way. */
  hiddenMs: number;
  /** How much longer it stays, where there is no wall for it. */
  glimpseMs: number;
  workMs: number;
  /** They wait at the door until whoever had their chair has left it. */
  lateMs: number;
  /** On the way to the door, or into the place behind it: how long until they set off, and how long they have been going. */
  coming: { wait: number; ms: number } | null;
  hop: Spring;
  shake: Spring;
  sprite: Phaser.GameObjects.Sprite;
  shape: Phaser.GameObjects.Image;
  question: Phaser.GameObjects.BitmapText;
  alarm: Phaser.GameObjects.Rectangle;
  sweat: Phaser.GameObjects.Particles.ParticleEmitter;
  photo: Phaser.GameObjects.Container;
  stamp: Phaser.GameObjects.Rectangle;
  word: Phaser.GameObjects.BitmapText;
  strings: Phaser.GameObjects.Graphics;
  tag: Phaser.GameObjects.Container;
  plate: Phaser.GameObjects.Rectangle;
  /** How far along they are, on the plate. */
  fill: Phaser.GameObjects.Rectangle;
  title: Phaser.GameObjects.BitmapText;
  detail: Phaser.GameObjects.BitmapText;
  ring: Phaser.GameObjects.Rectangle;
  badge: Phaser.GameObjects.Arc;
  count: Phaser.GameObjects.BitmapText;
  earns: Phaser.GameObjects.BitmapText;
  zone: Phaser.GameObjects.Zone;
}

interface Actions {
  /** False when the check bounced. `instead` is fired to make room. */
  hire: (id: string, instead?: string) => boolean;
  fire: (id: string) => void;
  /** Whoever is at the door has been asked to wait. */
  ask: () => void;
  /** Whether to keep still. Whoever leaves by themselves then fades away where they stand. */
  calm: () => boolean;
  /** A photograph has just gone up. */
  hung: (at: Point, fired: boolean) => void;
}

/** How far something is that starts and ends at these shares of the way. */
const between = (share: number, [from, to]: readonly [number, number]): number =>
  Math.min(1, Math.max(0, (share - from) / (to - from)));

/** The share of the time that has gone, for somebody who is coming. */
const covered = (coming: Crony["coming"]): number => (coming ? coming.ms / MOVE_UP.ms : 1);

/** How much of the way is left then: off gently, and in gently. */
const ahead = (share: number): number => 1 - share * share * (3 - 2 * share);

/** What it says on somebody's tag, under the price. */
function brings(id: string): string {
  const def = person(id);
  const { job } = def;
  switch (job.kind) {
    case "withdraw":
      return "CLICKS\nFOR YOU";
    case "cuts":
      return `PRICES\n-${saving(job.times)}`;
    case "boost":
      return `${job.target === "click" ? "CLICKS" : "INCOME"}\n${factor(job.times)}`;
    default:
      return `${job.label}\n${factor(strengthOf(def))}`;
  }
}

/**
 * His cronies behind the counter, who are also the buttons. A gold tag hires somebody. Whoever sits in a
 * chair can be fired: for a little at two presses, or for much more at one, once their button is red.
 * While every chair is taken, a gold tag asks instead of whom. A dark shape is whoever comes next, and
 * a photograph is somebody who has gone. Whoever has nothing to press explains themselves.
 */
export class Lineup {
  onWithdraw: ((at: Point) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly actions: Actions;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly lip: Phaser.GameObjects.TileSprite;
  /** What those at the back stand on. */
  private readonly step: Phaser.GameObjects.TileSprite;
  private cronies: ReadonlyArray<Crony> = [];
  private state: GameState;
  private spot: { rect: Rect; from: number } | null = null;
  private book: Point = { x: 0, y: 0 };
  private top = 0;
  private time = 0;
  /** Who stood where the last time everybody was given a place. */
  private arranged = "";
  /** The middle of the place at the door, and of the one behind it. */
  private line = { door: 0, behind: 0 };
  private taken: Taken = Array<null>(CHAIRS).fill(null);
  private readonly chairs: ReadonlyArray<Phaser.GameObjects.Image>;
  private readonly lights: ReadonlyArray<Phaser.GameObjects.Rectangle>;
  /** Whoever is at the door, while he makes up his mind whose chair they get. */
  private choosing: string | null = null;
  private readonly asks: Phaser.GameObjects.Container;
  /** Whoever has been pressed once, and until when that counts. */
  private armed: { id: string; until: number } | null = null;
  /** Whoever has heard the line and is about to fly. */
  private readonly condemned = new Map<string, Phaser.GameObjects.Sprite>();
  /** Whoever is in the air. */
  private flying: Phaser.GameObjects.Sprite | null = null;

  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    tips: Tips,
    state: GameState,
    actions: Actions,
  ) {
    this.scene = scene;
    this.audio = audio;
    this.tips = tips;
    this.state = state;
    this.actions = actions;
    const strip = (height: number, texture: string) =>
      scene.add.tileSprite(0, 0, 10, height, texture).setOrigin(0).setDepth(DEPTH.counter);
    this.counter = strip(DESK, counterKey(FIRST_LOOK));
    this.lip = strip(7, lipKey(FIRST_LOOK));
    this.step = strip(TALL / 2, counterKey(FIRST_LOOK))
      .setDepth(DEPTH.cronies + 0.25)
      .setTint(0x9a_84_84);
    this.chairs = this.taken.map(() =>
      scene.add
        .image(0, 0, chair(scene))
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.cronies + 0.265),
    );
    this.lights = this.taken.map(() =>
      scene.add
        .rectangle(0, 0, 10, TALL + 6, PALETTE.gold)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.cronies + 0.26)
        .setVisible(false),
    );
    const words = scene.add
      .bitmapText(0, 0, "label", "INSTEAD OF WHOM?")
      .setOrigin(0.5)
      .setTint(PALETTE.gold);
    this.asks = scene.add
      .container(0, 0, [
        scene.add
          .rectangle(0, 0, words.width + 12, 17, PALETTE.velvet)
          .setStrokeStyle(2, PALETTE.gold),
        words,
      ])
      .setDepth(DEPTH.words + 1)
      .setVisible(false);
    scene.input.on("pointerdown", ({ worldX, worldY }: Phaser.Input.Pointer) => {
      const onSomebody = this.cronies.some(
        ({ zone, width, look }) =>
          width > 0 && look !== "next" && zone.getBounds().contains(worldX, worldY),
      );
      if (!onSomebody) {
        this.callOff();
      }
    });
    this.createAnimations();
  }

  /** Everywhere that one of them or a chair may be, those at the back included. */
  get crowd(): Rect {
    const { rect, from } = this.spot ?? { rect: { x: 0, y: 0, width: 0, height: 0 }, from: 0 };
    const y = this.top + SUNK - RAISED - PERSON;
    return { x: from, y, width: rect.x + rect.width - from, height: rect.y + rect.height - y };
  }

  /** Nobody makes way after all. False if he was not choosing. */
  callOff(): boolean {
    const was = this.choosing !== null;
    this.choosing = null;
    this.armed = null;
    this.asks.setVisible(false);
    return was;
  }

  dress(id: EraId): void {
    this.counter.setTexture(counterKey(id));
    this.lip.setTexture(lipKey(id));
    this.step.setTexture(counterKey(id));
  }

  /** `book` is where RECEIPTS is opened. */
  place(rect: Rect, from: number, book: Point): void {
    this.spot = { rect, from };
    this.book = book;
    this.top = rect.y + rect.height - DESK;
    this.counter.setPosition(rect.x, this.top).setSize(rect.width, DESK);
    this.lip.setPosition(rect.x, this.top - 3).setSize(rect.width, 7);
    this.arranged = "";
    for (const crony of this.cronies) {
      crony.at = null;
    }
    this.show(this.state);
  }

  show(state: GameState): void {
    this.state = state;
    this.fill();
    const { offered, next } = applicants(state);
    let ducked = false;
    for (const crony of this.cronies) {
      const { id } = crony;
      const place = standing(state, id);
      const look =
        place !== "available"
          ? place
          : id === offered?.id
            ? "offered"
            : id === next?.id
              ? "next"
              : "hidden";
      if (look !== crony.look) {
        const known = crony.look !== null;
        if (crony.look === "offered" && (look === "hidden" || look === "next")) {
          this.stepBack(crony);
          ducked = true;
        }
        const movesUp = look === "offered" && crony.look === "next";
        const joins = look === "next" && known;
        crony.coming = movesUp || joins ? { wait: 0, ms: 0 } : null;
        if (joins) {
          crony.at = null;
        }
        crony.glimpseMs = look === "gone" && known ? GLIMPSE_MS : 0;
        crony.look = look;
        this.dressUp(crony);
      }
    }
    if (ducked) {
      this.holdLine(DUCK.clear);
    }
    if (this.choosing !== null && (this.choosing !== offered?.id || isHeld(state))) {
      this.callOff();
    }
    this.arrange();
    for (const crony of this.cronies) {
      this.print(crony);
    }
  }

  /** Whoever is coming sets off this much later. */
  private holdLine(ms: number): void {
    for (const { coming } of this.cronies) {
      if (coming) {
        coming.wait = ms;
      }
    }
  }

  /** Everybody who can turn up in this era. */
  private fill(): void {
    const wanted = around(this.state.era);
    if (wanted.map(({ id }) => id).join() === this.cronies.map(({ id }) => id).join()) {
      return;
    }
    for (const crony of this.cronies) {
      for (const part of [
        crony.sprite,
        crony.shape,
        crony.question,
        crony.alarm,
        crony.sweat,
        crony.photo,
        crony.strings,
        crony.tag,
        crony.earns,
        crony.zone,
      ]) {
        this.scene.tweens.killTweensOf(part);
        part.destroy();
      }
    }
    this.cronies = wanted.map(({ id }, i) => this.create(id, i));
    this.arranged = "";
  }

  /** Everybody keeps the chair they have. Whoever stands without one, from an old save, gets the next that is free, or at once if it is time to fire them. */
  private sit(): Taken {
    const { working } = this.state;
    const sitting = working.filter((id) => canGo(person(id), this.state.era));
    const taken = this.taken.map((id) => (id !== null && sitting.includes(id) ? id : null));
    const ready = (id: string): boolean => standing(this.state, id) === "chance";
    const without = sitting.filter((id) => !taken.includes(id));
    for (const id of without.toSorted((a, b) => Number(ready(b)) - Number(ready(a)))) {
      const free = taken.indexOf(null);
      const at = free >= 0 || !ready(id) ? free : taken.findIndex((each) => !ready(each!));
      if (at >= 0) {
        taken[at] = id;
      }
    }
    return taken;
  }

  /**
   * Gives everybody a place. The chairs are in front, whether or not there is somebody in them, and
   * then whoever is at the door and whoever comes next. Those who can never be fired stand behind.
   */
  private arrange(): void {
    const { working, gone } = this.state;
    const key = [...working, ...this.cronies.map(({ look }) => look), gone.length].join();
    if (!this.spot || key === this.arranged) {
      return;
    }
    this.arranged = key;
    const { rect, from } = this.spot;
    const zoom = this.scene.scale.zoom;
    const room = rect.x + rect.width - from;
    const those = (ids: ReadonlyArray<string>, look: Look): Array<Crony> =>
      ids.flatMap((id) => this.cronies.find((each) => each.id === id && each.look === look) ?? []);
    const all = this.cronies.map(({ id }) => id);
    this.taken = this.sit();
    const sitters = this.taken.map((id) => this.cronies.find((each) => each.id === id) ?? null);
    const last = [...those(all, "offered"), ...those(all, "next")];
    const photos = those(gone.map(({ id }) => id).toReversed(), "gone");
    const wall = !NO_WALL.has(this.state.era);
    const glimpsed = wall ? [] : photos.filter(({ glimpseMs }) => glimpseMs > 0).slice(0, 1);
    const front = [...sitters, ...last, ...glimpsed];
    const behind = working.flatMap((id) =>
      this.taken.includes(id) ? [] : (this.cronies.find((each) => each.id === id) ?? []),
    );
    // The chairs never move, whoever comes and goes at the door.
    const width = Math.min(PLACE, room / Math.max(FRONT, front.length));
    const gaps: Array<number> = [];
    let left = from + (room - width * Math.max(FRONT, front.length)) / 2;
    this.line = { door: left + width * (CHAIRS + 0.5), behind: left + width * (CHAIRS + 1.5) };
    front.forEach((crony, i) => {
      const x = left + width / 2;
      if (crony) {
        this.put(crony, x, width, true);
      }
      this.chairs[i]?.setPosition(Math.round(x), this.top + 2);
      this.lights[i]?.setPosition(Math.round(x), this.top).setSize(width - 2, TALL + 6);
      left += width;
      gaps.push(left);
    });
    const [firstChair, lastChair] = [this.chairs[0]!, this.chairs.at(-1)!];
    this.asks.setPosition(Math.round((firstChair.x + lastChair.x) / 2), this.top - TALL - 16);
    // They look out between those in front. Only an old save has more of them than that.
    const between = gaps.slice(0, -1);
    const through =
      behind.length > between.length
        ? behind.map((_, i) => from + (room / behind.length) * (i + 0.5))
        : between.slice(between.length - behind.length);
    behind.forEach((crony, i) => this.put(crony, through[i]!, width, false));
    this.step.setPosition(from, this.top - this.step.height).setSize(room, this.step.height);
    this.step.setVisible(behind.length > 0);
    const edge = behind.length > 0 ? through[0]! - Math.min(width / 2, 16) : rect.x + rect.width;
    const [most, roomy] =
      behind.length > 0 ? [HUNG.crowded, HUNG.crowdedWidth] : [HUNG.roomy, HUNG.width];
    const hung = wall ? photos.slice(0, most) : [];
    /** Room for the longest word on any of them. */
    const least = () => Math.max(THUMB / zoom, ...hung.map(({ stamp }) => stamp.width + 2));
    while (hung.length > 0 && hung.length * least() > edge - from) {
      hung.pop();
    }
    const each = Math.max(least(), Math.min(roomy, (edge - from) / Math.max(1, hung.length)));
    hung.toReversed().forEach((crony, i) => this.put(crony, from + each * (i + 0.5), each, false));
    for (const crony of this.cronies) {
      const shown = front.includes(crony) || behind.includes(crony) || hung.includes(crony);
      if (!shown) {
        crony.width = 0;
        crony.zone.setSize(0, 0);
      }
    }
  }

  private put(crony: Crony, x: number, width: number, front: boolean): void {
    const { zoom } = this.scene.scale;
    const high = front ? TALL : Math.max(34, THUMB / zoom);
    crony.x = Math.round(x);
    crony.base = this.top + SUNK - (front ? 0 : RAISED);
    crony.width = width;
    crony.front = front;
    crony.zone
      .setPosition(x - width / 2, this.top - (front ? TALL : TALL + high))
      .setSize(width, high);
    const depth =
      DEPTH.cronies +
      (front ? 0.3 : 0) +
      this.cronies.indexOf(crony) / 10_000 -
      (REACHES.has(crony.id) ? 0.01 : 0) -
      (crony.look === "chance" ? PANICS : 0);
    crony.depth = depth;
    crony.sprite.setDepth(depth);
    crony.shape.setDepth(depth - 0.00003);
    crony.question.setDepth(depth + 0.00005);
    crony.photo.setDepth(DEPTH.cronies + (front ? 0.36 : 0.1));
    crony.alarm.setDepth(DEPTH.cronies + (front ? 0.27 : -0.1));
  }

  /** What somebody wears for what they are now. */
  private dressUp(crony: Crony): void {
    const { look, sprite, id } = crony;
    const inside = look === "offered" || look === "working" || look === "chance";
    const red = look === "chance";
    const tagged =
      red || look === "offered" || (look === "working" && canGo(person(id), this.state.era));
    sprite.stop().setFrame(PERSON_FRAMES.stand).clearTint().setVisible(inside);
    const dark = look === "next" || (look === "offered" && crony.coming !== null);
    crony.shape.setVisible(dark);
    crony.question.setVisible(dark);
    this.reveal(crony);
    crony.photo.setVisible(false);
    crony.tag.setVisible(tagged).setAngle(0);
    // The red button grows over the news and the shop, and what it pays has to stay in sight.
    crony.tag.setDepth(red ? DEPTH.shop + 1 : DEPTH.hud);
    crony.strings.setVisible(look === "offered");
    crony.plate.setStrokeStyle(1, red ? PALETTE.gold : PALETTE.ink);
    crony.title.setTint(PALETTE.crimson);
    for (const part of [crony.ring, crony.badge, crony.count, crony.alarm]) {
      part.setVisible(red);
    }
    crony.earns.setVisible(false);
    if (tagged) {
      crony.zone.setInteractive({ useHandCursor: true });
    } else {
      crony.zone.disableInteractive();
    }
    if (look === "offered" && !crony.coming && !this.actions.calm()) {
      crony.at = null;
      crony.hop.value = 60;
    }
    if (look === "gone") {
      const how = this.state.gone.find((each) => each.id === id)?.how;
      const really = leavingOf(person(id), this.state.era)?.word;
      const word = how === "fired" ? "FIRED" : (really ?? "AWAY");
      crony.word.setText(word).setTint(how === "fired" ? 0xff_ff_ff : 0x20_2a_44);
      crony.stamp
        .setSize(crony.word.width + 4, 10)
        .setFillStyle(how === "fired" ? RED : 0xe8_ea_f2)
        .setStrokeStyle(1, how === "fired" ? 0xff_ff_ff : 0x20_2a_44);
    }
  }

  /** The dark shape stays whole underneath while the person comes up over it, so nobody is ever half there. */
  private reveal({ look, coming, sprite, shape, question, tag, strings }: Crony): void {
    const share = covered(coming);
    const calm = this.actions.calm();
    const person = look === "offered" ? between(share, ON_THE_WAY.person) : 1;
    const price = look === "offered" ? between(share, ON_THE_WAY.price) : 1;
    const dark = look === "next" ? share : calm ? 1 - person : 1;
    sprite.setAlpha(person);
    shape.setAlpha(dark);
    question.setAlpha(look === "next" ? share : 1 - between(share, ON_THE_WAY.question));
    tag.setAlpha(price).setScale(calm ? 1 : 0.6 + 0.4 * price);
    strings.setAlpha(price);
  }

  /** Whatever changes from one moment to the next on somebody's tag. */
  private print(crony: Crony): void {
    const { state } = this;
    const { id, look, title, detail, plate, fill } = crony;
    fill.setVisible(look === "working");
    if (look === "working") {
      const def = person(id);
      if (!canGo(def, state.era)) {
        return;
      }
      const sure = this.isArmed(id);
      const along = Math.min(1, cronyOf(state, id).served / stayOf(def, state.era));
      const pays = severance(state, id);
      title.setText(`+${tightMoney(pays)}`).setTint(PALETTE.gold);
      // To the dollar, unless it would lie over whoever is next to them.
      if (title.width + 6 > crony.width) {
        title.setText(`+${roughMoney(pays)}`);
      }
      detail
        .setText(sure ? `FIRE\n${PRONOUNS[def.they].them.toUpperCase()}?` : brings(id))
        .setTint(0xff_ff_ff);
      const wide = Math.ceil(Math.max(title.width, detail.width)) + 6;
      plate.setSize(wide, TAG.tall).setFillStyle(sure ? RED : TAG.dark);
      plate.setStrokeStyle(1, sure || this.canMakeWay(id) ? 0xff_ff_ff : PALETTE.gold);
      fill
        .setPosition(1 - wide / 2, 1)
        .setSize(Math.round((wide - 2) * along), TAG.tall - 2)
        .setVisible(!sure);
      title.setPosition(0, 5);
      detail.setPosition(0, 19);
    } else if (look === "offered") {
      const price = personPrice(state, id);
      const ready = canAfford(state, price) || this.openings(id).length > 0;
      title.setText(tightMoney(price)).setTint(ready ? PALETTE.crimson : PALETTE.faded);
      detail.setText(brings(id)).setTint(ready ? PALETTE.brown : PALETTE.faded);
      const wide = Math.ceil(Math.max(title.width, detail.width)) + 6;
      plate.setSize(wide, 31).setFillStyle(ready ? PALETTE.gold : PALETTE.dim);
      title.setPosition(0, 5);
      detail.setPosition(0, 19);
      crony.strings.clear().lineStyle(1, ready ? 0xff_f2_b0 : PALETTE.dim, 1);
      crony.strings.lineBetween(-9, -7, 5 - wide / 2, 0).lineBetween(9, -7, wide / 2 - 5, 0);
      crony.sprite.setTint(ready ? 0xff_ff_ff : 0x9a_8a_8a);
    } else if (look === "chance") {
      // While he chooses, what they do matters more than how they would go.
      title.setText(this.choosing === null ? "YOU'RE\nFIRED!" : brings(id)).setTint(0xff_ff_ff);
      detail.setText(`+${tightMoney(severance(state, id))}`).setTint(PALETTE.gold);
      const wide = Math.ceil(Math.max(title.width, detail.width)) + 6;
      plate.setSize(wide, BUTTON.height);
      crony.ring.setSize(wide, BUTTON.height);
      title.setPosition(0, 9);
      detail.setPosition(0, 25);
      const { x } = crony;
      const right = this.spot ? this.spot.rect.x + this.spot.rect.width : this.scene.scale.width;
      const side = x + wide / 2 + BADGE * 2 > right ? -1 : 1;
      crony.badge.setPosition(side * (wide / 2 - 3), -5);
      crony.count
        .setText(String(Math.ceil(secondsLeft(state, id))))
        .setPosition(crony.badge.x + 0.5, -5);
    }
  }

  /** Hires, fires, or shakes a head. The keyboard comes here too. */
  press(id: string): void {
    const crony = this.of(id);
    if (!crony || this.isOnTheWay(crony)) {
      return;
    }
    const { choosing } = this;
    if (choosing !== null && choosing !== id && this.canGoNow(crony)) {
      if (this.actions.hire(choosing, id)) {
        this.callOff();
        return;
      }
      this.audio.deny();
      crony.shake.kick(200);
      return;
    }
    if (crony.look === "chance") {
      this.actions.fire(id);
      return;
    }
    if (this.canGoNow(crony)) {
      if (this.isArmed(id)) {
        this.armed = null;
        this.actions.fire(id);
      } else {
        this.armed = { id, until: this.time + SURE_MS };
        this.audio.play("ui-press", 0.5);
        crony.hop.kick(-60);
      }
      return;
    }
    if (crony.look === "offered") {
      if (choosing === id) {
        this.callOff();
        this.audio.play("ui-press", 0.4, 0.85);
        return;
      }
      if (needsChair(this.state, id)) {
        this.choose(crony);
        return;
      }
      if (this.actions.hire(id)) {
        this.audio.play("ui-press", 0.5);
        return;
      }
      this.audio.deny();
    }
    crony.shake.kick(200);
  }

  /** Whoever is still on the way to the door or to a chair. A press there was meant for whoever was in that place before. */
  private isOnTheWay({ coming, lateMs }: Crony): boolean {
    return coming !== null || lateMs > 0;
  }

  /** Whether this one could be fired this minute, at his chance or before it. */
  private canGoNow({ id, look }: Crony): boolean {
    return (look === "working" || look === "chance") && canGo(person(id), this.state.era);
  }

  private isArmed(id: string): boolean {
    return this.armed?.id === id && this.time < this.armed.until;
  }

  /** Whether firing this one would get whoever is waiting a chair, and pay enough for them. */
  private canMakeWay(id: string): boolean {
    return this.choosing !== null && hire(this.state, this.choosing, id) !== null;
  }

  /** Whoever could be fired to make room for this one, if what that pays is enough. */
  private openings(id: string): ReadonlyArray<string> {
    return needsChair(this.state, id)
      ? this.taken.flatMap((each) =>
          each !== null && hire(this.state, id, each) !== null ? [each] : [],
        )
      : [];
  }

  /** Every chair is taken, so he has to say who goes. */
  private choose(crony: Crony): void {
    const { id } = crony;
    if (this.openings(id).length === 0) {
      this.audio.deny();
      crony.shake.kick(200);
      return;
    }
    this.choosing = id;
    this.armed = null;
    this.asks.setVisible(true);
    this.cronies.forEach(({ earns }) => earns.setVisible(false));
    this.actions.ask();
    this.audio.play("ui-press", 0.5);
    crony.hop.kick(-120);
  }

  /** Has them wait at the door until whoever had their chair is in the air, and the line waits behind them. */
  delay(id: string, ms: number): void {
    const crony = this.of(id);
    if (crony) {
      crony.lateMs = ms;
      crony.tag.setVisible(false);
      this.holdLine(ms);
    }
  }

  arrive(id: string): void {
    const crony = this.of(id);
    if (crony) {
      crony.workMs = 0;
      crony.hop.kick(-200);
      this.act(id);
    }
  }

  act(id: string): void {
    const crony = this.of(id);
    if (crony?.look === "working") {
      crony.sprite.play(`${id}-act`);
      crony.hop.kick(-46);
    }
  }

  /** The button that hires somebody, if they are for hire. */
  offer(id: string): Rect | null {
    const crony = this.of(id);
    return crony?.look === "offered"
      ? { x: crony.x - 30, y: this.top - 44, width: 60, height: 44 }
      : null;
  }

  head(id: string): Point {
    const { x, base } = this.of(id) ?? { x: this.spot?.from ?? 0, base: this.top + SUNK };
    return { x, y: base - SUNK - 42 };
  }

  /** Their head and shoulders. Null for somebody who is not in the room. */
  boundsOf(id: string): Rect | null {
    const crony = this.of(id);
    return crony && crony.width > 0
      ? { x: crony.x - 18, y: crony.base - SUNK - 52, width: 36, height: 52 }
      : null;
  }

  /** Somebody has heard the line. They stand there and take it in. */
  condemn(id: string): void {
    this.condemned.set(id, this.double(id, GONE_MS.fired).play(`${id}-shock`));
  }

  /** Launches them out of the building, screaming. */
  eject(id: string): void {
    const { scene } = this;
    const { width, height } = scene.scale;
    const body = this.condemned.get(id);
    this.condemned.delete(id);
    if (!body) {
      return;
    }
    const { x } = body;
    body
      .setOrigin(0.5)
      .setPosition(x, body.y - 36)
      .setDepth(DEPTH.ejected)
      .play(`${id}-fly`);
    this.flying = body;
    const land = (): void => {
      body.destroy();
      this.flying = this.flying === body ? null : this.flying;
    };
    if (this.actions.calm()) {
      // Straight up and out, without the somersaults.
      scene.tweens.add({
        targets: body,
        y: -body.height,
        duration: 1100,
        ease: "Quad.easeIn",
        onComplete: land,
      });
      return;
    }
    const away = x > width / 2 ? -1 : 1;
    scene.tweens.add({ targets: body, scale: 2.2, duration: 620, ease: "Quad.easeOut" });
    scene.tweens.add({ targets: body, x: x + away * width * 0.45, duration: 1500 });
    scene.tweens.add({ targets: body, angle: away * 900, delay: 260, duration: 1300 });
    scene.tweens.chain({
      targets: body,
      tweens: [
        { y: height * 0.2, duration: 620, ease: "Cubic.easeOut" },
        { y: height + 120, duration: 800, ease: "Quad.easeIn" },
      ],
      onComplete: land,
    });
  }

  /** Off they go by themselves, the way they did. */
  leave(id: string, how: "jail" | "sink" | "walk"): void {
    if (how === "jail") {
      this.jail(id);
    } else if (how === "sink") {
      this.sink(id);
    } else {
      this.walk(id);
    }
  }

  /** Puts a stand-in where somebody is, and holds their photograph back until it is out of the way. */
  private double(id: string, hiddenMs: number): Phaser.GameObjects.Sprite {
    const crony = this.of(id);
    const { x, y } = crony?.at ?? { x: crony?.x ?? 0, y: crony?.base ?? this.top };
    if (crony) {
      crony.hiddenMs = hiddenMs;
    }
    return this.scene.add
      .sprite(x, y, personSheet(id))
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cronies + 0.4);
  }

  /** Cuts off whatever is below the top of the counter, so that nobody comes out under it and over his head. */
  private tuck(who: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const shows = Math.min(who.height, who.height - (who.y - this.top - HIDES) / who.scaleY);
    who.setCrop(0, 0, who.width, Math.max(0, shows));
  }

  /** There was no chair, so they duck behind the counter and let the next one try. */
  private stepBack({ id, at, x, base }: Crony): void {
    const { scene } = this;
    const from = at ?? { x, y: base };
    const body = scene.add
      .sprite(from.x, from.y, personSheet(id), PERSON_FRAMES.stand)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cronies + 0.28);
    if (this.actions.calm()) {
      this.fade(body, 0, DUCK.clear);
      return;
    }
    scene.tweens.add({
      targets: body,
      y: from.y + 74,
      duration: DUCK.ms,
      ease: "Quad.easeIn",
      onUpdate: () => this.tuck(body),
      onComplete: () => body.destroy(),
    });
  }

  /** Strolls off along the counter, and does not look back. */
  private walk(id: string): void {
    const { scene } = this;
    const body = this.double(id, GONE_MS.left).play({ key: `${id}-act`, repeat: -1 });
    if (this.actions.calm()) {
      this.fade(body, 700);
      return;
    }
    const { x, y } = body;
    const ms = GONE_MS.left;
    scene.tweens.add({ targets: body, x: x - 90, duration: ms, ease: "Quad.easeIn" });
    scene.tweens.add({ targets: body, angle: -7, duration: 130, yoyo: true, repeat: -1 });
    scene.tweens.add({ targets: body, y: y - 5, duration: 130, yoyo: true, repeat: 4 });
    scene.tweens.add({
      targets: body,
      y: y + 74,
      delay: ms - 450,
      duration: 450,
      ease: "Quad.easeIn",
      onUpdate: () => this.tuck(body),
      onComplete: () => {
        scene.tweens.killTweensOf(body);
        body.destroy();
      },
    });
  }

  /** The bars come down, and then the whole cell does. */
  private jail(id: string): void {
    const { scene } = this;
    const body = this.double(id, GONE_MS.jail).play(`${id}-shock`);
    const { x, y } = body;
    const cell = scene.add.container(x, y).setDepth(DEPTH.cronies + 0.4);
    const calm = this.actions.calm();
    const bars = scene.add.container(0, calm ? 0 : -160);
    const step = CELL.width / (CELL.bars - 1);
    const poles = Array.from({ length: CELL.bars }, (_, i) => {
      const at = Math.round(i * step - CELL.width / 2);
      return [
        scene.add.rectangle(at, -CELL.height, 4, CELL.height, PALETTE.ink).setOrigin(0.5, 0),
        scene.add.rectangle(at, -CELL.height, 2, CELL.height, 0x9a_a4_b0).setOrigin(0.5, 0),
      ];
    }).flat();
    const rail = scene.add
      .rectangle(0, -CELL.height, CELL.width + 6, 5, 0x6a_74_80)
      .setStrokeStyle(1, PALETTE.ink);
    bars.add([...poles, rail]);
    cell.add([body.setPosition(0, 0), bars]);
    if (calm) {
      this.fade(cell, 2000);
      return;
    }
    scene.tweens.add({ targets: bars, y: 0, duration: 260, ease: "Quad.easeIn" });
    scene.tweens.add({
      targets: cell,
      y: y + 84,
      delay: GONE_MS.jail - 700,
      duration: 700,
      ease: "Quad.easeIn",
      onUpdate: () => {
        const shows = this.top + HIDES - cell.y;
        body.setCrop(0, 0, body.width, Math.max(0, Math.min(body.height, body.height + shows)));
        const tall = Math.max(0, Math.min(CELL.height, CELL.height + shows));
        poles.forEach((pole) => pole.setSize(pole.width, tall));
        rail.setVisible(tall > 0);
      },
      onComplete: () => cell.destroy(),
    });
  }

  /** Runs out of whatever was keeping them up, and slides down behind the counter. */
  private sink(id: string): void {
    const body = this.double(id, GONE_MS.sink).play({
      key: `${id}-shock`,
      frameRate: 3,
      repeat: 0,
    });
    if (this.actions.calm()) {
      this.fade(body, 1000);
      return;
    }
    this.scene.tweens.add({
      targets: body,
      y: body.y + 74,
      delay: GONE_MS.sink - 500,
      duration: 500,
      ease: "Quad.easeIn",
      onUpdate: () => this.tuck(body),
      onComplete: () => body.destroy(),
    });
  }

  private fade(
    who: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container | Phaser.GameObjects.Image,
    delay: number,
    duration = 500,
  ): void {
    this.scene.tweens.add({
      targets: who,
      alpha: 0,
      delay,
      duration,
      onComplete: () => who.destroy(),
    });
  }

  /** While everything is `still`, whoever is on the way only finishes getting there. */
  update(deltaMs: number, still: boolean): void {
    const flow = still ? 0 : deltaMs;
    this.time += flow;
    const { flying } = this;
    document.body.dataset.room = this.cronies
      .filter(({ width }) => width > 0)
      .map(({ id, look, zone }) => {
        const { centerX, centerY } = zone.getBounds();
        return `${id}/${look}@${Math.round(centerX)},${Math.round(centerY)}`;
      })
      .join(" ");
    document.body.dataset.coming = this.cronies
      .filter(({ coming }) => coming !== null)
      .map(({ id, look, at, sprite, shape }) => {
        const shown = look === "next" ? shape.alpha : sprite.alpha;
        return `${id}/${look}@${Math.round(at?.x ?? 0)},${shown.toFixed(2)}`;
      })
      .join(" ");
    document.body.dataset.choosing = this.choosing ?? "";
    document.body.dataset.flying = flying ? `${Math.round(flying.x)},${Math.round(flying.y)}` : "";
    this.light();
    this.cronies.forEach((crony, i) => {
      if (crony.width === 0) {
        crony.sprite.setVisible(false);
        crony.photo.setVisible(false);
        return;
      }
      this.move(crony, deltaMs, i);
      if (crony.look === "gone") {
        this.hang(crony, flow);
      } else if (crony.look === "chance") {
        this.panic(crony, still);
      } else if (crony.look === "working" && crony.lateMs === 0) {
        this.work(crony, flow);
      }
      crony.sweat.emitting = crony.look === "chance" && !still;
    });
  }

  /** The chairs that somebody could be put out of shine, and so does whoever is waiting for one. */
  private light(): void {
    const calm = this.actions.calm();
    const beat = calm ? 0 : Math.sin(this.time * 0.009);
    this.lights.forEach((light, i) => {
      const id = this.taken[i];
      const on = typeof id === "string" && this.canMakeWay(id);
      light.setVisible(on).setAlpha(0.72 + 0.22 * beat);
      this.chairs[i]!.setTint(this.choosing !== null && !on ? 0x80_78_80 : 0xff_ff_ff);
    });
  }

  /** Steps over to wherever they belong now. */
  private move(crony: Crony, deltaMs: number, i: number): void {
    const { line } = this;
    const { base, look, sprite, coming } = crony;
    const calm = this.actions.calm();
    if (crony.lateMs > 0) {
      crony.lateMs = Math.max(0, crony.lateMs - deltaMs);
      crony.tag.setVisible(crony.lateMs === 0);
      if (crony.lateMs === 0) {
        this.arrive(crony.id);
      }
    }
    const x = crony.lateMs > 0 ? line.door : crony.x;
    // The line moves up as one, so whoever joins it starts a place further back.
    const start = look === "next" ? line.behind + crony.width : line.behind;
    const before = ahead(covered(coming));
    if (coming) {
      const late = Math.min(coming.wait, deltaMs);
      coming.wait -= late;
      coming.ms = Math.min(MOVE_UP.ms, coming.ms + deltaMs - late);
    }
    const share = covered(coming);
    crony.at ??= { x: x + (start - x) * before, y: base };
    const pace = calm ? 1 : coming ? 1 - ahead(share) / before : 1 - Math.exp(-deltaMs / STEP_MS);
    crony.at.x += (x - crony.at.x) * pace;
    crony.at.y += (base - crony.at.y) * pace;
    const far = Math.min(1, Math.abs(x - crony.at.x) / 20);
    const strut = coming
      ? calm
        ? 0
        : MOVE_UP.bob * Math.abs(Math.sin(share * Math.PI * 2))
      : far * Math.abs(Math.sin(this.time * 0.02)) * 4;
    if (coming) {
      this.reveal(crony);
      if (share >= 1) {
        this.land(crony);
      }
    }
    const alive = look === "working" || look === "chance";
    if (alive) {
      // On the way to a chair they pass behind whoever is sitting, and wear no plate until they are there.
      sprite.setDepth(far > 0.1 ? DEPTH.cronies + 0.28 : crony.depth);
      crony.tag.setAlpha(1 - far);
    }
    const breath = alive ? Math.sin(this.time * 0.0028 + i * 2) * 0.012 : 0;
    const at = { x: crony.at.x + crony.shake.update(deltaMs), y: crony.at.y - strut };
    sprite
      .setPosition(at.x, at.y + Math.max(-14, crony.hop.update(deltaMs)))
      .setScale(1, 1 + breath);
    this.tuck(sprite);
    const dark = { x: calm && look === "offered" ? start : crony.at.x, y: at.y };
    crony.shape.setPosition(dark.x, dark.y);
    this.tuck(crony.shape);
    crony.question.setPosition(dark.x, dark.y - 44);
    // A button that has grown reaches up from the counter, and never down over his hair.
    const lowest = this.top + DESK - crony.plate.height * crony.tag.scaleY;
    const tag = {
      x: Math.round(at.x),
      y: Math.round(Math.min(crony.at.y - SUNK - 24, lowest)),
    };
    crony.tag.setPosition(tag.x, tag.y);
    crony.strings.setPosition(tag.x, tag.y);
    crony.photo.setPosition(crony.x, this.top - (crony.front ? PHOTO.height / 2 + 2 : TALL + 17));
  }

  /** There at last. Whoever is at the door now can be hired. */
  private land(crony: Crony): void {
    crony.coming = null;
    if (crony.look === "offered") {
      crony.shape.setVisible(false);
      crony.question.setVisible(false);
      if (!this.actions.calm()) {
        crony.hop.kick(MOVE_UP.lands);
      }
    }
  }

  /** The photograph goes up with a bang once there is nobody left in front of it. */
  private hang(crony: Crony, deltaMs: number): void {
    const { photo } = crony;
    const waited = crony.hiddenMs > 0;
    crony.hiddenMs = Math.max(0, crony.hiddenMs - deltaMs);
    photo.setVisible(crony.hiddenMs === 0);
    if (crony.front) {
      crony.glimpseMs -= deltaMs;
      if (crony.glimpseMs <= 0) {
        this.file(crony);
        return;
      }
    }
    if (!waited || crony.hiddenMs > 0) {
      return;
    }
    const fired = this.state.gone.find((each) => each.id === crony.id)?.how === "fired";
    this.actions.hung({ x: photo.x, y: photo.y }, fired);
    if (!this.actions.calm()) {
      photo.setScale(2.2).setAngle(-14);
      this.scene.tweens.add({
        targets: photo,
        scale: 1,
        angle: 0,
        duration: 240,
        ease: "Back.easeOut",
      });
    }
  }

  /** Where there is no wall, the photograph flies off into RECEIPTS, and the others close the gap. */
  private file({ id, photo }: Crony): void {
    const { scene } = this;
    const copy = scene.add.image(photo.x, photo.y, photograph(scene, id)).setDepth(DEPTH.hud);
    photo.setVisible(false);
    this.arranged = "";
    this.arrange();
    if (this.actions.calm()) {
      this.fade(copy, 0);
      return;
    }
    scene.tweens.add({
      targets: copy,
      ...this.book,
      scale: 0.4,
      angle: 200,
      duration: 650,
      ease: "Cubic.easeIn",
      onComplete: () => copy.destroy(),
    });
  }

  /** Red light, sweat, and a button that grows and shakes harder the longer you leave it. */
  private panic(crony: Crony, still: boolean): void {
    const { id, sprite, tag, plate, ring, title, badge } = crony;
    const left = secondsLeft(this.state, id);
    const waited = 1 - left / chanceFor(person(id));
    const wild = left < BUTTON.wild;
    const calm = this.actions.calm() || still;
    const beat = Math.sin(this.time * (wild ? 0.024 : 0.012));
    const lit = beat > 0;
    const jolt = calm ? 0 : (wild ? 4 : 1.5) * waited;
    sprite.x += calm ? 0 : (Math.random() - 0.5) * (wild ? 4 : 2);
    tag
      .setScale(1 + BUTTON.grows * waited + (calm ? 0 : 0.04 * beat))
      .setAngle(calm ? 0 : (Math.random() - 0.5) * jolt);
    plate.setFillStyle(lit && wild ? PALETTE.gold : lit ? ALARM : RED);
    title.setTint(lit && wild ? PALETTE.crimson : 0xff_ff_ff);
    crony.detail.setTint(lit && wild ? PALETTE.crimson : PALETTE.gold);
    badge.setScale(1 + 0.15 * beat);
    const pulse = (this.time % (wild ? 340 : 700)) / (wild ? 340 : 700);
    ring.setScale(1 + pulse * 0.35, 1 + pulse * 0.3).setAlpha(calm ? 0 : 1 - pulse);
    crony.sweat.setPosition(sprite.x, crony.base - 58);
    crony.alarm.setPosition(crony.x, crony.base - SUNK).setAlpha(0.42 + 0.2 * beat);
    sprite.setTint(lit ? 0xff_c4_b4 : 0xff_ff_ff);
    if (!sprite.anims.isPlaying) {
      sprite.setFrame(this.time % 1300 < 500 ? PERSON_FRAMES.shock[0]! : PERSON_FRAMES.stand);
    }
  }

  /** Everybody at work says now and then what they have just brought in. */
  private work(crony: Crony, deltaMs: number): void {
    crony.workMs += deltaMs;
    if (crony.workMs < WORK_MS) {
      return;
    }
    crony.workMs %= WORK_MS;
    this.act(crony.id);
    if (person(crony.id).job.kind === "withdraw") {
      this.onWithdraw?.({ x: crony.x, y: crony.base - 90 });
      return;
    }
    const { perSecond, perClick } = worth(this.state, crony.id);
    const gain = perSecond > 0 ? (perSecond * WORK_MS) / 1000 : perClick;
    if (gain <= 0) {
      return;
    }
    if (this.choosing !== null) {
      return;
    }
    const { earns } = crony;
    earns
      .setText(`+${tightMoney(gain, 2)}`)
      .setVisible(true)
      .setAlpha(1);
    const half = earns.width / 2 + 3;
    const from = crony.base - (crony.front ? 62 : 75);
    earns.setPosition(
      Math.round(Math.min(this.scene.scale.width - half, Math.max(half, crony.x))),
      from,
    );
    this.scene.tweens.add({ targets: earns, y: from - 12, duration: 1500, ease: "Cubic.easeOut" });
    this.scene.tweens.add({ targets: earns, alpha: 0, delay: 1100, duration: 400 });
  }

  private of(id: string): Crony | undefined {
    return this.cronies.find((each) => each.id === id);
  }

  private create(id: string, index: number): Crony {
    const { scene } = this;
    const print = (font: "label" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setOrigin(0.5).setCenterAlign().setTint(tint);
    const plate = scene.add.rectangle(0, 0, 10, 10, PALETTE.gold).setOrigin(0.5, 0);
    const fill = scene.add.rectangle(0, 0, 10, 10, TAG.ripe).setOrigin(0);
    const ring = scene.add
      .rectangle(0, 0, 10, 10)
      .setOrigin(0.5, 0)
      .setStrokeStyle(2, PALETTE.gold);
    const title = print("label-plain", PALETTE.crimson).setLineSpacing(-3);
    const detail = print("label-plain", PALETTE.brown).setLineSpacing(-3);
    const badge = scene.add.circle(0, 0, BADGE, PALETTE.ink).setStrokeStyle(1, PALETTE.gold);
    const count = print("label-plain", 0xff_ff_ff);
    const stamp = scene.add.rectangle(0, -12, 10, 10, RED);
    const word = print("label-plain", 0xff_ff_ff).setPosition(0, -12);
    let side = 1;
    const crony: Crony = {
      id,
      look: null,
      x: 0,
      base: 0,
      width: 0,
      depth: 0,
      at: null,
      front: true,
      hiddenMs: 0,
      glimpseMs: 0,
      workMs: (index * 1370) % WORK_MS,
      lateMs: 0,
      coming: null,
      hop: new Spring(0, 300, 14),
      shake: new Spring(0, 900, 13),
      sprite: scene.add.sprite(0, 0, personSheet(id)).setOrigin(0.5, 1),
      shape: scene.add.image(0, 0, silhouette(scene, id)).setOrigin(0.5, 1),
      question: scene.add.bitmapText(0, 0, "title", "?").setOrigin(0.5).setTint(0xb0_90_70),
      alarm: scene.add.rectangle(0, 0, 48, 58, ALARM).setOrigin(0.5, 1),
      sweat: scene.add
        .particles(0, 0, "sweat", {
          x: { onEmit: () => (side = -side) * 19 },
          speedX: { onEmit: () => side * (6 + Math.random() * 14) },
          speedY: { min: -72, max: -20 },
          gravityY: 230,
          lifespan: 620,
          frequency: 85,
          emitting: false,
        })
        .setDepth(DEPTH.hud - 0.5),
      photo: scene.add.container(0, 0, [scene.add.image(0, 0, photograph(scene, id)), stamp, word]),
      stamp,
      word,
      strings: scene.add.graphics().setDepth(DEPTH.counter + 0.1),
      tag: scene.add.container(0, 0, [ring, plate, fill, title, detail, badge, count]),
      plate,
      fill,
      ring,
      title,
      detail,
      badge,
      count,
      earns: print("label", PALETTE.green).setDepth(DEPTH.hud).setVisible(false),
      zone: scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.hud + 1),
    };
    const canGoNow = (each: Crony): boolean => this.canGoNow(each);
    crony.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      // A finger acts when it lifts, and by then they may have arrived.
      if (this.isOnTheWay(crony)) {
        this.tips.take(pointer);
      } else {
        this.tips.tap(pointer, () => this.press(id));
      }
    });
    this.tips.add({
      bounds: () => {
        const { zone, width, look } = crony;
        return zone.active && width > 0 && look !== "hidden"
          ? { x: zone.x, y: zone.y, width: zone.width, height: zone.height }
          : null;
      },
      tip: () => (crony.look === "next" ? TIPS.nextCrony : TIPS.crony(this.state, id)),
      get press() {
        return crony.look === "offered" || canGoNow(crony);
      },
      bare: true,
      get clickToAsk() {
        return !this.press;
      },
    });
    return crony;
  }

  private createAnimations(): void {
    const { anims, textures } = this.scene;
    const { act, shock, stand } = PERSON_FRAMES;
    for (const { id } of PEOPLE) {
      const sheet = personSheet(id);
      if (!textures.exists(sheet)) {
        continue;
      }
      const make = (name: string, frames: ReadonlyArray<number>, frameRate: number, repeat = 0) =>
        anims.create({
          key: `${id}-${name}`,
          frames: anims.generateFrameNumbers(sheet, { frames: [...frames] }),
          frameRate,
          repeat,
        });
      make("act", [...act, stand], 9);
      make("shock", shock, 10, -1);
      make("fly", shock.slice(1), 10, -1);
    }
  }
}
