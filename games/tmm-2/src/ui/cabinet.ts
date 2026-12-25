import type Phaser from "phaser";
import { PALETTE, PERSON_FRAMES, personSheet } from "../art/art.ts";
import { counterKey, lipKey, look, FIRST_LOOK } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import type { AudioDirector } from "../audio/director.ts";
import { saving, TIPS } from "../content/tips.ts";
import { PEOPLE, person, SECONDS_PER_WITHDRAWAL, sweatFor } from "../economy/cabinet.ts";
import type { Exit } from "../economy/cabinet.ts";
import {
  applicants,
  boost,
  canAfford,
  member,
  personPrice,
  rates,
  secondsLeft,
  severance,
  standing,
} from "../economy/economy.ts";
import type { GameState, Standing } from "../economy/economy.ts";
import { clock, factor, steadyMoney, tightMoney, tightRate } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";

import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { cabinet as tidings } from "../mechanics/cabinet/model.ts";
import { boundsOf } from "./tips.ts";
import type { Tips } from "./tips.ts";

const COUNTER = 30;
/** People are cut off at the waist, so they stand this deep behind the counter. */
const SUNK = 9;
const SEAT = { max: 142, person: 70, height: 84 };
const KEY = 14;
const SIDE = { roomy: 36, tight: 26 };
/** One narrower than this has no room to spare, so its button is only as wide as its word. */
const CRAMPED = 66;
/** A seat narrower than this keeps its words short, and puts them over the person's chest. */
const TIGHT = 110;
const FIRE_HOLD_MS = 700;
const REPEAT = { delay: 380, every: 95 };
const EMPTY_SEAT = 0x1e_10_18;
const LOYALTY = { width: 42, height: 5 };
/** Bars come down on whoever takes the fall. */
const CELL = { bars: 7, width: 64, height: 62 };
const FIRE_RED = 0xa8_12_1e;
const ALARM = 0xff_2a_1a;
/** Someone who flips talks to the press this long before walking out. */
const PRESS_MS = 2600;

/** The button that gets rid of them, what it says in a tight seat, and what happens if you never press it. */
const ENDS: Readonly<Record<Exit, { button: string; brief?: string; soon: string }>> = {
  fired: { button: "FIRE", soon: "FLIPS" },
  promoted: { button: "PROMOTE", brief: "UP", soon: "FLIPS" },
  fall: { button: "FIRE", soon: "JAIL" },
  stiffed: { button: "STIFF", soon: "DONE" },
  fades: { button: "FIRE", soon: "" },
  family: { button: "FIRE", soon: "" },
};

interface Seat {
  index: number;
  /** Who is in it, or who is being considered for it. */
  id: string;
  standing: Standing;
  x: number;
  width: number;
  /** Where whoever is in it stands. */
  middle: number;
  side0: number;
  sprite: Phaser.GameObjects.Sprite;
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
  /** Counts down while the last person in the seat is still making a scene in front of it. */
  hiddenMs: number;
}

interface Actions {
  /** False when the check bounced. */
  hire: (id: string, seat: number) => boolean;
  fire: (id: string) => void;
  /** Says why a press did nothing. */
  refuse: (at: Point, why: string) => void;
  /** Whether to keep still. People who leave then fade away where they stand. */
  calm: () => boolean;
  /** Says what somebody just did for you, or to you. */
  boast: (at: Point, what: string, good: boolean) => void;
}

const inOffice = (place: Standing): boolean =>
  place === "loyal" || place === "turned" || place === "unpaid";

const when = (test: () => boolean, label: Phaser.GameObjects.BitmapText) => () =>
  test() ? boundsOf(label) : null;

/** A thin bar is hard to point at. */
const grown = ({ x, y, width, height }: Rect): Rect => ({ x, y: y - 2, width, height: height + 4 });

