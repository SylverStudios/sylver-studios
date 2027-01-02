import type Phaser from "phaser";
import { PALETTE, PERSON_FRAMES, personSheet } from "../art/art.ts";
import { silhouette } from "../art/cronies.ts";
import { counterKey, FIRST_LOOK, lipKey, look as lookOf } from "../art/looks.ts";
import type { AudioDirector } from "../audio/director.ts";
import { ENDS, percent, PRONOUNS, TIPS } from "../content/tips.ts";
import {
  canGo,
  exitOf,
  PEOPLE,
  person,
  placesIn,
  SECONDS_PER_WITHDRAWAL,
  sweatFor,
} from "../economy/cronies.ts";
import {
  boost,
  canAfford,
  candidates,
  cronyOf,
  personPrice,
  raisePrice,
  rates,
  secondsLeft,
  severance,
  standing,
} from "../economy/economy.ts";
import type { GameState, Standing } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { clock, steadyMoney, roughMoney, tightMoney, tightRate } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";
import type { Tips } from "./tips.ts";

const COUNTER = 30;
/** From here on down the counter hides them, whichever way they lean. On a phone he is right under it. */
const HIDES = 3;
/** People are cut off at the waist, so they stand this deep behind the counter. */
const SUNK = 9;
/** One place: how wide it may get, how much of a roomy one the person takes, and how tall it is from the foot of the counter. */
const PLACE = { most: 142, person: 70, height: 84 };
/** How tall the buttons are, and how wide the one beside the price is. */
const KEY = 14;
const SIDE = { roomy: 36, tight: 26 };
/** One narrower than this has no room to spare, so its button is only as wide as its word. */
const CRAMPED = 66;
/** A place narrower than this keeps its words short, and puts them over the person's chest. */
const TIGHT = 110;
/** Firing somebody loyal takes this long a press. */
const FIRE_HOLD_MS = 700;
/** Holding the price goes on buying raises. */
const REPEAT = { delay: 380, every: 95 };
/** Whatever has just changed under a finger does not count as pressed. */
const SETTLES_MS = 400;
const LOYALTY = { width: 42, height: 5 };
/** Bars come down on whoever goes to jail. */
const CELL = { bars: 7, width: 64, height: 62 };
const FIRE_RED = 0xa8_12_1e;
const ALARM = 0xff_2a_1a;
/** How long each way of leaving takes in front of the counter. */
const GONE_MS = { fired: 2100, promoted: 1900, flip: 2900, jail: 2700, sink: 1700 };
/** Somebody who flips talks to the press for this long before they are gone. */
const PRESS_MS = 2600;

/** One place behind the counter. */
interface Seat {
  index: number;
  /** Who has it, or who is being considered for it. Null while there is nobody. */
  id: string | null;
  standing: Standing;
  x: number;
  width: number;
  /** Where whoever is in it stands. */
  middle: number;
  /** How wide the button beside the price is. */
  side0: number;
  /** Nobody is in it, and there is nobody else to look for. */
  alone: boolean;
  sprite: Phaser.GameObjects.Sprite;
  shape: Phaser.GameObjects.Image;
  sweat: Phaser.GameObjects.Particles.ParticleEmitter;
  alarm: Phaser.GameObjects.Rectangle;
  hop: Spring;
  shake: Spring;
  name: Phaser.GameObjects.BitmapText;
  level: Phaser.GameObjects.BitmapText;
  perk: Phaser.GameObjects.BitmapText;
  loyalty: Phaser.GameObjects.BitmapText;
  loyaltyBack: Phaser.GameObjects.Rectangle;
  loyaltyFill: Phaser.GameObjects.Rectangle;
  payout: Phaser.GameObjects.BitmapText;
  plate: Phaser.GameObjects.Rectangle;
  plateFill: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.BitmapText;
  glow: Phaser.GameObjects.Rectangle;
  side: Phaser.GameObjects.Rectangle;
  sideFill: Phaser.GameObjects.Rectangle;
  sideLabel: Phaser.GameObjects.BitmapText;
  hireZone: Phaser.GameObjects.Zone;
  sideZone: Phaser.GameObjects.Zone;
  ready: boolean;
  heldMs: number;
  fireMs: number;
  workMs: number;
  /** Counts down while the last person here is still making a scene in front of it. */
  hiddenMs: number;
  /** When whoever is here last turned or changed without being asked to. */
  changedAt: number;
}

interface Actions {
  /** False when the check bounced. */
  hire: (id: string) => boolean;
  raise: (id: string) => boolean;
  fire: (id: string) => void;
  /** Says why a press did nothing. */
  refuse: (at: Point, why: string) => void;
  /** Whether to keep still. Whoever leaves then fades away where they stand. */
  calm: () => boolean;
}

/** The ways to leave by themselves. */
export type Way = "flip" | "jail" | "sink";

const isIn = (place: Standing): boolean =>
  place === "loyal" || place === "turned" || place === "unpaid";

const when = (test: () => boolean, label: Phaser.GameObjects.BitmapText) => () =>
  test() ? boundsOf(label) : null;

const middle = (part: Phaser.GameObjects.Rectangle): string => {
  const { centerX, centerY } = part.getBounds();
  return `${Math.round(centerX)},${Math.round(centerY)}`;
};

/** A thin bar is hard to point at. */
const grown = ({ x, y, width, height }: Rect): Rect => ({ x, y: y - 2, width, height: height + 4 });

