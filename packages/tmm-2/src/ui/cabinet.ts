import type Phaser from "phaser";
import { PALETTE, PERSON_FRAMES, personSheet } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import { PEOPLE, SECONDS_PER_WITHDRAWAL } from "../economy/cabinet.ts";
import type { PersonDef } from "../economy/cabinet.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";

const COUNTER = 30;
/** People are cut off at the waist, so they stand this deep behind the counter. */
const SUNK = 9;
const SEAT = { max: 142, person: 70 };
const KEY = 14;
const FIRE_WIDTH = 36;
const FIRE_HOLD_MS = 700;
const REPEAT = { delay: 380, every: 95 };
const EMPTY_SEAT = 0x1e_10_18;

export interface SeatFace {
  level: number;
  price: string;
  ready: boolean;
  /** What they do for you right now. */
  perk: string;
  severance: string;
}

interface Seat {
  def: PersonDef;
  x: number;
  width: number;
  sprite: Phaser.GameObjects.Sprite;
  hop: Spring;
  shake: Spring;
  name: Phaser.GameObjects.BitmapText;
  level: Phaser.GameObjects.BitmapText;
  perk: Phaser.GameObjects.BitmapText;
  severance: Phaser.GameObjects.BitmapText;
  plate: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.BitmapText;
  firePlate: Phaser.GameObjects.Rectangle;
  fireFill: Phaser.GameObjects.Rectangle;
  fireLabel: Phaser.GameObjects.BitmapText;
  hireZone: Phaser.GameObjects.Zone;
  fireZone: Phaser.GameObjects.Zone;
  filled: boolean;
  ready: boolean;
  heldMs: number;
  fireMs: number;
  workMs: number;
}

/** His people, behind the counter. Tap one to hire or promote, hold FIRE to get rid of them. */
export class Cabinet {
  onWithdraw: ((at: Point) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly hire: (id: string) => boolean;
  private readonly fire: (id: string) => void;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly lip: Phaser.GameObjects.TileSprite;
  private readonly seats: ReadonlyArray<Seat>;
  private top = 0;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    actions: { hire: (id: string) => boolean; fire: (id: string) => void },
  ) {
    this.scene = scene;
    this.audio = audio;
    this.hire = actions.hire;
    this.fire = actions.fire;
    this.counter = scene.add
      .tileSprite(0, 0, 10, COUNTER, "marble")
      .setOrigin(0)
      .setDepth(DEPTH.counter);
    this.lip = scene.add.tileSprite(0, 0, 10, 7, "lip").setOrigin(0).setDepth(DEPTH.counter);
    this.seats = PEOPLE.map((def) => this.createSeat(def));
  }

  place(rect: Rect, from: number): void {
    this.top = rect.y + rect.height - COUNTER;
    this.counter.setPosition(rect.x, this.top).setSize(rect.width, COUNTER);
    this.lip.setPosition(rect.x, this.top - 3).setSize(rect.width, 7);
    const room = rect.x + rect.width - from;
    const width = Math.min(SEAT.max, Math.floor(room / this.seats.length));
    const y = this.top;
    this.seats.forEach((seat, i) => {
      const x = from + i * width;
      const right = x + width - 5;
      seat.x = x;
      seat.width = width;
      seat.sprite.setX(x + SEAT.person / 2);
      seat.name.setPosition(x + 3, y + 5);
      seat.level.setPosition(right, y + 5);
      seat.perk.setPosition(right, y - 45);
      seat.severance.setPosition(right, y - 8);
      seat.firePlate.setPosition(right - FIRE_WIDTH, y + 15);
      seat.fireFill.setPosition(right - FIRE_WIDTH + 1, y + 16);
      seat.fireLabel.setPosition(right - FIRE_WIDTH / 2, y + 15 + KEY / 2);
      seat.hireZone.setPosition(x, rect.y).setSize(width, rect.height);
      seat.fireZone
        .setPosition(right - FIRE_WIDTH - 3, y - 14)
        .setSize(FIRE_WIDTH + 8, COUNTER + 14);
      this.fitPlate(seat);
    });
  }