/** His people, behind the counter. Tap one to hire or promote, hold FIRE to get rid of them. */
export class Cabinet {
  onWithdraw: ((at: Point) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly actions: Actions;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly lip: Phaser.GameObjects.TileSprite;
  private readonly sign: Phaser.GameObjects.Rectangle;
  private readonly signText: Phaser.GameObjects.BitmapText;
  private readonly seats: Array<Seat>;
  private state: GameState;
  private top = 0;
  private spot: { rect: Rect; from: number } | null = null;
  private told: number;
  private printed = look(FIRST_LOOK).counter;
  private time = 0;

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
    this.counter = scene.add
      .tileSprite(0, 0, 10, COUNTER, counterKey(FIRST_LOOK))
      .setOrigin(0)
      .setDepth(DEPTH.counter);
    this.lip = scene.add
      .tileSprite(0, 0, 10, 7, lipKey(FIRST_LOOK))
      .setOrigin(0)
      .setDepth(DEPTH.counter);
    this.sign = scene.add
      .rectangle(0, 0, 10, 12, PALETTE.gold)
      .setStrokeStyle(1, PALETTE.ink)
      .setDepth(DEPTH.hud);
    this.signText = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setTint(PALETTE.brown)
      .setDepth(DEPTH.hud);
    this.createAnimations();
    this.seats = state.seats.map((_, i) => this.createSeat(i));
    this.told = tidings.of(state).told?.n ?? 0;
    tips.add({ bounds: () => boundsOf(this.signText), tip: () => TIPS.seats(this.state) });
  }

  /** Changes the counter, and the colours of what is printed on it. */
  dress(id: EraId): void {
    const { counter, plate } = look(id);
    this.printed = counter;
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
    const room = rect.x + rect.width - from;
    const width = Math.min(SEAT.max, Math.floor(room / this.seats.length));
    const middle = Math.round(from + (width * this.seats.length) / 2);
    this.sign.setPosition(middle, rect.y - 9);
    this.signText.setPosition(middle, rect.y - 9);
    for (const seat of this.seats) {
      seat.x = from + seat.index * width;
      seat.width = width;
      seat.hireZone.setPosition(seat.x, rect.y).setSize(width, rect.height);
      this.arrange(seat);
    }
  }

  /** Lays one seat out for its width. In a tight one, FIRE takes up the whole row once they turn. */
  private arrange(seat: Seat): void {
    const { x, width } = seat;
    const y = this.top;
    const tight = width < TIGHT;
    const urgent = tight && seat.standing === "turned";
    const cramped = width < CRAMPED;
    const edge = cramped ? 2 : 3;
    const right = x + width - (tight ? edge : 5);
    const word = cramped ? Math.ceil(seat.sideLabel.width) + 1 : SIDE.tight;
    const wide = urgent ? width - 6 : tight ? word : SIDE.roomy;
    seat.middle = tight ? x + Math.round(width / 2) : x + SEAT.person / 2;
    seat.side0 = wide;
    seat.alarm
      .setPosition(x + 1, y - SEAT.height + COUNTER + 2)
      .setSize(width - (tight ? 2 : 4), SEAT.height - COUNTER);
    seat.name.setPosition(x + 3, y + 5);
    seat.level.setPosition(right, y + 5);
    seat.loyalty.setPosition(right, y - 25);
    if (tight) {
      seat.perk
        .setOrigin(0.5, 1)
        .setCenterAlign()
        .setLineSpacing(-4)
        .setPosition(seat.middle, y - 13);
      seat.payout.setOrigin(0.5).setPosition(seat.middle, y - 9);
      seat.loyaltyBack.setPosition(x + 3, y - 3).setSize(width - 6, LOYALTY.height);
    } else {
      seat.perk.setPosition(right, y - 42);
      seat.payout.setPosition(right, y - 8);
      seat.loyaltyBack.setPosition(right - LOYALTY.width, y - 19);
    }
    seat.loyaltyFill.setPosition(seat.loyaltyBack.x + 1, seat.loyaltyBack.y + 1);
    const side = right - wide / 2;
    const row = y + 15;
    seat.glow.setPosition(side, row + KEY / 2).setSize(wide, KEY);
    seat.side.setPosition(side, row + KEY / 2).setSize(wide, KEY);
    seat.sideFill.setPosition(right - wide + 1, row + 1);
    seat.sideLabel.setPosition(side, row + KEY / 2);
    const plate = Math.max(1, right - wide - (cramped ? 1 : 3) - (x + edge));
    seat.plate
      .setPosition(x + edge, row)
      .setSize(plate, KEY)
      .setVisible(!urgent);
    seat.plateFill.setPosition(x + edge + 1, row + 1);
    seat.label.setPosition(x + edge + plate / 2, row + KEY / 2).setVisible(!urgent);
    seat.sideZone.setPosition(right - wide - 1, y + 10).setSize(wide + 6, COUNTER - 10);
  }

  /** Brings in the chairs a new era comes with. */
  private furnish(count: number): void {
    if (this.seats.length >= count) {
      return;
    }
    while (this.seats.length < count) {
      this.seats.push(this.createSeat(this.seats.length));
    }
    if (this.spot) {
      this.place(this.spot.rect, this.spot.from);
    }
  }

