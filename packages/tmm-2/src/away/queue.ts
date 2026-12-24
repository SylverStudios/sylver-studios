import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { tightMoney } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Tips } from "../ui/tips.ts";
import { caller, lineOf, WARY_OF_WAITING } from "./model.ts";
import type { Claim } from "./model.ts";
import { DOORS, personKey } from "./pictures.ts";
import { claimantFor, claimTip } from "./words.ts";

/** They stand behind the table, so it hides whatever is below their hands. */
const DEPTH_IN_LINE = DEPTH.panel - 1;
const EACH = { most: 58, wide: 48 };
const DOOR = 40;
const TAG = 11;
/** Closer together than this, their amounts would run into each other. */
const TAGGED = 52;
/** Pixels a second. */
const WALKS = 150;

/** A white flag, and a fist with a summons in it. `#` is ink and `o` the colour. */
const MARKS = {
  meek: ["#ooo ", "#oooo", "#ooo ", "#    ", "#    ", "#    "],
  fierce: ["  #  ", " #o# ", " #o# ", " #o# ", "  #  ", " #o# "],
};
const COLOURS = { meek: 0xff_ff_ff, fierce: PALETTE.red };
const PLATES = { meek: 0x2c_4a_6a, fierce: 0x8a_12_1e };

interface Standing {
  root: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Container;
  plate: Phaser.GameObjects.Rectangle;
  owed: Phaser.GameObjects.BitmapText;
  mark: Phaser.GameObjects.Graphics;
  kind: "meek" | "fierce";
  x: number;
  going: boolean;
}