/** What somebody's job is and how strong, as it is printed on them. For somebody who is not at work, what hiring them now would give. */
export function perkOf(state: GameState, id: string): string {
  if (!state.working.includes(id)) {
    const { raises } = cronyOf(state, id);
    const cronies = { ...state.cronies, [id]: { served: 0, earned: 0, raises, away: 0 } };
    return perkOf({ ...state, cronies, working: [...state.working, id] }, id);
  }
  const def = person(id);
  const { job } = def;
  if (job.kind === "withdraw") {
    const { withdrawal } = rates(state);
    const amount = tightRate(Math.abs(withdrawal) / SECONDS_PER_WITHDRAWAL).replace("/", "\n/");
    return withdrawal < 0 ? `-${amount}` : amount;
  }
  const times = boost(state, def);
  if (times === 1) {
    return "NO HELP";
  }
  const what = job.kind === "cuts" ? "PRICES" : job.label;
  return `${what}\n${percent(def, times)}`;
}

/**
 * His cronies, behind the counter. The gold button hires whoever is being considered for a place, or
 * raises whoever has it. FIRE has to be held for somebody loyal. Once they have turned, a press anywhere
 * on them does it. NEXT considers somebody else for an empty place.
 */
export class Lineup {
  onWithdraw: ((at: Point) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly actions: Actions;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly lip: Phaser.GameObjects.TileSprite;
  private readonly sign: Phaser.GameObjects.Rectangle;
  private readonly signText: Phaser.GameObjects.BitmapText;
  /** The places of this era, out of `all` that there have been. A new game has fewer than a late era. */
  private seats: ReadonlyArray<Seat> = [];
  private readonly all: Array<Seat> = [];
  private state: GameState;
  private look: EraId = FIRST_LOOK;
  private spot: { rect: Rect; from: number } | null = null;
  private top = 0;
  private time = 0;
  /** Everybody who could be hired in this era so far. Whoever joins them is considered at once. */
  private met: { era: EraId; ids: ReadonlySet<string> } | null = null;
  /** Where each of them last stood, for whatever is said about them once they have gone. */
  private readonly stood = new Map<string, number>();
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
    this.counter = strip(COUNTER, counterKey(FIRST_LOOK));
    this.lip = strip(7, lipKey(FIRST_LOOK));
    this.sign = scene.add
      .rectangle(0, 0, 10, 12, PALETTE.gold)
      .setStrokeStyle(1, PALETTE.ink)
      .setDepth(DEPTH.hud);
    this.signText = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);
    tips.add({ bounds: () => boundsOf(this.signText), tip: () => TIPS.places(this.state) });
    this.createAnimations();
  }

  /** Everywhere that one of them may be. */
  get crowd(): Rect {
    const { rect, from } = this.spot ?? { rect: { x: 0, y: 0, width: 0, height: 0 }, from: 0 };
    return { x: from, y: rect.y - 16, width: rect.x + rect.width - from, height: rect.height + 16 };
  }

  /** Changes the counter, and the colors of what is printed on it. */
  dress(id: EraId): void {
    const { plate } = lookOf(id);
    this.look = id;
    this.counter.setTexture(counterKey(id));
    this.lip.setTexture(lipKey(id));
    this.sign.setFillStyle(plate.fill).setStrokeStyle(1, plate.trim);
    this.signText.setTint(plate.text);
  }

  place(rect: Rect, from: number): void {
    this.spot = { rect, from };
    this.top = rect.y + rect.height - COUNTER;
    this.counter.setPosition(rect.x, this.top).setSize(rect.width, COUNTER);
    this.lip.setPosition(rect.x, this.top - 3).setSize(rect.width, 7);
    this.furnish();
    const room = rect.x + rect.width - from;
    const width = Math.min(PLACE.most, Math.floor(room / this.seats.length));
    const left = from + Math.floor((room - width * this.seats.length) / 2);
    const middle = left + Math.round((width * this.seats.length) / 2);
    this.sign.setPosition(middle, rect.y - 9);
    this.signText.setPosition(middle, rect.y - 9);
    for (const seat of this.seats) {
      seat.x = left + seat.index * width;
      seat.width = width;
      seat.hireZone.setPosition(seat.x, rect.y).setSize(width, rect.height);
      this.arrange(seat);
    }
    this.show(this.state);
  }

  /** Lays one place out for its width. In a tight one, FIRE takes up the whole row once they turn. */
  private arrange(seat: Seat): void {
    const { x, width } = seat;
    const y = this.top;
    const tight = width < TIGHT;
    const urgent = tight && seat.standing === "turned";
    const cramped = width < CRAMPED;
    const edge = cramped ? 2 : 3;
    const right = x + width - (tight ? edge : 5);
    const word = Math.ceil(seat.sideLabel.width) + (cramped ? 1 : tight ? 2 : 5);
    // With nobody else to look for, the price has the room to itself.
    const wide = urgent
      ? width - 6
      : seat.alone
        ? 0
        : Math.max(word, cramped ? 0 : tight ? SIDE.tight : SIDE.roomy);
    seat.middle = tight ? x + Math.round(width / 2) : x + PLACE.person / 2;
    seat.side0 = wide;
    seat.alarm
      .setPosition(x + 1, y - PLACE.height + COUNTER + 2)
      .setSize(width - (tight ? 2 : 4), PLACE.height - COUNTER);
    seat.name.setPosition(x + 3, y + 5);
    seat.level.setPosition(right, y + 5);
    seat.loyalty.setPosition(right, y - 25);
    if (tight || !isIn(seat.standing)) {
      // A silhouette has nothing under it, so it is lower down, where the shoulders are widest.
      seat.perk
        .setOrigin(0.5, 1)
        .setCenterAlign()
        .setLineSpacing(-4)
        .setPosition(seat.middle, y - (isIn(seat.standing) ? 13 : 7));
    } else {
      seat.perk
        .setOrigin(1, 0.5)
        .setRightAlign()
        .setLineSpacing(0)
        .setPosition(right, y - 42);
    }
    if (tight) {
      seat.payout.setOrigin(0.5).setPosition(seat.middle, y - 9);
      seat.loyaltyBack.setPosition(x + 3, y - 3).setSize(width - 6, LOYALTY.height);
    } else {
      seat.payout.setPosition(right, y - 8);
      seat.loyaltyBack
        .setPosition(right - LOYALTY.width, y - 19)
        .setSize(LOYALTY.width, LOYALTY.height);
    }
    seat.loyaltyFill.setPosition(seat.loyaltyBack.x + 1, seat.loyaltyBack.y + 1);
    const side = right - wide / 2;
    const row = y + 15;
    seat.glow.setPosition(side, row + KEY / 2).setSize(wide, KEY);
    seat.side.setPosition(side, row + KEY / 2).setSize(wide, KEY);
    seat.sideFill.setPosition(right - wide + 1, row + 1);
    seat.sideLabel.setPosition(side, row + KEY / 2);
    const plate = Math.max(1, right - wide - (seat.alone ? 0 : cramped ? 1 : 3) - (x + edge));
    seat.plate.setPosition(x + edge, row).setSize(plate, KEY);
    seat.plateFill.setPosition(x + edge + 1, row + 1);
    seat.label.setPosition(x + edge + plate / 2, row + KEY / 2);
    seat.sideZone.setPosition(right - wide - 1, y + 10).setSize(wide + 6, COUNTER - 10);
  }

  /** As many places as the era has. */
  private furnish(): boolean {
    const count = placesIn(this.state.era);
    if (this.seats.length === count) {
      return false;
    }
    while (this.all.length < count) {
      this.all.push(this.createSeat(this.all.length));
    }
    this.seats = this.all.slice(0, count);
    this.all.forEach((seat, i) => {
      const used = i < count;
      seat.hireZone.input!.enabled = used;
      if (!used) {
        seat.id = null;
        this.showSeat(seat);
        for (const part of [seat.sprite, seat.shape, seat.alarm, seat.glow]) {
          part.setVisible(false);
        }
        seat.sweat.emitting = false;
      }
    });
    return true;
  }

  show(state: GameState): void {
    this.state = state;
    if (this.furnish() && this.spot) {
      this.place(this.spot.rect, this.spot.from);
      return;
    }
    this.sit();
    for (const seat of this.seats) {
      this.showSeat(seat);
    }
    const taken = this.seats.filter(({ id, standing: now }) => id !== null && isIn(now)).length;
    const waiting = candidates(state).filter(({ id }) => cronyOf(state, id).away === 0).length;
    const all = this.seats.length;
    this.signText.setText(
      `CRONIES ${taken}/${all}${taken === all && waiting > 0 ? ` - ${waiting} WAITING` : ""}`,
    );
    this.sign.setSize(this.signText.width + 12, 12).setOrigin(0.5);
  }

  /** Everybody keeps the place they have. Whoever was considered for one gets that one, and the empty ones each consider somebody else. */
  private sit(): void {
    const { state, seats } = this;
    const { working } = state;
    const free = candidates(state).map(({ id }) => id);
    const was = seats.map(({ id }) => id);
    for (const seat of seats) {
      const stays =
        seat.id !== null &&
        (working.includes(seat.id) || (free.includes(seat.id) && !isIn(seat.standing)));
      seat.id = stays ? seat.id : null;
    }
    const has = (id: string): boolean => seats.some((seat) => seat.id === id);
    for (const id of working.filter((each) => !has(each))) {
      const seat =
        seats.find((each) => each.id === null) ??
        seats.find((each) => each.id !== null && !working.includes(each.id));
      if (seat) {
        seat.id = id;
      }
    }
    const known = this.met?.era === state.era ? this.met.ids : null;
    const fresh = known === null ? [] : free.filter((id) => !known.has(id));
    this.met = { era: state.era, ids: new Set([...(known ?? []), ...free, ...working]) };
    for (const id of fresh.filter((each) => !has(each))) {
      const seat =
        seats.find((each) => each.id === null) ??
        seats.findLast(
          (each) => each.id !== null && !working.includes(each.id) && !fresh.includes(each.id),
        );
      if (seat) {
        seat.id = id;
        seat.hop.value = 26;
      }
    }
    for (const seat of seats) {
      seat.id ??= free.find((id) => !has(id)) ?? null;
      if (seat.id !== was[seat.index]) {
        seat.changedAt = this.time;
      }
      if (seat.id !== null && working.includes(seat.id)) {
        this.stood.set(seat.id, seat.index);
      }
    }
  }

  /** Hires, raises, fires whoever has turned, or says why not. The keyboard comes here too. */
  press(id: string, { again = false, asked = true } = {}): void {
    const { state, seats } = this;
    const place = standing(state, id);
    const seat = seats.find((each) => each.id === id) ?? null;
    const unsettled = seat !== null && !asked && this.time - seat.changedAt < SETTLES_MS;
    if (unsettled) {
      return;
    }
    if (place === "turned") {
      if (!again) {
        this.actions.fire(id);
      }
      return;
    }
    const raising = place === "loyal";
    const open = seats.find((each) => !isIn(each.standing));
    const price = raising ? raisePrice(state, id) : personPrice(state, id);
    const why =
      place === "unpaid"
        ? "WORKING FOR FREE"
        : place === "away"
          ? "NOT TAKING YOUR CALLS"
          : place === "gone"
            ? "NOBODY BY THAT NAME YET"
            : price === null
              ? "NO MORE RAISES"
              : raising || open
                ? null
                : "NO ROOM! FIRE SOMEBODY";
    if (again && (why || price === null || !canAfford(state, price))) {
      return;
    }
    if (!why) {
      if (!raising && open && seat === null) {
        open.id = id;
      }
      if (raising ? this.actions.raise(id) : this.actions.hire(id)) {
        this.audio.play("ui-press", 0.5);
        return;
      }
    }
    const at = seat ?? open ?? seats[0]!;
    at.heldMs = -1;
    at.shake.kick(200);
    if (why) {
      this.audio.play("denied", 0.45);
      this.actions.refuse({ x: seat || open ? at.middle : this.sign.x, y: this.top - 44 }, why);
    } else {
      this.audio.deny();
    }
  }

  /** Pops up from behind the counter. */
  arrive(id: string): void {
    const seat = this.seatOf(id);
    if (seat) {
      seat.hop.value = 60;
      seat.hop.kick(-200);
      seat.hiddenMs = 0;
      seat.workMs = 0;
      this.act(id);
    }
  }

  act(id: string): void {
    const seat = this.seatOf(id);
    if (seat && seat.fireMs < 0) {
      seat.sprite.play(`${id}-act`);
      seat.hop.kick(-46);
    }
  }

  /** The button that hires somebody, if they are the one being considered. */
  offer(id: string): Rect | null {
    const seat = this.seats.find((each) => each.id === id && each.standing === "available");
    return seat ? { x: seat.x, y: this.top - 44, width: seat.width, height: 44 } : null;
  }

  /** Over the first of them who could have a raise this minute. */
  get worthy(): Rect | null {
    const seat = this.seats.find((each) => each.standing === "loyal" && each.ready);
    return seat ? { x: seat.x, y: this.top - 44, width: seat.width, height: 44 } : null;
  }

  head(id: string): Point {
    const seat = this.seats.find((each) => each.id === id) ?? this.seats[this.stood.get(id) ?? 0]!;
    return { x: seat.middle, y: this.top - 42 };
  }

  /** Their head and shoulders, or where those were. Null for somebody who never stood here. */
  boundsOf(id: string): Rect | null {
    const seat = this.seats.find((each) => each.id === id) ?? this.seats[this.stood.get(id) ?? -1];
    return seat ? { x: seat.middle - 18, y: this.top - 52, width: 36, height: 52 } : null;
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

  /** Off they go by themselves. */
  leave(id: string, way: Way): void {
    if (way === "jail") {
      this.jail(id);
    } else if (way === "sink") {
      this.sink(id);
    } else {
      this.betray(id);
    }
  }

  /** Puts a stand-in where somebody is, and keeps the place dark until it is out of the way. */
  private double(id: string, hiddenMs: number): Phaser.GameObjects.Sprite {
    const seat = this.seats[this.stood.get(id) ?? 0]!;
    if (seat.id !== id || !this.state.working.includes(id)) {
      seat.hiddenMs = hiddenMs;
      seat.perk.setVisible(false);
    }
    seat.fireMs = -1;
    return this.scene.add
      .sprite(seat.middle, this.top + SUNK, personSheet(id))
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cronies + 0.4);
  }

  /** Cuts off whatever is below the top of the counter, so that nobody comes out under it and over his head. */
  private tuck(who: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const shows = Math.min(who.height, who.height - (who.y - this.top - HIDES) / who.scaleY);
    who.setCrop(0, 0, who.width, Math.max(0, shows));
  }

  /** Tells the press everything, and is gone. */
  private betray(id: string): void {
    const { scene } = this;
    const body = this.double(id, GONE_MS.flip).play({ key: `${id}-act`, repeat: -1 });
    const { x, y } = body;
    const mics = scene.add
      .image(x, y + 30, "mics")
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cronies + 0.5);
    const calm = this.actions.calm();
    if (calm) {
      mics.setY(this.top + 2);
      this.fade(body, PRESS_MS - 700);
      this.fade(mics, PRESS_MS - 700);
      return;
    }
    scene.tweens.add({
      targets: mics,
      y: this.top + 2,
      duration: 220,
      ease: "Back.easeOut",
      onUpdate: () => this.tuck(mics),
    });
    for (let i = 0; i < 12; i++) {
      scene.time.delayedCall(120 + i * 170 + Math.random() * 90, () => {
        const bulb = scene.add
          .star(
            x + (Math.random() - 0.5) * 80,
            this.top - 8 - Math.random() * 44,
            4,
            3,
            15,
            0xff_ff_ff,
          )
          .setDepth(DEPTH.hud);
        scene.tweens.add({
          targets: bulb,
          scale: 0.1,
          alpha: 0,
          duration: 200,
          onComplete: () => bulb.destroy(),
        });
      });
    }
    scene.tweens.add({
      targets: mics,
      y: y + 40,
      delay: PRESS_MS - 500,
      duration: 260,
      onUpdate: () => this.tuck(mics),
    });
    scene.tweens.add({
      targets: body,
      y: y + 74,
      delay: PRESS_MS - 250,
      duration: 480,
      ease: "Back.easeIn",
      onUpdate: () => this.tuck(body),
      onComplete: () => {
        body.destroy();
        mics.destroy();
      },
    });
  }

  /** Kicked upstairs: straight up on a ray of light, waving. */
  promote(id: string): void {
    const { scene } = this;
    const body = this.double(id, GONE_MS.promoted).play({ key: `${id}-act`, repeat: -1 });
    if (this.actions.calm()) {
      this.fade(body, 1200);
      return;
    }
    const light = scene.add
      .rectangle(body.x, this.top, 54, scene.scale.height, 0xff_f2_b0, 0.5)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cronies - 0.2);
    scene.tweens.add({
      targets: light,
      alpha: 0,
      scaleX: 0.2,
      delay: 1500,
      duration: 500,
      onComplete: () => light.destroy(),
    });
    // Behind the shout, so that it can be read.
    body.setDepth(DEPTH.shout - 1);
    this.tuck(body);
    scene.tweens.add({
      targets: body,
      y: -20,
      delay: 250,
      duration: 2000,
      ease: "Quad.easeIn",
      onUpdate: () => this.tuck(body),
      onComplete: () => body.destroy(),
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

  /** While everything is `still`, nobody moves, sweats or shakes. */
  update(deltaMs: number, still: boolean): void {
    this.time += still ? 0 : deltaMs;
    const { flying, seats } = this;
    document.body.dataset.room = seats
      .filter(({ id }) => id !== null)
      .map(({ id, standing: now, plate, side, perk }) =>
        [
          `${id}/${now}`,
          middle(plate),
          middle(side),
          perk.visible ? perk.text.replaceAll(/\s/g, "_") : "",
        ].join("@"),
      )
      .join(" ");
    document.body.dataset.flying = flying ? `${Math.round(flying.x)},${Math.round(flying.y)}` : "";
    const pressed = this.scene.input.manager.pointers.some((pointer) => pointer.isDown);
    const calm = still || this.actions.calm();
    for (const seat of seats) {
      this.updateHolds(seat, pressed && !still ? deltaMs : null);
      const { id } = seat;
      const seated = isIn(seat.standing);
      const turned = seat.standing === "turned";
      if (id !== null && seated && !still && person(id).job.kind === "withdraw") {
        seat.workMs += deltaMs;
        if (seat.workMs > SECONDS_PER_WITHDRAWAL * 1000) {
          seat.workMs %= SECONDS_PER_WITHDRAWAL * 1000;
          this.act(id);
          this.onWithdraw?.({ x: seat.sprite.x + 26, y: this.top - 34 });
        }
      }
      seat.hiddenMs = Math.max(0, seat.hiddenMs - deltaMs);
      const fear = Math.max(0, seat.fireMs) / FIRE_HOLD_MS;
      const tremble = calm ? 0 : turned ? 2 : 7 * fear;
      const breath = seated ? Math.sin(this.time * 0.0028 + seat.index * 2) * 0.012 : 0;
      const shows = id !== null && seat.hiddenMs === 0;
      const x = seat.middle + seat.shake.update(deltaMs) + (Math.random() - 0.5) * tremble;
      const y = this.top + SUNK + Math.max(-14, seat.hop.update(deltaMs));
      seat.sprite
        .setPosition(x, y)
        .setScale(1, 1 + breath)
        .setVisible(shows && seated);
      seat.shape.setPosition(x, y).setVisible(shows && !seated);
      this.tuck(seat.sprite);
      this.tuck(seat.shape);
      seat.sideFill.width = (seat.side0 - 2) * Math.min(1, fear);
      this.updatePanic(seat, turned, calm);
    }
  }

  /** Red light, sweat and a FIRE button you cannot miss. */
  private updatePanic(seat: Seat, turned: boolean, calm: boolean): void {
    seat.sweat.emitting = turned && !calm;
    seat.alarm.setVisible(turned);
    seat.glow.setVisible(turned && !calm);
    if (!turned) {
      seat.side.setScale(1);
      return;
    }
    const { sprite, side, glow } = seat;
    seat.sweat.setPosition(sprite.x, this.top - 52);
    const beat = calm ? 0 : Math.sin(this.time * 0.012);
    const lit = beat > 0;
    seat.alarm.setAlpha(0.3 + 0.15 * beat);
    sprite.setTint(lit ? 0xff_b4_a0 : 0xff_e8_dc);
    if (!sprite.anims.isPlaying) {
      sprite.setFrame(this.time % 1300 < 260 ? PERSON_FRAMES.shock[0]! : PERSON_FRAMES.stand);
    }
    const tight = seat.width < TIGHT;
    side
      .setScale(tight || calm ? 1 : 1.06 + 0.1 * beat, calm ? 1 : 1.06 + 0.1 * beat)
      .setFillStyle(lit ? PALETTE.gold : ALARM);
    seat.sideLabel.setTint(lit ? PALETTE.crimson : 0xff_ff_ff);
    const pulse = (this.time % 520) / 520;
    glow.setScale(1 + pulse * (tight ? 0.06 : 0.7), 1 + pulse * 0.6).setAlpha(1 - pulse);
    seat.payout.setY(this.top - (tight ? 9 : 15) + Math.round(1.6 * beat));
  }

  private showSeat(seat: Seat): void {
    const { state } = this;
    const { id, sprite, shape } = seat;
    const parts = [
      seat.name,
      seat.level,
      seat.plate,
      seat.label,
      seat.side,
      seat.sideLabel,
      seat.perk,
      seat.payout,
      seat.loyalty,
      seat.loyaltyBack,
      seat.loyaltyFill,
    ];
    if (id === null) {
      seat.standing = "gone";
      parts.forEach((part) => part.setVisible(false));
      seat.plateFill.setVisible(false);
      seat.sideZone.input!.enabled = false;
      return;
    }
    const def = person(id);
    const exit = exitOf(def);
    const place = standing(state, id);
    const seated = isIn(place);
    const turned = place === "turned";
    const tight = seat.width < TIGHT;
    const urgent = tight && turned;
    const { away, raises, served } = cronyOf(state, id);
    const { button, brief, soon } = ENDS[exit];
    const pays = severance(state, id);
    if (sprite.texture.key !== personSheet(id)) {
      sprite.stop().setTexture(personSheet(id), PERSON_FRAMES.stand);
      shape.setTexture(silhouette(this.scene, id));
    }
    if (place !== seat.standing) {
      seat.changedAt = turned ? this.time : seat.changedAt;
      seat.standing = place;
      seat.fireMs = -1;
      sprite.stop().setFrame(PERSON_FRAMES.stand).clearTint();
    }
    const word = place === "unpaid" ? "$0" : seated ? (tight && !turned ? brief : button) : "NEXT";
    const before = seat.sideLabel.text;
    seat.sideLabel.setText(urgent ? `${word} +${tightMoney(pays, 2)}` : word);
    if (urgent && seat.sideLabel.width > seat.width - 10) {
      seat.sideLabel.setText(word);
    }
    const others =
      candidates(state).length > this.seats.filter((each) => !isIn(each.standing)).length;
    const alone = !seated && !others;
    const changed = alone !== seat.alone;
    seat.alone = alone;
    if (
      changed ||
      seat.sideLabel.text !== before ||
      seat.side0 === 0 ||
      urgent === seat.plate.visible
    ) {
      this.arrange(seat);
    }
    const price = seated ? raisePrice(state, id) : personPrice(state, id);
    const ready =
      (place === "loyal" || place === "available") && price !== null && canAfford(state, price);
    if (ready && !seat.ready && !seated) {
      seat.hop.kick(3);
    }
    seat.ready = ready;
    const left = secondsLeft(state, id);
    const until = Number.isFinite(left) ? `${soon} IN ${Math.ceil(left)}` : "NO USE";
    const { ink, alarm } = lookOf(this.look).counter;
    seat.level
      .setVisible(true)
      .setText(
        urgent
          ? ""
          : seated
            ? tight
              ? `${raises + 1}`
              : `LEVEL ${raises + 1}`
            : raises > 0
              ? tight
                ? `${raises + 1}`
                : `LEVEL ${raises + 1}`
              : tight
                ? ""
                : place === "away"
                  ? "GONE"
                  : "OPEN",
      )
      .setTint(seated ? ink : alarm);
    const words = def.name.split(" ");
    const last = words.at(-1)!;
    const names = [
      def.name,
      ...(words[0] === "The" ? [] : [`${def.name[0]}. ${last}`]),
      last,
      def.first,
      def.first.replace(/^The /, ""),
    ];
    seat.name.setVisible(true).setTint(urgent ? alarm : ink);
    for (const shorter of urgent ? [until] : names) {
      seat.name.setText(shorter.toUpperCase());
      if (seat.name.width + seat.level.width <= seat.width - (tight ? 11 : 14)) {
        break;
      }
    }
    seat.plate.setVisible(!urgent);
    seat.label.setVisible(!urgent);
    const labels = turned
      ? [until]
      : place === "unpaid"
        ? [`${soon} IN ${Math.ceil(left)}`, `${Math.ceil(left)} SEC`]
        : place === "away"
          ? [`BACK IN ${clock(away)}`, clock(away)]
          : price === null
            ? ["MAX"]
            : // Four places have no room for a word, so none has one, and a price looks the same everywhere.
              [roughMoney(price)];
    seat.label.setLetterSpacing(0);
    for (const shorter of labels) {
      seat.label.setText(shorter);
      if (seat.label.width <= seat.plate.width + 1) {
        break;
      }
    }
    // The longest amounts only fit with their letters closer together.
    seat.label.setLetterSpacing(seat.label.width > seat.plate.width + 1 ? -1 : 0);
    seat.label.setTint(turned ? 0xff_ff_ff : ready ? PALETTE.brown : PALETTE.faded);
    seat.plate.setFillStyle(turned ? PALETTE.velvet : ready ? PALETTE.gold : PALETTE.dim);
    seat.plateFill
      .setVisible(turned && !urgent && Number.isFinite(left))
      .setSize(((seat.plate.width - 2) * Math.min(left, sweatFor(def))) / sweatFor(def), KEY - 2);
    const offers = canGo(def) && place !== "unpaid";
    if (!turned) {
      seat.sideLabel.setTint(seated ? (offers ? 0xff_ff_ff : PALETTE.dim) : PALETTE.gold);
      seat.side.setFillStyle(seated && offers ? FIRE_RED : PALETTE.velvet);
    }
    for (const part of [seat.side, seat.sideLabel, seat.sideZone]) {
      part.setVisible(seated || others);
    }
    seat.sideZone.input!.enabled = seated || others;
    const perk = perkOf(state, id);
    // On a silhouette it is always on two lines, so that all of it is on the dark.
    seat.perk
      .setVisible(seated || seat.hiddenMs === 0)
      .setText(
        seated ? (tight ? perk.replace("\n", " ") : perk) : raises > 0 ? `${perk}\nKEPT` : perk,
      )
      .setTint(turned ? PALETTE.red : PALETTE.gold);
    if (seat.perk.width > seat.width - 2) {
      seat.perk.setText(perk);
    }
    seat.payout.setVisible(seated && offers);
    const loyal = place === "loyal";
    seat.loyalty.setText(canGo(def) ? "LOYALTY" : "FOREVER").setVisible(loyal && !tight);
    seat.loyaltyBack.setVisible(loyal);
    seat.loyaltyFill.setVisible(loyal);
    if (!seated) {
      return;
    }
    const share = canGo(def) ? 1 - served / def.shelfLife : 1;
    seat.loyaltyFill
      .setSize((seat.loyaltyBack.width - 2) * Math.max(0, share), LOYALTY.height - 2)
      .setFillStyle(share > 0.5 ? PALETTE.green : share > 0.2 ? PALETTE.gold : PALETTE.red);
    if (tight) {
      seat.payout.setText(`+${tightMoney(pays, 2)}`);
    } else {
      seat.payout
        .setFont(turned ? "title" : "label", turned ? 20 : 8)
        .setText(`+${steadyMoney(pays)}`)
        .setY(this.top - (turned ? 15 : 8));
    }
  }

  /** Considers somebody else for an empty place. */
  private next(seat: Seat): void {
    const taken = new Set(this.seats.filter((other) => other !== seat).map(({ id }) => id));
    const all = PEOPLE.map(({ id }) => id);
    // In one order all the way round, whoever comes back meanwhile.
    const free = candidates(this.state)
      .map(({ id }) => id)
      .filter((id) => !taken.has(id))
      .toSorted((a, b) => all.indexOf(a) - all.indexOf(b));
    seat.id = free[(free.indexOf(seat.id ?? "") + 1) % free.length] ?? seat.id;
    seat.hop.value = 26;
    this.audio.play("ui-press", 0.5);
    this.showSeat(seat);
  }

  private updateHolds(seat: Seat, deltaMs: number | null): void {
    const { id } = seat;
    if (deltaMs === null || id === null) {
      seat.heldMs = -1;
      this.spare(seat);
      return;
    }
    if (seat.heldMs >= 0) {
      seat.heldMs += deltaMs;
      if (seat.heldMs > REPEAT.delay + REPEAT.every) {
        seat.heldMs -= REPEAT.every;
        if (seat.standing === "loyal") {
          this.press(id, { again: true });
        }
      }
    }
    if (seat.fireMs >= 0) {
      seat.fireMs += deltaMs;
      if (seat.fireMs >= FIRE_HOLD_MS) {
        seat.fireMs = -1;
        this.actions.fire(id);
      }
    }
  }

  /** Lets go of somebody who was about to be fired. */
  private spare(seat: Seat): void {
    if (seat.fireMs >= 0) {
      seat.fireMs = -1;
      seat.sprite.stop().setFrame(PERSON_FRAMES.stand);
    }
  }

  private seatOf(id: string): Seat | undefined {
    return this.seats.find((seat) => seat.id === id && isIn(seat.standing));
  }

  /** Some people cannot be fired. */
  private shrug(seat: Seat, id: string): void {
    const def = person(id);
    if (canGo(def)) {
      seat.shake.kick(160);
    } else {
      seat.sprite.play({ key: `${id}-shock`, repeat: 1 });
      seat.hop.kick(-60);
    }
    this.audio.play("denied", 0.45);
    this.actions.refuse(
      { x: seat.middle, y: this.top - 44 },
      exitOf(def) === "family"
        ? "YOU CANNOT FIRE FAMILY"
        : canGo(def)
          ? "ALREADY WORKING FOR FREE"
          : `YOU CANNOT FIRE ${PRONOUNS[def.they].them.toUpperCase()}`,
    );
  }

  private createSeat(index: number): Seat {
    const { scene } = this;
    const first = PEOPLE[0]!.id;
    const text = (font: "label" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint).setDepth(DEPTH.hud);
    const box = (width: number, height: number, color?: number) =>
      scene.add.rectangle(0, 0, width, height, color).setDepth(DEPTH.counter);
    const depth = DEPTH.cronies + 0.3 + index / 1000;
    const zone = (above: number) =>
      scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.hud + above)
        .setInteractive({ useHandCursor: true });
    const seat: Seat = {
      index,
      id: null,
      standing: "gone",
      x: 0,
      width: 100,
      middle: 0,
      side0: 0,
      alone: false,
      alarm: scene.add
        .rectangle(0, 0, 10, 10, ALARM)
        .setOrigin(0)
        .setDepth(DEPTH.cronies + 0.2)
        .setVisible(false),
      sprite: scene.add.sprite(0, 0, personSheet(first)).setOrigin(0.5, 1).setDepth(depth),
      shape: scene.add
        .image(0, 0, silhouette(scene, first))
        .setOrigin(0.5, 1)
        .setDepth(depth - 0.1)
        .setAlpha(0.85),
      sweat: scene.add
        .particles(0, 0, "sweat", {
          x: { min: -17, max: 17 },
          speedX: { min: -46, max: 46 },
          speedY: { min: -72, max: -20 },
          gravityY: 230,
          lifespan: 620,
          frequency: 85,
          emitting: false,
        })
        .setDepth(DEPTH.hud - 0.5),
      hop: new Spring(0, 300, 14),
      shake: new Spring(0, 900, 13),
      name: text("label-plain", PALETTE.brown),
      level: text("label-plain", PALETTE.crimson).setOrigin(1, 0),
      perk: text("label", PALETTE.gold),
      loyalty: text("label", 0xff_ff_ff).setOrigin(1, 0.5),
      loyaltyBack: box(LOYALTY.width, LOYALTY.height, PALETTE.ink)
        .setOrigin(0)
        .setDepth(DEPTH.counter + 0.1),
      loyaltyFill: box(1, LOYALTY.height - 2)
        .setOrigin(0)
        .setDepth(DEPTH.counter + 0.2),
      payout: text("label", PALETTE.green).setOrigin(1, 0.5),
      plate: box(60, KEY).setOrigin(0).setStrokeStyle(1, PALETTE.ink),
      plateFill: box(1, KEY - 2, FIRE_RED)
        .setOrigin(0)
        .setVisible(false),
      label: text("label-plain", PALETTE.crimson).setOrigin(0.5),
      glow: box(SIDE.roomy, KEY).setStrokeStyle(2, PALETTE.gold).setVisible(false),
      side: box(SIDE.roomy, KEY, FIRE_RED).setStrokeStyle(1, PALETTE.ink),
      sideFill: box(0, KEY - 2, PALETTE.gold).setOrigin(0),
      sideLabel: text("label", 0xff_ff_ff).setOrigin(0.5),
      hireZone: zone(0),
      sideZone: zone(1),
      ready: false,
      heldMs: -1,
      fireMs: -1,
      workMs: 0,
      hiddenMs: 0,
      changedAt: -Infinity,
    };
    seat.hireZone
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.tips.tap(pointer, (down) => {
          if (seat.id !== null) {
            seat.heldMs = down ? 0 : -1;
            this.press(seat.id, { asked: false });
          }
        });
      })
      .on("pointerout", () => (seat.heldMs = -1));
    seat.sideZone
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        const { id } = seat;
        if (id === null) {
          return;
        }
        if (!isIn(seat.standing)) {
          this.tips.tap(pointer, () => this.next(seat));
        } else if (seat.standing === "unpaid" || !canGo(person(id))) {
          this.tips.tap(pointer, () => this.shrug(seat, id));
        } else if (seat.standing === "turned") {
          this.tips.tap(pointer, () => this.press(id));
        } else {
          seat.fireMs = 0;
          seat.sprite.play(`${id}-shock`);
          this.audio.play("whoosh", 0.35, 0.7);
        }
      })
      .on("pointerout", () => this.spare(seat));
    this.addTips(seat);
    return seat;
  }

  private addTips(seat: Seat): void {
    const seated = (): boolean => seat.id !== null && isIn(seat.standing);
    const about = (tip: (state: GameState, id: string) => ReturnType<typeof TIPS.job>) => () =>
      seat.id === null ? { title: "", body: "" } : tip(this.state, seat.id);
    this.tips.add(
      { bounds: when(seated, seat.perk), tip: about(TIPS.job) },
      {
        bounds: when(() => seated() && seat.plate.visible, seat.name),
        tip: about(TIPS.crony),
      },
      { bounds: when(seated, seat.level), tip: about(TIPS.crony) },
      { bounds: when(seated, seat.loyalty), tip: about(TIPS.loyalty) },
      {
        bounds: () =>
          seat.loyaltyBack.visible
            ? grown(seat.loyaltyBack.getBounds())
            : seat.standing === "turned" && !seat.plate.visible
              ? boundsOf(seat.name)
              : null,
        tip: about(TIPS.loyalty),
      },
      { bounds: when(seated, seat.payout), tip: about(TIPS.fire) },
      {
        bounds: () => (seat.plate.visible ? seat.plate.getBounds() : null),
        tip: about(TIPS.hire),
        press: true,
      },
      {
        bounds: () => (seat.standing === "loyal" ? seat.side.getBounds() : null),
        tip: about(TIPS.fire),
        heldToUse: true,
      },
      {
        bounds: () =>
          seat.standing === "turned" || seat.standing === "unpaid" ? seat.side.getBounds() : null,
        tip: about(TIPS.fire),
        press: true,
      },
      {
        bounds: when(() => !seated(), seat.sideLabel),
        tip: () => TIPS.next(this.state),
        press: true,
      },
    );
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
