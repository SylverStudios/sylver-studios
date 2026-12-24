import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look } from "../art/looks.ts";
import type { LookId } from "../art/looks.ts";
import { PINS } from "../content/sites.ts";
import type { Site } from "../content/sites.ts";
import mapData from "../content/us-map.json";
import { PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import { visited } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { gildedShare } from "../economy/territory.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { lay, lift, middleOf, TABLE } from "./tilt.ts";
import { boundsOf } from "./tips.ts";

const { width: W, height: H, states: STATE_NAMES } = mapData;

/** One property on the map: its picture, how many there are, and marks on every place it has been. */
interface Pin {
  id: PropertyId;
  image: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.BitmapText;
}

/** What the picture of the land has to hold: the states, and the edge of the board they are cut from. */
const EDGE = 3;
const BOARD = { width: TABLE.land.front, height: TABLE.land.tall + EDGE };

/** A pin further than this from the place it stands for gets a line to it. */
const NEAR = 12;

const channels = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** Something on the map, and where it is on the screen: a building or a state. */
type Found = ({ building: PropertyId } | { state: string }) & { area: Rect };

/** The colour this far along a ramp of them, from 0 to 1. */
function shade(ramp: ReadonlyArray<ReadonlyArray<number>>, share: number): Array<number> {
  const step = Math.min(ramp.length - 1.001, Math.max(0, share) * (ramp.length - 1));
  const low = ramp[Math.floor(step)]!;
  const high = ramp[Math.floor(step) + 1]!;
  return low.map((channel, c) => channel + (high[c]! - channel) * (step % 1));
}

const GILDING = PALETTE.gilding.map(channels);
const GILDED_BORDER = channels(PALETTE.gildedBorder);

/** The country, as it lies on the table in the room, repainted in gold one state at a time as you buy it up. */
export class UsMap {
  private readonly scene: Phaser.Scene;
  private readonly image: Phaser.GameObjects.Image;
  private readonly sign: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly states: Uint8ClampedArray;
  private readonly land: Uint8ClampedArray;
  /** The flat map, for whoever takes it off the table. */
  private readonly flat: Phaser.Textures.CanvasTexture;
  private readonly board: Phaser.Textures.CanvasTexture;
  /** Which state is under each pixel of the board, and how light its ground is. */
  private readonly ids = new Uint8Array(BOARD.width * BOARD.height);
  private readonly light = new Float32Array(BOARD.width * BOARD.height);
  private readonly pins = new Map<PropertyId, Pin>();
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly stamps = new Map<string, { image: Phaser.GameObjects.Image; at: Point }>();
  private marked: ReadonlyArray<{ id: PropertyId; site: Site }> = [];
  private gilded = new Set<number>();
  private known: ReadonlyArray<string> = [];
  private readonly glints: Array<Phaser.GameObjects.Rectangle> = [];
  /** The middle of the land's far edge, on the screen. */
  private origin: Point = { x: 0, y: 0 };
  private dressed: LookId;
  private found: Found | null = null;

  constructor(scene: Phaser.Scene, id: LookId) {
    this.scene = scene;
    this.dressed = id;
    this.states = this.pixels("us-states");
    this.land = this.pixels("us-land");
    const canvas = (key: string, width: number, height: number) => {
      scene.textures.remove(key);
      return scene.textures.createCanvas(key, width, height)!;
    };
    this.flat = canvas("us-map", W, H);
    this.board = canvas("us-board", BOARD.width, BOARD.height);
    this.survey();
    this.image = scene.add.image(0, 0, "us-board").setOrigin(0.5, 0).setDepth(DEPTH.map);
    this.marks = scene.add.graphics().setDepth(DEPTH.map + 0.5);
    this.sign = scene.add.rectangle(0, 0, 10, 13).setDepth(DEPTH.map + 0.6);
    this.title = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.map + 0.7);
    this.dress(id);
  }

  get titleBounds(): Rect | null {
    return boundsOf(this.title);
  }

  /** Changes the colours of whatever is not gold yet, and the sign. */
  dress(id: LookId): void {
    this.dressed = id;
    const { fill, trim, text } = look(id).plate;
    this.sign.setFillStyle(fill).setStrokeStyle(1, trim);
    this.title.setTint(text);
    this.paint();
  }

  /** What was last found under a finger or the mouse. */
  get pointed(): Found | null {
    return this.found;
  }

  /** Finds the building at a point on the screen, or else the state, or the nearest within reach. */
  find({ x, y }: Point, reach: number): Rect | null {
    this.found = this.building(x, y) ?? this.ground(x, y, reach);
    return this.found?.area ?? null;
  }

  place(rect: Rect): void {
    this.origin = middleOf(rect);
    const { x, y } = this.origin;
    this.image.setPosition(x, y);
    this.sign.setPosition(x, y - 10);
    this.title.setPosition(x, y - 10);
    for (const pin of this.pins.values()) {
      this.scene.tweens.killTweensOf(pin.image);
      this.settle(pin);
    }
    for (const { image, at } of this.stamps.values()) {
      const spot = this.locate(at);
      image.setPosition(spot.x, spot.y);
    }
    this.mark();
  }

  /** Shows whatever the state says is there. Anything newly gilded, by anyone, lights up. */
  show(state: GameState): void {
    if (state.gilded !== this.known) {
      const fresh = state.gilded.filter((name) => !this.known.includes(name));
      const restoring = this.known.length === 0 && fresh.length > 1;
      this.known = state.gilded;
      this.gilded = new Set(state.gilded.map((name) => STATE_NAMES.indexOf(name) + 1));
      this.title.setText(`AMERICA: ${Math.floor(gildedShare(state.gilded) * 100)}% GILDED`);
      this.sign.setSize(this.title.width + 12, 13).setOrigin(0.5);
      this.paint();
      if (!restoring) {
        fresh.forEach((name) => this.glint(name));
      }
    }
  }

  /** Puts already owned buildings on the map without any fuss. */
  restore(state: GameState): void {
    for (const { id } of Object.values(PROPERTIES)) {
      if (state.properties[id].owned > 0) {
        this.tally(id, state.properties[id].owned);
      }
    }
    this.marked = visited(state);
    this.mark();
    this.show(state);
  }

  /** Drops one more of a property on its spot, where it joins the ones that already stand there. */
  build(state: GameState, id: PropertyId, juice: Juice, onImpact: (at: Point) => void): void {
    const spot = this.spot(id);
    const falling = this.scene.add
      .image(spot.x, spot.y - 70, id)
      .setOrigin(0.5, 1)
      .setScale(1, 1.3)
      .setDepth(DEPTH.pins + 1);
    this.scene.tweens.add({
      targets: falling,
      y: spot.y,
      duration: 190,
      ease: "Quad.easeIn",
      onComplete: () => {
        falling.destroy();
        const { image, count } = this.tally(id, state.properties[id].owned);
        this.marked = visited(state);
        this.mark();
        juice.ring(spot.x, spot.y - 4, 26);
        this.wobble(image, 1.5, 0.45);
        count.setScale(1.8);
        this.scene.tweens.add({ targets: count, scale: 1, duration: 300, ease: "Back.easeOut" });
        onImpact(spot);
      },
    });
  }

  /** A property shows off, because it just got better. */
  boast(id: PropertyId, juice: Juice): void {
    const pin = this.pins.get(id);
    if (pin) {
      const { x, y } = this.spot(id);
      this.wobble(pin.image, 1.7, 1.7);
      juice.ring(x, y - 12, 44);
      juice.words(x, y - 24, "UPGRADED!", {
        font: "label",
        tint: PALETTE.green,
        ms: 1200,
        rise: 22,
      });
    }
  }

  /**
   * Leaves a landmark on the map for good, bottom middle at a point in map pixels, or in the middle
   * of a state. Stamping the same id again does nothing. Returns where it landed on screen.
   */
  stamp(id: string, texture: string, at: Point | string): Point {
    const known = this.stamps.get(id);
    const point = known?.at ?? (typeof at === "string" ? this.middle(at) : at);
    const image =
      known?.image ??
      this.scene.add
        .image(0, 0, texture)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.pins + point.y / 1000);
    this.stamps.set(id, { image, at: point });
    const spot = this.locate(point);
    image.setPosition(spot.x, spot.y);
    return spot;
  }

  /** Where a point in map pixels, or the middle of a state, is on screen. */
  locate(at: Point | string): Point {
    const { x, y } = lay(typeof at === "string" ? this.middle(at) : at);
    return { x: this.origin.x + x, y: this.origin.y + y };
  }

  /** The middle of a state, in map pixels. */
  middle(name: string): Point {
    const wanted = STATE_NAMES.indexOf(name) + 1;
    const found: Array<Point> = [];
    for (let i = 0; i < W * H; i++) {
      if (this.states[i * 4] === wanted) {
        found.push({ x: i % W, y: Math.floor(i / W) });
      }
    }
    const mean = (pick: (point: Point) => number): number =>
      Math.round(found.reduce((sum, point) => sum + pick(point), 0) / Math.max(1, found.length));
    return found.length > 0 ? { x: mean(({ x }) => x), y: mean(({ y }) => y) } : { x: 222, y: 67 };
  }

  /** Bounces one building as it pays up, and says where its money came from. */
  collect(): { id: PropertyId; at: Point } | null {
    const pins = [...this.pins.values()];
    const pin = pins[Math.floor(Math.random() * pins.length)];
    if (!pin || this.scene.tweens.isTweening(pin.image)) {
      return null;
    }
    this.wobble(pin.image, 0.8, 1.3);
    const spot = this.spot(pin.id);
    return { id: pin.id, at: { x: spot.x, y: spot.y - 18 } };
  }

  private spot(id: PropertyId): Point {
    return this.locate(PINS[id]);
  }

  private tally(id: PropertyId, owned: number): Pin {
    const pin = this.pins.get(id) ?? this.breakGround(id);
    pin.count
      .setText(owned > 999 ? `${Math.floor(owned / 1000)}K` : `${owned}`)
      .setVisible(owned > 1);
    return pin;
  }

  private breakGround(id: PropertyId): Pin {
    const pin = {
      id,
      image: this.scene.add
        .image(0, 0, id)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.pins + PINS[id].y / 1000),
      count: this.scene.add
        .bitmapText(0, 0, "label", "")
        .setOrigin(0.5)
        .setTint(PALETTE.gold)
        .setDepth(DEPTH.pins + 0.5),
    };
    this.pins.set(id, pin);
    this.settle(pin);
    return pin;
  }

  private settle({ id, image, count }: Pin): void {
    const spot = this.spot(id);
    image.setPosition(spot.x, spot.y).setScale(1);
    count.setPosition(spot.x, spot.y + 1);
  }

  /**
   * What the buildings throw on the table, a red dot wherever he has been, and a line to the picture
   * if that had to stand somewhere else.
   */
  private mark(): void {
    this.marks.clear().fillStyle(0, 0.35);
    for (const { id, image } of this.pins.values()) {
      const { x, y } = this.spot(id);
      this.marks.fillEllipse(x + 3, y - 1, image.width, 7);
    }
    const lined = new Set<PropertyId>();
    for (const { id, site } of this.marked) {
      const { x, y } = this.locate(site);
      const far = Math.hypot(PINS[id].x - site.x, PINS[id].y - 6 - site.y) > NEAR;
      if (far && !lined.has(id) && id !== "rally") {
        const to = this.spot(id);
        this.marks.lineStyle(1, PALETTE.gold, 0.7).lineBetween(x, y, to.x, to.y - 8);
      }
      lined.add(id);
      this.marks.fillStyle(PALETTE.ink).fillRect(x - 2, y - 2, 4, 4);
      this.marks.fillStyle(PALETTE.red).fillRect(x - 1, y - 1, 2, 2);
    }
  }

  /** Sparks over a state as it turns. */
  private glint(name: string): void {
    const { x, y } = this.locate(name);
    for (let i = 0; i < 10; i++) {
      const spark =
        this.glints.pop() ??
        this.scene.add.rectangle(0, 0, 2, 2, 0xff_f6_c8).setDepth(DEPTH.pins + 0.8);
      const angle = (i / 10) * Math.PI * 2;
      spark.setPosition(x, y).setAlpha(1).setVisible(true);
      this.scene.tweens.add({
        targets: spark,
        x: spark.x + Math.cos(angle) * 22,
        y: spark.y + Math.sin(angle) * 16,
        alpha: 0,
        duration: 620,
        ease: "Quad.easeOut",
        onComplete: () => this.glints.push(spark.setVisible(false)),
      });
    }
  }

  private wobble(pin: Phaser.GameObjects.Image, x: number, y: number): void {
    pin.setScale(x, y);
    this.scene.tweens.add({ targets: pin, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }

  private pixels(key: string): Uint8ClampedArray {
    const scratch = document.createElement("canvas");
    scratch.width = W;
    scratch.height = H;
    const context = scratch.getContext("2d")!;
    const source = this.scene.textures.get(key).getSourceImage();
    if ("nodeName" in source) {
      context.drawImage(source, 0, 0);
    }
    return context.getImageData(0, 0, W, H).data;
  }

  /** The building in front at a point on the screen. Only its own pixels count. */
  private building(x: number, y: number): Found | null {
    const inFront = [...this.pins.values()].toSorted((a, b) => b.image.depth - a.image.depth);
    for (const { id, image } of inFront) {
      const { width, height } = image;
      const area = { x: image.x - width / 2, y: image.y - height, width, height };
      const [across, down] = [Math.floor(x - area.x), Math.floor(y - area.y)];
      const inside = across >= 0 && down >= 0 && across < width && down < height;
      if (inside && this.scene.textures.getPixelAlpha(across, down, id)) {
        return { building: id, area };
      }
    }
    return null;
  }

  /** The state at a point on the screen, or the nearest this many pixels away. */
  private ground(x: number, y: number, reach: number): Found | null {
    const column = Math.floor(x - this.origin.x + BOARD.width / 2);
    const row = Math.floor(y - this.origin.y);
    let [nearest, least] = [0, Infinity];
    for (let down = -reach; down <= reach; down++) {
      for (let across = -reach; across <= reach; across++) {
        const [u, v] = [column + across, row + down];
        const id = u >= 0 && u < BOARD.width ? this.ids[v * BOARD.width + u] : 0;
        const far = Math.hypot(across, down);
        if (id && far < least) {
          [nearest, least] = [id, far];
        }
      }
    }
    const state = STATE_NAMES[nearest - 1];
    if (state === undefined) {
      return null;
    }
    const at = this.locate(state);
    return { state, area: { x: at.x - 4, y: at.y - 4, width: 8, height: 8 } };
  }

  /** Works out which bit of the flat map each pixel of the board shows. */
  private survey(): void {
    const put = (at: number, x: number, y: number): void => {
      const i = (Math.floor(y) * W + Math.floor(x)) * 4;
      this.ids[at] = this.states[i]!;
      const [red = 0, green = 0, blue = 0] = this.land.subarray(i, i + 3);
      this.light[at] = (red * 0.3 + green * 0.59 + blue * 0.11) / 255;
    };
    for (let row = 0; row < TABLE.land.tall; row++) {
      for (let column = 0; column < BOARD.width; column++) {
        const { x, y } = lift({ x: column + 0.5 - BOARD.width / 2, y: row + 0.5 });
        if (x >= 0 && x < W) {
          put(row * BOARD.width + column, x, y);
        }
      }
    }
    // One too small to survive the tilt still gets its pixel.
    STATE_NAMES.forEach((name, i) => {
      if (!this.ids.includes(i + 1)) {
        const middle = this.middle(name);
        const { x, y } = lay(middle);
        put(y * BOARD.width + x + BOARD.width / 2, middle.x, middle.y);
        this.ids[y * BOARD.width + x + BOARD.width / 2] = i + 1;
      }
    });
  }

  private paint(): void {
    this.paintFlat();
    this.paintBoard();
  }

  /** The map as it lies on the table, in the colours of the room until a state is gold. */
  private paintBoard(): void {
    const { width, height } = BOARD;
    const { land } = look(this.dressed);
    const ramp = land.ramp.map(channels);
    const [border, side] = [channels(land.border), channels(land.side)];
    const picture = this.board.context.createImageData(width, height);
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= width ? 0 : (this.ids[y * width + x] ?? 0);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const state = at(x, y);
        const gold = this.gilded.has(state);
        const light = this.light[y * width + x]!;
        let colour: ReadonlyArray<number>;
        if (state === 0) {
          const above = [1, 2, 3].find((up) => at(x, y - up) !== 0);
          if (above === undefined) {
            continue;
          }
          colour = above === EDGE ? [0x1a, 0x0c, 0x10] : side;
        } else if (at(x - 1, y) !== state || at(x, y - 1) !== state) {
          colour = gold ? GILDED_BORDER : border;
        } else {
          colour = gold ? shade(GILDING, 0.3 + light * 0.95) : shade(ramp, 0.1 + light * 1.5);
        }
        picture.data.set([...colour, 255], (y * width + x) * 4);
      }
    }
    this.board.context.putImageData(picture, 0, 0);
    this.board.refresh();
  }

  /** Keeps the painted terrain, and turns its light and shade into gold where states are owned. */
  private paintFlat(): void {
    const picture = this.flat.context.createImageData(W, H);
    picture.data.set(this.land);
    const at = (x: number, y: number): number => this.states[(y * W + x) * 4] ?? 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const state = at(x, y);
        if (!this.gilded.has(state)) {
          continue;
        }
        const i = (y * W + x) * 4;
        if (at(x - 1, y) !== state || at(x, y - 1) !== state) {
          picture.data.set(GILDED_BORDER, i);
          continue;
        }
        const [red, green, blue] = this.land.subarray(i, i + 3);
        const light = (red! * 0.3 + green! * 0.59 + blue! * 0.11) / 255;
        picture.data.set(shade(GILDING, 0.3 + light * 0.95), i);
      }
    }
    this.flat.context.putImageData(picture, 0, 0);
    this.flat.refresh();
  }
}