  show(state: GameState): void {
    this.state = state;
    this.furnish(state.seats.length);
    this.hear(state);
    for (const seat of this.seats) {
      seat.id = state.seats[seat.index] ?? this.candidate(seat);
    }
    for (const seat of this.seats) {
      this.showSeat(seat);
    }
    const waiting = applicants(state).filter(
      ({ id }) => standing(state, id) === "available",
    ).length;
    const taken = state.seats.filter((id) => id !== null).length;
    this.signText.setText(
      `SEATS ${taken}/${this.seats.length}${taken === this.seats.length && waiting > 0 ? ` - ${waiting} WAITING` : ""}`,
    );
    this.sign.setSize(this.signText.width + 12, 12).setOrigin(0.5);
  }

  /** Shows what somebody did about something they heard. */
  private hear(state: GameState): void {
    const { told } = tidings.of(state);
    if (!told || told.n === this.told) {
      return;
    }
    this.told = told.n;
    this.act(told.id);
    const { x, y } = this.head(told.id);
    const longer = told.seconds > 0;
    this.actions.boast(
      { x, y: y - 14 },
      `FRENZY ${longer ? "+" : "-"}${Math.abs(told.seconds)} SEC`,
      longer,
    );
  }

  /** Hires, promotes, or says why not. The keyboard comes here too. */
  press(id: string, repeat = false): void {
    const seated = this.seatOf(id);
    const place = standing(this.state, id);
    const open =
      this.seats.find((each) => each.id === id && !inOffice(each.standing)) ??
      this.seats.find((each) => !inOffice(each.standing));
    const seat = seated ?? open;
    const def = person(id);
    const them = def.they === "he" ? "HIM" : "HER";
    const { button } = ENDS[def.exit];
    const why =
      place === "turned"
        ? `${button} ${them}!`
        : place === "unpaid"
          ? "WORKING FOR FREE"
          : place === "away"
            ? "NOT TAKING YOUR CALLS"
            : seat
              ? null
              : "NO SEATS! FIRE SOMEBODY";
    if (repeat && (why || !canAfford(this.state, personPrice(this.state, id)))) {
      return;
    }
    if (!why && seat && this.actions.hire(id, seat.index)) {
      this.audio.play("ui-press", 0.5);
      return;
    }
    const at = seat ?? this.seats[0]!;
    at.heldMs = -1;
    at.shake.kick(200);
    if (why) {
      this.audio.play("denied", 0.45);
      const x = seat ? seat.x + seat.width / 2 : this.sign.x;
      this.actions.refuse({ x, y: this.top - 40 }, why);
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

  head(id: string): Point {
    const seat = this.seats.find((each) => each.id === id) ?? this.seats[0]!;
    return { x: seat.middle, y: this.top - 42 };
  }

  /** Launches someone out of the building, screaming. */
  eject(id: string): void {
    const seat = this.seatOf(id);
    const { width, height } = this.scene.scale;
    const from = this.head(id);
    const body = this.scene.add
      .sprite(from.x, from.y + 6, personSheet(id))
      .setDepth(DEPTH.ejected)
      .play(`${id}-fly`);
    if (seat) {
      seat.fireMs = -1;
      seat.sprite.stop();
      seat.hiddenMs = 900;
    }
    if (this.actions.calm()) {
      this.fade(body, 900);
      return;
    }
    const away = from.x > width / 2 ? -1 : 1;
    this.scene.tweens.add({
      targets: body,
      scale: 2.2,
      duration: 620,
      ease: "Quad.easeOut",
    });
    this.scene.tweens.add({ targets: body, x: from.x + away * width * 0.45, duration: 1500 });
    this.scene.tweens.add({ targets: body, angle: away * 900, delay: 260, duration: 1300 });
    this.scene.tweens.chain({
      targets: body,
      tweens: [
        { y: height * 0.2, duration: 620, ease: "Cubic.easeOut" },
        { y: height + 120, duration: 800, ease: "Quad.easeIn" },
      ],
      onComplete: () => body.destroy(),
    });
  }

  /** Tells the press everything, then walks out. */
  betray(id: string, index: number): void {
    const { scene } = this;
    const seat = this.seats[index]!;
    const x = seat.middle;
    const y = this.top + SUNK;
    seat.hiddenMs = PRESS_MS + 300;
    seat.fireMs = -1;
    const body = scene.add
      .sprite(x, y, personSheet(id))
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cabinet)
      .play({ key: `${id}-act`, repeat: -1 });
    const mics = scene.add
      .image(x, y + 30, "mics")
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cabinet);
    scene.tweens.add({ targets: mics, y: this.top + 2, duration: 220, ease: "Back.easeOut" });
    for (let i = 0; i < 12; i++) {
      scene.time.delayedCall(120 + i * 170 + Math.random() * 90, () => {
        const bulb = scene.add
          .star(
            x + (Math.random() - 0.5) * 100,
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
    scene.tweens.add({ targets: mics, y: y + 40, delay: PRESS_MS - 500, duration: 260 });
    scene.tweens.add({
      targets: body,
      y: y + 74,
      delay: PRESS_MS - 250,
      duration: 480,
      ease: "Back.easeIn",
      onComplete: () => {
        body.destroy();
        mics.destroy();
      },
    });
  }

  /** Kicked upstairs: straight up, on a ray of light, waving, and behind the banner so it can be read. */
  promote(id: string, index: number): void {
    const { scene } = this;
    const seat = this.seats[index]!;
    seat.fireMs = -1;
    seat.sprite.stop();
    seat.hiddenMs = 1900;
    const y = this.top + SUNK;
    const light = scene.add
      .rectangle(seat.middle, this.top, 54, scene.scale.height, 0xff_f2_b0, 0.5)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cabinet - 0.2);
    const body = scene.add
      .sprite(seat.middle, y, personSheet(id))
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.banner - 1)
      .play({ key: `${id}-act`, repeat: -1 });
    scene.tweens.add({
      targets: light,
      alpha: 0,
      scaleX: 0.2,
      delay: 1500,
      duration: 500,
      onComplete: () => light.destroy(),
    });
    if (this.actions.calm()) {
      this.fade(body, 1200);
      return;
    }
    scene.tweens.add({
      targets: body,
      y: -20,
      delay: 250,
      duration: 2000,
      ease: "Quad.easeIn",
      onComplete: () => body.destroy(),
    });
  }

  private fade(who: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container, delay: number): void {
    this.scene.tweens.add({
      targets: who,
      alpha: 0,
      delay,
      duration: 500,
      onComplete: () => who.destroy(),
    });
  }

  /** The bars come down, and then the whole cell does. */
  jail(id: string, index: number): void {
    const { scene } = this;
    const seat = this.seats[index]!;
    seat.fireMs = -1;
    seat.hiddenMs = PRESS_MS + 300;
    const floor = this.top + SUNK;
    const cell = scene.add.container(seat.middle, floor).setDepth(DEPTH.cabinet);
    const body = scene.add.sprite(0, 0, personSheet(id)).setOrigin(0.5, 1).play(`${id}-shock`);
    const calm = this.actions.calm();
    const bars = scene.add.container(0, calm ? 0 : -160);
    const step = CELL.width / (CELL.bars - 1);
    for (let i = 0; i < CELL.bars; i++) {
      const x = Math.round(i * step - CELL.width / 2);
      bars.add([
        scene.add.rectangle(x, 0, 4, CELL.height, PALETTE.ink).setOrigin(0.5, 1),
        scene.add.rectangle(x, 0, 2, CELL.height, 0x9a_a4_b0).setOrigin(0.5, 1),
      ]);
    }
    bars.add(
      scene.add
        .rectangle(0, -CELL.height, CELL.width + 6, 5, 0x6a_74_80)
        .setStrokeStyle(1, PALETTE.ink),
    );
    cell.add([body, bars]);
    if (calm) {
      this.fade(cell, PRESS_MS - 400);
      return;
    }
    scene.tweens.add({ targets: bars, y: 0, duration: 260, ease: "Quad.easeIn" });
    scene.tweens.add({
      targets: cell,
      y: floor + 84,
      delay: PRESS_MS - 400,
      duration: 700,
      ease: "Quad.easeIn",
      onComplete: () => cell.destroy(),
    });
  }

  /** Runs out of whatever was keeping them up, and slides down behind the counter. */
  collapse(id: string, index: number): void {
    const { scene } = this;
    const seat = this.seats[index]!;
    seat.fireMs = -1;
    seat.hiddenMs = 1900;
    const y = this.top + SUNK;
    const body = scene.add
      .sprite(seat.middle, y, personSheet(id), PERSON_FRAMES.shock[0])
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.cabinet)
      .play({ key: `${id}-shock`, frameRate: 3, repeat: 0 });
    if (this.actions.calm()) {
      this.fade(body, 1200);
      return;
    }
    scene.tweens.add({
      targets: body,
      y: y + 70,
      delay: 1200,
      duration: 500,
      ease: "Quad.easeIn",
      onComplete: () => body.destroy(),
    });
  }

  update(deltaMs: number): void {
    this.time += deltaMs;
    const pressed = this.scene.input.manager.pointers.some((pointer) => pointer.isDown);
    for (const seat of this.seats) {
      this.updateHolds(seat, pressed ? deltaMs : null);
      const def = person(seat.id);
      const seated = inOffice(seat.standing);
      const turned = seat.standing === "turned";
      if (seated && def.job.kind === "withdraw") {
        seat.workMs += deltaMs;
        if (seat.workMs > SECONDS_PER_WITHDRAWAL * 1000) {
          seat.workMs %= SECONDS_PER_WITHDRAWAL * 1000;
          this.act(seat.id);
          this.onWithdraw?.({ x: seat.sprite.x + 26, y: this.top - 34 });
        }
      }
      seat.hiddenMs = Math.max(0, seat.hiddenMs - deltaMs);
      const fear = Math.max(0, seat.fireMs) / FIRE_HOLD_MS;
      const tremble = turned ? 2 : 7 * fear;
      const breath = seated ? Math.sin(this.time * 0.0028 + seat.index * 2) * 0.012 : 0;
      seat.sprite
        .setPosition(
          seat.middle + seat.shake.update(deltaMs) + (Math.random() - 0.5) * tremble,
          this.top + SUNK + Math.max(-14, seat.hop.update(deltaMs)),
        )
        .setScale(1, 1 + breath)
        .setVisible(seat.hiddenMs === 0);
      seat.sideFill.width = (seat.side0 - 2) * Math.min(1, fear);
      this.updatePanic(seat, turned);
    }
  }

  /** Red light, sweat and a FIRE button you cannot miss. */
  private updatePanic(seat: Seat, turned: boolean): void {
    seat.sweat.emitting = turned;
    seat.alarm.setVisible(turned);
    seat.glow.setVisible(turned);
    if (!turned) {
      seat.side.setScale(1);
      return;
    }
    seat.sweat.setPosition(seat.sprite.x, this.top - 52);
    const beat = Math.sin(this.time * 0.012);
    const lit = beat > 0;
    seat.alarm.setAlpha(0.2 + 0.2 * beat);
    seat.sprite.setTint(lit ? 0xff_b4_a0 : 0xff_e8_dc);
    if (!seat.sprite.anims.isPlaying) {
      seat.sprite.setFrame(this.time % 1300 < 260 ? PERSON_FRAMES.shock[0]! : PERSON_FRAMES.stand);
    }
    seat.side
      .setScale(seat.width < TIGHT ? 1 : 1.06 + 0.1 * beat, 1.06 + 0.1 * beat)
      .setFillStyle(lit ? PALETTE.gold : ALARM);
    seat.glow.setScale(1 + ((this.time % 520) / 520) * 0.7, 1 + ((this.time % 520) / 520) * 1.1);
    seat.glow.setAlpha(1 - (this.time % 520) / 520);
    seat.payout.setY(this.top - (seat.width < TIGHT ? 9 : 15) + Math.round(1.6 * beat));
  }

  private showSeat(seat: Seat): void {
    const { state } = this;
    const { id, sprite } = seat;
    const def = person(id);
    const place = standing(state, id);
    const seated = inOffice(place);
    const turned = place === "turned";
    const { level, away } = member(state, id);
    if (sprite.texture.key !== personSheet(id)) {
      sprite.stop().setTexture(personSheet(id), PERSON_FRAMES.stand);
    }
    const { button, brief = button, soon } = ENDS[def.exit];
    const act = seat.width < TIGHT && !turned ? brief : button;
    const word = place === "unpaid" ? "$0" : seated ? act : "NEXT";
    const moved = place !== seat.standing || word !== seat.sideLabel.text;
    seat.sideLabel.setText(word);
    if (place !== seat.standing) {
      seat.standing = place;
      seat.fireMs = -1;
      sprite.stop().setFrame(PERSON_FRAMES.stand);
    }
    if (moved) {
      this.arrange(seat);
    }
    if (place === "loyal" || place === "unpaid") {
      sprite.clearTint().setAlpha(1);
    } else if (!seated) {
      sprite.setTint(EMPTY_SEAT).setAlpha(0.8);
    }
    const price = personPrice(state, id);
    const ready = (place === "loyal" || place === "available") && canAfford(state, price);
    if (ready && !seat.ready && !seated) {
      seat.hop.kick(3);
    }
    seat.ready = ready;
    const tight = seat.width < TIGHT;
    const urgent = tight && turned;
    const left = secondsLeft(state, id);
    const until = Number.isFinite(left) ? `${soon} IN ${Math.ceil(left)}` : "NO USE";
    const unit = def.level.toUpperCase();
    seat.level
      .setText(
        urgent
          ? ""
          : seated
            ? tight
              ? `${level}`
              : `${unit} ${level}`
            : tight
              ? ""
              : place === "away"
                ? "GONE"
                : "OPEN",
      )
      .setTint(seated ? this.printed.ink : this.printed.alarm);
    const words = def.name.split(" ");
    const [initial, last] = [def.name[0], words.at(-1)!];
    const names = [
      def.name,
      ...(initial === "T" && words[0] === "The" ? [] : [`${initial}. ${last}`]),
      last,
      def.first,
      def.first.replace(/^The /, ""),
    ];
    seat.name.setTint(urgent ? this.printed.alarm : this.printed.ink);
    for (const shorter of urgent ? [until] : names) {
      seat.name.setText(shorter.toUpperCase());
      if (seat.name.width + seat.level.width <= seat.width - (tight ? 8 : 14)) {
        break;
      }
    }
    const deed = def.deeds?.[level]?.name ?? def.level;
    const verb = seated ? deed : level > 0 ? "Rehire" : "Hire";
    seat.label.setText(
      turned
        ? until
        : place === "unpaid"
          ? `${soon} IN ${Math.ceil(left)}`
          : place === "away"
            ? `BACK IN ${clock(away)}`
            : `${verb.toUpperCase()} ${tightMoney(price)}`,
    );
    const shorts =
      place === "away"
        ? [clock(away)]
        : place === "unpaid"
          ? [`${Math.ceil(left)} SEC`]
          : [
              `ADD ${tightMoney(price)}`,
              tightMoney(price),
              tightMoney(price, 2),
              tightMoney(price, 1),
            ];
    for (const shorter of shorts) {
      if (seat.label.width > seat.plate.width - 1) {
        seat.label.setText(shorter);
      }
    }
    seat.label.setTint(turned ? 0xff_ff_ff : ready ? PALETTE.brown : PALETTE.faded);
    seat.plate.setFillStyle(turned ? PALETTE.velvet : ready ? PALETTE.gold : PALETTE.dim);
    seat.plateFill
      .setVisible(turned && !urgent && Number.isFinite(left))
      .setSize(((seat.plate.width - 2) * Math.min(left, sweatFor(def))) / sweatFor(def), KEY - 2);
    seat.sideLabel.setTint(turned ? 0xff_ff_ff : seated ? 0xff_ff_ff : PALETTE.gold);
    seat.side.setFillStyle(
      seated && place !== "unpaid" && def.exit !== "family" ? FIRE_RED : PALETTE.velvet,
    );
    const shows = [seat.side, seat.sideLabel, seat.sideZone];
    for (const part of shows) {
      part.setVisible(
        seated || applicants(state).length > state.seats.filter((each) => each === null).length,
      );
    }
    seat.perk.setVisible(seated);
    seat.payout.setVisible(seated && place !== "unpaid" && def.exit !== "family");
    const loyal = place === "loyal";
    seat.loyalty.setText(def.exit === "family" ? "FAMILY" : "LOYALTY").setVisible(loyal && !tight);
    seat.loyaltyBack.setVisible(loyal);
    seat.loyaltyFill.setVisible(loyal);
    if (!seated) {
      return;
    }
    const perk = this.perk(id);
    seat.perk.setText(tight ? perk.replace("\n", " ") : perk);
    if (seat.perk.width > seat.width - 2) {
      seat.perk.setText(perk);
    }
    seat.perk.setTint(turned ? PALETTE.red : PALETTE.gold);
    const share = Number.isFinite(def.shelfLife) ? 1 - member(state, id).served / def.shelfLife : 1;
    seat.loyaltyFill
      .setSize((seat.loyaltyBack.width - 2) * Math.max(0, share), LOYALTY.height - 2)
      .setFillStyle(share > 0.5 ? PALETTE.green : share > 0.2 ? PALETTE.gold : PALETTE.red);
    const payout = `+${steadyMoney(severance(state, id))}`;
    if (tight) {
      seat.payout.setText(`+${tightMoney(severance(state, id), 2)}`);
    } else if (turned) {
      seat.payout
        .setFont("title", 20)
        .setText(payout)
        .setY(this.top - 15);
    } else {
      seat.payout
        .setFont("label", 8)
        .setText(payout)
        .setY(this.top - 8);
    }
  }

  private perk(id: string): string {
    const def = person(id);
    const { job } = def;
    const { level } = member(this.state, id);
    const turned = standing(this.state, id) === "turned";
    if (job.kind === "withdraw") {
      const { withdrawal } = rates(this.state);
      const amount = tightRate(Math.abs(withdrawal) / SECONDS_PER_WITHDRAWAL).replace("/", "\n/");
      return withdrawal < 0 ? `-${amount}` : amount;
    }
    if (job.kind === "frenzy") {
      return `${job.label}\n${turned ? "-" : "+"}${job.seconds * level} SEC`;
    }
    const times = boost(this.state, def);
    if (turned && times === 1) {
      return "NO HELP";
    }
    if (job.kind === "cuts") {
      return `${job.label}\n${times < 1 ? `+${Math.round((1 / times - 1) * 100)}` : `-${saving(times).slice(0, -1)}`}%`;
    }
    return `${job.label}\n${times < 1 ? `-${Math.round((1 - times) * 100)}%` : factor(times)}`;
  }

  /** Keeps considering the same person for an empty seat until they take one. */
  private candidate(seat: Seat): string {
    const taken = new Set(
      this.seats.filter((other) => other !== seat).map((other) => this.occupant(other)),
    );
    const free = applicants(this.state).map(({ id }) => id);
    const wanted = seat.standing === "available" || seat.standing === "away" ? seat.id : null;
    if (wanted && free.includes(wanted) && !taken.has(wanted)) {
      return wanted;
    }
    return free.find((id) => !taken.has(id)) ?? seat.id;
  }

  private occupant({ index, id }: Seat): string {
    return this.state.seats[index] ?? id;
  }

  /** Considers somebody else for an empty seat. */
  private next(seat: Seat): void {
    const taken = new Set(
      this.seats.filter((other) => other !== seat).map((other) => this.occupant(other)),
    );
    const free = applicants(this.state)
      .map(({ id }) => id)
      .filter((id) => !taken.has(id));
    seat.id = free[(free.indexOf(seat.id) + 1) % free.length] ?? seat.id;
    seat.hop.value = 26;
    this.audio.play("ui-press", 0.5);
    this.showSeat(seat);
  }

  private updateHolds(seat: Seat, deltaMs: number | null): void {
    if (deltaMs === null) {
      seat.heldMs = -1;
      this.spare(seat);
      return;
    }
    if (seat.heldMs >= 0) {
      seat.heldMs += deltaMs;
      if (seat.heldMs > REPEAT.delay + REPEAT.every) {
        seat.heldMs -= REPEAT.every;
        this.press(seat.id, true);
      }
    }
    if (seat.fireMs >= 0) {
      seat.fireMs += deltaMs;
      if (seat.fireMs >= FIRE_HOLD_MS) {
        seat.fireMs = -1;
        this.actions.fire(seat.id);
      }
    }
  }

  /** Lets go of someone who was about to be fired. */
  private spare(seat: Seat): void {
    if (seat.fireMs >= 0) {
      seat.fireMs = -1;
      seat.sprite.stop().setFrame(PERSON_FRAMES.stand);
    }
  }

  private seatOf(id: string): Seat | undefined {
    return this.seats[this.state.seats.indexOf(id)];
  }

  private createAnimations(): void {
    const { anims, textures } = this.scene;
    const { act, shock, stand } = PERSON_FRAMES;
    for (const { id } of PEOPLE) {
      const sheet = personSheet(id);
      if (!textures.exists(sheet)) {
        continue;
      }
      anims.create({
        key: `${id}-act`,
        frames: anims.generateFrameNumbers(sheet, { frames: [...act, stand] }),
        frameRate: 9,
      });
      anims.create({
        key: `${id}-shock`,
        frames: anims.generateFrameNumbers(sheet, { frames: shock }),
        frameRate: 10,
        repeat: -1,
      });
      anims.create({
        key: `${id}-fly`,
        frames: anims.generateFrameNumbers(sheet, { frames: shock.slice(1) }),
        frameRate: 10,
        repeat: -1,
      });
    }
  }

  private createSeat(index: number): Seat {
    const { scene } = this;
    const text = (font: "label" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint).setDepth(DEPTH.hud);
    const box = (width: number, height: number, colour?: number) =>
      scene.add.rectangle(0, 0, width, height, colour).setDepth(DEPTH.counter);
    const { seats } = this.state;
    const empty = seats.slice(0, index).filter((each) => each === null).length;
    const id = seats[index] ?? (applicants(this.state)[empty] ?? PEOPLE[0]!).id;
    const seat: Seat = {
      index,
      id,
      standing: "available",
      x: 0,
      width: 100,
      middle: 0,
      side0: SIDE.roomy,
      alarm: scene.add
        .rectangle(0, 0, 10, 10, ALARM)
        .setOrigin(0)
        .setDepth(DEPTH.cabinet - 0.5)
        .setVisible(false),
      sprite: scene.add.sprite(0, 0, personSheet(id)).setOrigin(0.5, 1).setDepth(DEPTH.cabinet),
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
      perk: text("label", PALETTE.gold).setOrigin(1, 0.5).setRightAlign(),
      loyalty: text("label", 0xff_ff_ff).setOrigin(1, 0.5).setText("LOYALTY"),
      loyaltyBack: box(LOYALTY.width, LOYALTY.height, PALETTE.ink).setOrigin(0),
      loyaltyFill: box(1, LOYALTY.height - 2).setOrigin(0),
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
      hireZone: scene.add.zone(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.hud),
      sideZone: scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.hud + 1),
      ready: false,
      heldMs: -1,
      fireMs: -1,
      workMs: 0,
      hiddenMs: 0,
    };
    seat.hireZone
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.tips.tap(pointer, (down) => {
          seat.heldMs = down ? 0 : -1;
          this.press(seat.id);
        });
      })
      .on("pointerout", () => (seat.heldMs = -1));
    seat.sideZone
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        const { exit } = person(seat.id);
        if (!inOffice(seat.standing)) {
          this.tips.tap(pointer, () => this.next(seat));
        } else if (seat.standing === "unpaid" || exit === "family") {
          this.tips.tap(pointer, () => this.shrug(seat));
        } else if (seat.standing === "turned") {
          this.tips.tap(pointer, () => this.actions.fire(seat.id));
        } else {
          seat.fireMs = 0;
          seat.sprite.play(`${seat.id}-shock`);
          this.audio.play("whoosh", 0.35, 0.7);
        }
      })
      .on("pointerout", () => this.spare(seat));
    this.addTips(seat);
    return seat;
  }

  /** Some people cannot be fired. The children take it as a compliment. */
  private shrug(seat: Seat): void {
    const family = person(seat.id).exit === "family";
    if (family) {
      seat.sprite.play({ key: `${seat.id}-shock`, repeat: 1 });
      seat.hop.kick(-60);
    } else {
      seat.shake.kick(160);
    }
    this.audio.play("denied", 0.45);
    this.audio.speak(person(seat.id).farewell);
    const x = Math.max(this.seats[0]!.x + 60, seat.middle);
    this.actions.refuse(
      { x, y: this.top - 40 },
      family ? "YOU CANNOT FIRE FAMILY" : "ALREADY WORKING FOR FREE",
    );
  }

  private addTips(seat: Seat): void {
    const seated = (): boolean => inOffice(seat.standing);
    const about = (tip: (state: GameState, id: string) => ReturnType<typeof TIPS.perk>) => () =>
      tip(this.state, seat.id);
    this.tips.add(
      { bounds: when(seated, seat.perk), tip: about(TIPS.perk) },
      { bounds: when(seated, seat.level), tip: about(TIPS.level) },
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
      { bounds: when(seated, seat.payout), tip: about(TIPS.payout) },
      {
        bounds: () =>
          seat.standing === "turned" && seat.plate.visible ? seat.plate.getBounds() : null,
        tip: about(TIPS.loyalty),
      },
      {
        bounds: () => (seat.standing === "turned" ? null : seat.plate.getBounds()),
        tip: about(TIPS.hire),
        press: true,
      },
      {
        bounds: () => (seat.standing === "loyal" ? seat.side.getBounds() : null),
        tip: about(TIPS.fire),
        heldToUse: true,
      },
      {
        bounds: () => (seat.standing === "turned" ? seat.side.getBounds() : null),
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
}