  show(id: string, face: SeatFace): void {
    const seat = this.seat(id);
    const { def, sprite } = seat;
    const filled = face.level > 0;
    if (filled !== seat.filled) {
      seat.filled = filled;
      this.fitPlate(seat);
      for (const part of [seat.firePlate, seat.fireLabel, seat.fireZone, seat.severance]) {
        part.setVisible(filled);
      }
    }
    if (filled) {
      sprite.clearTint().setAlpha(1);
    } else {
      sprite.setTint(EMPTY_SEAT).setAlpha(0.8).setFrame(PERSON_FRAMES.stand);
    }
    const level = def.level.toUpperCase();
    seat.level.setText(filled ? `${level} ${face.level}` : "VACANT");
    seat.level.setTint(filled ? PALETTE.brown : PALETTE.crimson);
    seat.perk.setText(face.perk).setVisible(filled);
    seat.severance.setText(`+${face.severance}`);
    seat.label.setText(`${filled ? level : "HIRE"} ${face.price}`);
    if (face.ready && !seat.ready && !filled) {
      seat.hop.kick(3);
    }
    seat.ready = face.ready;
    seat.plate.setFillStyle(face.ready ? PALETTE.gold : PALETTE.dim);
    seat.label.setTint(face.ready ? PALETTE.brown : PALETTE.faded);
  }

  /** Taps the hire button from the keyboard. */
  press(id: string, repeat = false): void {
    const seat = this.seat(id);
    if (repeat && !seat.ready) {
      return;
    }
    if (this.hire(id)) {
      this.audio.play("ui-press", 0.5);
      return;
    }
    seat.heldMs = -1;
    seat.shake.kick(200);
    this.audio.play("denied", 0.45);
  }

  /** Pops up from behind the counter. */
  arrive(id: string): void {
    const seat = this.seat(id);
    seat.hop.value = 60;
    seat.hop.kick(-200);
    this.act(id);
  }

  act(id: string): void {
    const { sprite, hop } = this.seat(id);
    sprite.play(`${id}-act`);
    hop.kick(-46);
  }

  head(id: string): Point {
    const { sprite } = this.seat(id);
    return { x: sprite.x, y: this.top - 42 };
  }