/** Everybody he owes, in the order they will lose patience, from the front of the line to the door. */
export class Queue {
  private readonly scene: Phaser.Scene;
  private readonly tips: Tips;
  private readonly press: (thing: string) => void;
  private readonly calm: () => boolean;
  private readonly door: Phaser.GameObjects.Image;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly people = new Map<string, Standing>();
  private area: Rect = { x: 0, y: 0, width: 280, height: 70 };
  private state: GameState;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    tips: Tips,
    state: GameState,
    calm: () => boolean,
    press: (thing: string) => void,
  ) {
    this.scene = scene;
    this.tips = tips;
    this.state = state;
    this.calm = calm;
    this.press = press;
    this.door = scene.add
      .image(0, 0, DOORS["trust-fund-kid"])
      .setOrigin(1, 1)
      .setDepth(DEPTH_IN_LINE - 0.9);
    this.label = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.panel + 0.2);
  }

  dress(id: EraId): void {
    this.door.setTexture(id === "casinos" ? DOORS.casinos : DOORS["trust-fund-kid"]);
  }

  /** The strip of wall between the nameplates and the table. */
  place(area: Rect): void {
    this.area = area;
    this.door.setPosition(area.x + area.width, area.y + area.height);
    for (const one of this.people.values()) {
      one.x = Math.min(one.x, area.x + area.width);
    }
    this.show(this.state, 0);
  }

  /** Where somebody's head is, whether or not they are still in the line. */
  head(thing: string): Point {
    const one = this.people.get(thing);
    const { x, y, width, height } = this.area;
    return one ? { x: one.x, y: y + height - 44 } : { x: x + width - 20, y: y + height - 44 };
  }

  show(state: GameState, deltaMs: number): void {
    this.state = state;
    this.time += deltaMs;
    const line = lineOf(state);
    const now = new Set(line.map(({ thing }) => thing));
    line.forEach((claim, place) => this.stand(claim, place, line.length, deltaMs));
    for (const [thing, one] of this.people) {
      if (!now.has(thing) && !one.going) {
        this.go(thing, one);
      }
    }
    const [front] = line;
    const first = front && this.people.get(front.thing);
    this.label.setVisible(first !== undefined);
    if (front && first) {
      this.label.setText(claimantFor(front.thing).label);
      const half = this.label.width / 2;
      this.label.setPosition(
        Math.round(Math.max(this.area.x + half + 1, first.x)),
        Math.max(this.area.y, this.area.y + this.area.height - 66),
      );
    }
  }

  private stand(claim: Claim, place: number, count: number, deltaMs: number): void {
    const { x, width } = this.area;
    const one = this.people.get(claim.thing) ?? this.arrive(claim);
    const room = width - DOOR - EACH.wide / 2;
    const step = Math.min(EACH.most, count > 1 ? (room - EACH.wide / 2) / (count - 1) : room);
    const goal = x + EACH.wide / 2 + place * step;
    const far = goal - one.x;
    const walk = (WALKS * deltaMs) / 1000;
    one.x = Math.abs(far) <= walk || deltaMs === 0 ? goal : one.x + Math.sign(far) * walk;
    const walking = one.x !== goal;
    const spent = claim.left < WARY_OF_WAITING;
    const called = caller(this.state)?.thing === claim.thing;
    const angry = spent && one.kind === "fierce";
    const still = this.calm();
    const bob = walking && !still ? Math.abs(Math.sin(this.time / 70)) * 2 : 0;
    const shake = angry && !still ? Math.sin(this.time / 28) * 1.2 : 0;
    const droop = spent && one.kind === "meek" ? 4 : 0;
    const { y, height } = this.area;
    one.root.setPosition(Math.round(one.x + shake), Math.round(y + height - bob + droop));
    one.root.setDepth(DEPTH_IN_LINE - place / 100);
    one.body.setTint(
      called || angry ? 0xff_b0_a0 : one.kind === "meek" && spent ? 0xb0_b8_c8 : 0xff_ff_ff,
    );
    one.tag.setPosition(Math.round(one.x), y + height - TAG / 2 + 1);
    // Whoever is in front has the last word, where there is no room for them all.
    one.tag.setDepth(DEPTH.panel + 0.1 - place / 1000);
    // In a crowd only the front one says how much. The others hold up their flags.
    const crowded = place > 0 && step < TAGGED;
    one.owed.setText(crowded ? "" : tightMoney(claim.owed, 2));
    one.plate.setSize(crowded ? 9 : one.owed.width + 14, TAG).setOrigin(0.5);
    one.mark.setPosition(-one.plate.width / 2 + 3, -3);
    one.owed.setX(5);
    one.mark.setAlpha(angry && !still && this.time % 300 < 150 ? 0.3 : 1);
  }

  private arrive({ thing, meek }: Claim): Standing {
    const { scene, tips } = this;
    const kind = meek ? "meek" : "fierce";
    const body = scene.add.image(0, 0, personKey(claimantFor(thing).looks)).setOrigin(0.5, 1);
    const zone = scene.add
      .zone(0, -26, EACH.wide - 8, 54)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) =>
        tips.tap(pointer, () => this.press(thing), spot),
      );
    const root = scene.add.container(0, 0, [body, zone]);
    const plate = scene.add.rectangle(0, 0, 30, TAG, PLATES[kind]).setStrokeStyle(1, PALETTE.ink);
    const owed = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5);
    const mark = scene.add.graphics();
    MARKS[kind].forEach((row, y) =>
      row.split("").forEach((dot, x) => {
        if (dot !== " ") {
          mark.fillStyle(dot === "#" ? PALETTE.ink : COLOURS[kind]).fillRect(x, y, 1, 1);
        }
      }),
    );
    const tag = scene.add.container(0, 0, [plate, mark, owed]);
    const one: Standing = {
      root,
      body,
      tag,
      plate,
      owed,
      mark,
      kind,
      x: this.area.x + this.area.width - DOOR / 2,
      going: false,
    };
    const spot = {
      bounds: () => {
        const { y, height } = this.area;
        const wide = EACH.wide - 12;
        return one.going
          ? null
          : { x: one.x - wide / 2, y: y + height - 54, width: wide, height: 54 };
      },
      tip: () => {
        const claim = lineOf(this.state).find((each) => each.thing === thing);
        return claim ? claimTip(this.state, claim) : { title: "", body: "" };
      },
      press: true,
    };
    tips.add(spot);
    this.people.set(thing, one);
    return one;
  }

  /** Out the way they came in. */
  private go(thing: string, one: Standing): void {
    one.going = true;
    one.tag.setVisible(false);
    one.root.setDepth(DEPTH_IN_LINE - 0.8);
    const out = this.area.x + this.area.width - DOOR / 2;
    this.scene.tweens.add({
      targets: one.root,
      x: out,
      duration: this.calm() ? 1 : Math.max(300, (Math.abs(out - one.x) / WALKS) * 700),
      onComplete: () =>
        this.scene.tweens.add({
          targets: one.root,
          alpha: 0,
          duration: 160,
          onComplete: () => {
            one.root.destroy();
            one.tag.destroy();
            this.people.delete(thing);
          },
        }),
    });
  }
}