  /** Launches someone out of the building, screaming. */
  eject(id: string): void {
    const seat = this.seat(id);
    const { width, height } = this.scene.scale;
    const from = this.head(id);
    const body = this.scene.add
      .sprite(from.x, from.y + 6, personSheet(id))
      .setDepth(DEPTH.ejected)
      .play(`${id}-fly`);
    seat.fireMs = -1;
    seat.sprite.stop();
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

  update(deltaMs: number): void {
    this.time += deltaMs;
    const pressed = this.scene.input.manager.pointers.some((pointer) => pointer.isDown);
    this.seats.forEach((seat, i) => {
      this.updateHolds(seat, pressed ? deltaMs : null);
      if (seat.filled && seat.def.job.kind === "withdraw") {
        seat.workMs += deltaMs;
        if (seat.workMs > SECONDS_PER_WITHDRAWAL * 1000) {
          seat.workMs %= SECONDS_PER_WITHDRAWAL * 1000;
          this.act(seat.def.id);
          this.onWithdraw?.({ x: seat.sprite.x + 26, y: this.top - 34 });
        }
      }
      const fear = Math.max(0, seat.fireMs) / FIRE_HOLD_MS;
      const breath = seat.filled ? Math.sin(this.time * 0.0028 + i * 2) * 0.012 : 0;
      seat.sprite
        .setPosition(
          seat.x + SEAT.person / 2 + seat.shake.update(deltaMs) + (Math.random() - 0.5) * 7 * fear,
          this.top + SUNK + Math.max(-14, seat.hop.update(deltaMs)),
        )
        .setScale(1, 1 + breath);
      seat.fireFill.width = (FIRE_WIDTH - 2) * Math.min(1, fear);
    });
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
        this.press(seat.def.id, true);
      }
    }
    if (seat.fireMs >= 0) {
      seat.fireMs += deltaMs;
      if (seat.fireMs >= FIRE_HOLD_MS) {
        seat.fireMs = -1;
        this.fire(seat.def.id);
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

  private seat(id: string): Seat {
    return this.seats.find((seat) => seat.def.id === id)!;
  }

  private fitPlate(seat: Seat): void {
    const width = seat.width - 8 - (seat.filled ? FIRE_WIDTH + 3 : 0);
    seat.plate.setPosition(seat.x + 3, this.top + 15).setSize(width, KEY);
    seat.label.setPosition(seat.x + 3 + width / 2, this.top + 15 + KEY / 2);
  }

  private createSeat(def: PersonDef): Seat {
    const { scene } = this;
    const sheet = personSheet(def.id);
    const { act, shock, stand } = PERSON_FRAMES;
    scene.anims.create({
      key: `${def.id}-act`,
      frames: scene.anims.generateFrameNumbers(sheet, { frames: [...act, stand] }),
      frameRate: 9,
    });
    scene.anims.create({
      key: `${def.id}-shock`,
      frames: scene.anims.generateFrameNumbers(sheet, { frames: shock }),
      frameRate: 10,
      repeat: -1,
    });
    scene.anims.create({
      key: `${def.id}-fly`,
      frames: scene.anims.generateFrameNumbers(sheet, { frames: shock.slice(1) }),
      frameRate: 10,
      repeat: -1,
    });
    const text = (font: "label" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint).setDepth(DEPTH.hud);
    const seat: Seat = {
      def,
      x: 0,
      width: 100,
      sprite: scene.add.sprite(0, 0, sheet).setOrigin(0.5, 1).setDepth(DEPTH.cabinet),
      hop: new Spring(0, 300, 14),
      shake: new Spring(0, 900, 13),
      name: text("label-plain", PALETTE.brown).setText(def.name.toUpperCase()),
      level: text("label-plain", PALETTE.crimson).setOrigin(1, 0),
      perk: text("label", PALETTE.gold).setOrigin(1, 0.5).setRightAlign(),
      severance: text("label", PALETTE.green).setOrigin(1, 0.5).setVisible(false),
      plate: scene.add
        .rectangle(0, 0, 60, KEY)
        .setOrigin(0)
        .setStrokeStyle(1, PALETTE.ink)
        .setDepth(DEPTH.counter),
      label: text("label-plain", PALETTE.crimson).setOrigin(0.5),
      firePlate: scene.add
        .rectangle(0, 0, FIRE_WIDTH, KEY, 0xa8_12_1e)
        .setOrigin(0)
        .setStrokeStyle(1, PALETTE.ink)
        .setDepth(DEPTH.counter)
        .setVisible(false),
      fireFill: scene.add
        .rectangle(0, 0, 0, KEY - 2, PALETTE.gold)
        .setOrigin(0)
        .setDepth(DEPTH.counter),
      fireLabel: text("label", 0xff_ff_ff).setOrigin(0.5).setText("FIRE").setVisible(false),
      hireZone: scene.add.zone(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.hud),
      fireZone: scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.hud + 1)
        .setVisible(false),
      filled: false,
      ready: false,
      heldMs: -1,
      fireMs: -1,
      workMs: 0,
    };
    seat.hireZone.setInteractive({ useHandCursor: true }).on("pointerdown", () => {
      seat.heldMs = 0;
      this.press(def.id);
    });
    seat.hireZone.on("pointerout", () => (seat.heldMs = -1));
    seat.fireZone.setInteractive({ useHandCursor: true }).on("pointerdown", () => {
      if (seat.filled) {
        seat.fireMs = 0;
        seat.sprite.play(`${def.id}-shock`);
        this.audio.play("whoosh", 0.35, 0.7);
      }
    });
    seat.fireZone.on("pointerout", () => this.spare(seat));
    return seat;
  }
}
