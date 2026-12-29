import Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look } from "../art/looks.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { middleOf, TABLE } from "../ui/tilt.ts";
import { boundsOf } from "../ui/tips.ts";
import { COUNT, PLAYED, RETURN, STATES, WON_2024 } from "../mechanics/works/balance.ts";
import { BUFFS, buffOf, running } from "../mechanics/works/buffs.ts";
import { isThing, thingOf, thingsOf } from "../mechanics/works/things.ts";
import type { Thing } from "../mechanics/works/things.ts";
import { grown, STEPS } from "./growth.ts";
import maps from "./maps.json";
import {
  admired,
  gilded,
  GOLDEN,
  gripOn,
  isCounting,
  peeledOff,
  peeling,
  progress,
  runOf,
  stakeIn,
  turnedGold,
  works,
  yieldOf,
} from "../mechanics/works/model.ts";
import { litMap, onMap } from "../mechanics/works/pictures.ts";
import { nextFight } from "../mechanics/second-term/model.ts";

interface Cut {
  /** Where it is in the sheet. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where it goes on the table. */
  left: number;
  top: number;
}
interface Sheet {
  /** The names of its places, printed over everything that is lit. */
  names?: ReadonlyArray<string>;
  sign: (share: number, state: GameState) => string;
}

const goldShare = (state: GameState, era: EraId): number =>
  Math.round((gilded(state, era).length * 100) / STATES);

const SHEETS: Readonly<Partial<Record<EraId, Sheet>>> = {
  "trust-fund-kid": {
    names: ["MANHATTAN", "QUEENS", "BROOKLYN", "STATEN IS."],
    sign: (share) => `FRED'S NEW YORK: ${share}% YOURS`,
  },
  casinos: { sign: (share) => `THE EAST COAST: ${share}% LIT` },
  apprentice: { sign: (share) => `AMERICA: ${share}% STICKERED` },
  "first-term": {
    sign: (_, state) => {
      const { count, left } = works.of(state);
      const share = `AMERICA: ${goldShare(state, COUNT.era)}%`;
      return left
        ? "JANUARY 20. NOON."
        : count === null || COUNT.states.every((name) => peeledOff(state, name) >= 1)
          ? `${share} GILDED`
          : count.holding === null
            ? `${share}. HOLD IT DOWN`
            : `${share}. HOLDING ${count.holding.toUpperCase()}`;
    },
  },
  exile: { sign: (_, state) => `AMERICA: ${goldShare(state, RETURN.era)}% GILDED` },
  "second-term": { sign: (_, state) => `AMERICA: ${goldShare(state, WON_2024.era)}% GOLD` },
};
const CUTS: Readonly<Partial<Record<EraId, Readonly<Record<string, Cut>>>>> = maps;

/** Everything the map of one era is made of. */
function sheetOf(id: EraId) {
  const { sheet } = PLAYED.find((each) => each.id === id)!;
  return { ...SHEETS[id]!, cuts: CUTS[id]!, base: onMap(sheet), lit: litMap(sheet) };
}

/** How many pictures there are of a state's gold on its way off. */
const PEELS = 4;
/** How many pictures there are of the gold creeping over one that comes back. */
const TURNS = 3;
/** While the votes are counted, what he built is no more than a shadow on the map. */
const FADED = 0.16;
const LEAF = [0xff_d7_66, 0xe8_a7_24, 0xff_f6_c8, 0xa8_69_0f];

/** A thing falls this far onto its place, in this long. */
export const DROP = { from: 34, ms: 150 };
const GAUGE = 20;
/** Whatever lies this far down is on the near edge of the table, with heads right under it, so its gauge goes over it. */
const EDGE = 180;

/** How far round a state its ring goes. */
const RING = 9;
/** The picture of a thing with whatever he has added to it, made the first time it is asked for. */
function pictureOf(
  scene: Phaser.Scene,
  { id, era, art }: Thing,
  step: number,
  upgraded: boolean,
): string {
  const plain = onMap(art);
  const key = `${plain}+${step}${upgraded ? "*" : ""}`;
  if ((step === 0 && !upgraded) || scene.textures.exists(key)) {
    return step === 0 && !upgraded ? plain : key;
  }
  const { width, height } = scene.textures.getFrame(plain);
  const sheet = scene.textures.createCanvas(`${key} from`, width, height)!;
  sheet.drawFrame(plain);
  const { data } = sheet.context.getImageData(0, 0, width, height);
  scene.textures.remove(sheet);
  const picture = grown(era, id, { width, height, foot: 0, data }, step, upgraded);
  const texture = scene.textures.createCanvas(key, picture.width, picture.height)!;
  texture.customData = { foot: picture.foot };
  const print = texture.context.createImageData(picture.width, picture.height);
  print.data.set(picture.data);
  texture.context.putImageData(print, 0, 0);
  texture.refresh();
  return key;
}

const HALF = TABLE.width / 2;

/** What the piece of a state that he lost is called: a sheet of gold in the shape of it. */
const SHEET = " sheet";

interface Site {
  thing: Thing;
  image: Phaser.GameObjects.Image;
  /** What ends an era is the only thing here that shines. */
  shine?: Phaser.GameObjects.Image;
}

/** The map of one era, as it lies on the table. Everything he has stands where it really stood. */
export class EraMap {
  private readonly scene: Phaser.Scene;
  private readonly base: Phaser.GameObjects.Image;
  private readonly names = new Map<string, Phaser.GameObjects.Image>();
  private readonly sign: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly work: Phaser.GameObjects.Graphics;
  private readonly lights = new Map<string, Phaser.GameObjects.Image>();
  private readonly sites = new Map<string, Site>();
  /** Over whatever a judge has blocked. */
  private readonly gavels = new Map<string, Phaser.GameObjects.Image>();
  /** The top left corner of the picture of the table, on the screen. */
  private corner: Point = { x: 0, y: 0 };
  private dressed: EraId;
  private state: GameState | null = null;
  private found: { thing: Thing; area: Rect } | null = null;
  private bare = false;

  constructor(scene: Phaser.Scene, id: EraId) {
    this.scene = scene;
    this.dressed = id;
    for (const { lit, cuts } of PLAYED.map((each) => sheetOf(each.id))) {
      const texture = scene.textures.get(lit);
      for (const [name, { x, y, width, height }] of Object.entries(cuts)) {
        if (!texture.has(name)) {
          texture.add(name, 0, x, y, width, height);
        }
      }
    }
    this.base = scene.add.image(0, 0, this.sheet.base).setOrigin(0).setDepth(DEPTH.map);
    this.work = scene.add.graphics().setDepth(DEPTH.pins + 0.9);
    this.sign = scene.add.rectangle(0, 0, 10, 13).setDepth(DEPTH.pins + 0.95);
    this.title = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.pins + 0.96);
    this.dress(id);
  }

  private get sheet(): ReturnType<typeof sheetOf> {
    return sheetOf(this.dressed);
  }

  get titleBounds(): Rect | null {
    return boundsOf(this.title);
  }

  /** Null while something to read has the sign put away. */
  get signShown(): Rect | null {
    return this.title.alpha > 0 ? this.titleBounds : null;
  }

  hideNames(title: boolean, isCovered: (place: Rect) => boolean): void {
    this.title.setAlpha(title ? 0 : 1);
    this.sign.setAlpha(title ? 0 : 1);
    // Trump Tower goes up where the map says MANHATTAN, and he would not have it the other way round.
    const tower = this.state !== null && admired(this.state) !== null;
    const printed = [...this.names].filter(([name, image]) => {
      const shown = !(tower && name === "MANHATTAN") && !isCovered(image.getBounds());
      image.setVisible(shown);
      return shown;
    });
    document.body.dataset.names = [
      ...(this.title.visible && !title ? [this.title.text] : []),
      ...printed.map(([name]) => name),
    ].join("|");
  }

  get pointed(): { thing: Thing; area: Rect } | null {
    return this.found;
  }

  dress(id: EraId): void {
    const moved = id !== this.dressed;
    this.dressed = id;
    const { fill, trim, text } = look(id).plate;
    this.sign.setFillStyle(fill).setStrokeStyle(1, trim);
    this.title.setTint(text);
    const { base, lit, names = [] } = this.sheet;
    this.base.setTexture(base);
    this.names.forEach((image) => image.destroy());
    this.names.clear();
    for (const name of names) {
      const image = this.scene.add.image(0, 0, lit, name).setOrigin(0);
      this.names.set(name, image.setDepth(DEPTH.pins + 0.3));
    }
    if (moved) {
      for (const image of this.lights.values()) {
        image.destroy();
      }
      for (const { image, shine } of this.sites.values()) {
        image.destroy();
        shine?.destroy();
      }
      this.lights.clear();
      this.sites.clear();
      this.bare = false;
      if (this.state) {
        this.restore(this.state);
      }
    }
    this.settle();
  }

  place(rect: Rect): void {
    const { x, y } = middleOf(rect);
    this.corner = { x: x - HALF, y: y - TABLE.land.top };
    const roomy = y - rect.y > this.sign.height;
    this.sign.setVisible(roomy);
    this.title.setVisible(roomy);
    this.settle();
  }

  restore(state: GameState): void {
    if (this.dressed === WON_2024.era) {
      gilded(state).forEach((name) => this.light(name, false));
    }
    for (const thing of thingsOf(this.dressed)) {
      if (works.of(state).done.includes(thing.id)) {
        const site = this.site(thing);
        if (thing.kind === "finale") {
          this.polish(site, true);
        }
        thing.lights.forEach((name) => this.light(name, false));
      }
    }
    this.show(state);
  }

  /**
   * The state at a point that has gold to lose or to refuse: one that is peeling, or one that he lost.
   * A finger may miss it by a little.
   */
  stateAt({ x, y }: Point, reach: number): string | null {
    const { state } = this;
    if (
      !state ||
      !GOLDEN.has(this.dressed) ||
      works.of(state).returned !== null ||
      (this.dressed === COUNT.era && works.of(state).left)
    ) {
      return null;
    }
    const loose = peeling(state);
    const names = works.of(state).count
      ? loose
      : Object.keys(this.sheet.cuts)
          .filter((name) => name.endsWith(SHEET))
          .map((name) => name.slice(0, -SHEET.length));
    const built = this.find({ x, y });
    if (built && loose.length === 0) {
      return null;
    }
    for (let far = 0; far <= reach; far++) {
      const hit = names.find((name) =>
        [-far, 0, far].some((across) =>
          [-far, 0, far].some((down) =>
            this.covers(works.of(state).count ? name : name + SHEET, x + across, y + down),
          ),
        ),
      );
      if (hit !== undefined) {
        return hit;
      }
    }
    return null;
  }

  /** Whether a piece of the map is painted at a point on the screen. */
  private covers(name: string, x: number, y: number): boolean {
    const { lit, cuts } = this.sheet;
    const { left, top, width, height } = cuts[name]!;
    const at = this.locate({ x: left, y: top });
    const [across, down] = [Math.floor(x - at.x), Math.floor(y - at.y)];
    return (
      across >= 0 &&
      across < width &&
      down >= 0 &&
      down < height &&
      (this.scene.textures.getPixelAlpha(across, down, lit, name) ?? 0) > 0
    );
  }

  /** Lays gold on a state that he lost, and there it goes. */
  slip(name: string, calm: boolean): Point {
    const piece = name + SHEET;
    const { left, top } = this.sheet.cuts[piece]!;
    const at = this.locate({ x: left, y: top });
    const image = this.scene.add
      .image(at.x, at.y, this.sheet.lit, piece)
      .setOrigin(0)
      .setDepth(DEPTH.pins - 0.1);
    this.fall(image, calm, 260);
    return this.locate(name + SHEET);
  }

  /** A sheet of gold slides down the map, and is gone. */
  private fall(image: Phaser.GameObjects.Image, calm: boolean, delay: number): void {
    const { x, y } = image.getCenter();
    if (!calm) {
      this.flakes(x, y, delay);
    }
    this.scene.tweens.add({
      targets: image,
      y: image.y + (calm ? 0 : 46),
      x: image.x + (calm ? 0 : -8),
      angle: calm ? 0 : -9,
      alpha: 0,
      delay,
      duration: 800,
      ease: "Quad.easeIn",
      onComplete: () => image.destroy(),
    });
  }

  private flakes(x: number, y: number, delay = 0): void {
    for (let i = 0; i < 9; i++) {
      const flake = this.scene.add
        .rectangle(
          x + (Math.random() - 0.5) * 22,
          y + (Math.random() - 0.5) * 12,
          1 + Math.round(Math.random() * 3),
          1 + Math.round(Math.random()),
          LEAF[i % LEAF.length],
        )
        .setDepth(DEPTH.pins + 0.8);
      this.scene.tweens.add({
        targets: flake,
        x: flake.x + (Math.random() - 0.5) * 40,
        y: flake.y + 30 + Math.random() * 40,
        alpha: 0,
        delay: delay + Math.random() * 200,
        duration: 700 + Math.random() * 600,
        ease: "Quad.easeIn",
        onComplete: () => flake.destroy(),
      });
    }
  }

  /** The gold on its way off, state by state, and at noon all that is left of it. */
  private peel(state: GameState): void {
    const { count, left } = works.of(state);
    if (!count && !left) {
      return;
    }
    this.fade();
    for (const name of COUNT.states) {
      const off = peeledOff(state, name);
      const piece =
        off >= 1 || (left && !count)
          ? `${name} blue`
          : off > 0
            ? `${name} ${1 + Math.floor(off * PEELS)}`
            : name;
      this.swap(name, piece, off > 0 && off < 1);
    }
    const { holding = null } = count ?? {};
    if (count && holding !== null) {
      const { x, y } = this.locate(holding);
      const wide = Math.round(26 * gripOn(state, holding));
      this.work.lineStyle(2, PALETTE.ink).strokeEllipse(x, y, 38, 28);
      this.work.lineStyle(1, 0xff_ff_ff).strokeEllipse(x, y, 36, 26);
      this.work.fillStyle(PALETTE.ink).fillRect(x - 14, y + 16, 28, 5);
      this.work.fillStyle(PALETTE.red).fillRect(x - 13, y + 17, wide, 3);
    }
    if (left && !this.bare) {
      this.bare = true;
      let turn = 0;
      for (const [name, image] of this.lights) {
        if (!isThing(name) && !(COUNT.states as ReadonlyArray<string>).includes(name)) {
          this.lights.delete(name);
          this.fall(image, count === null, count === null ? 0 : 90 * turn++);
        }
      }
    }
  }

  /** Nothing he has may cover the states while they change. */
  private fade(): void {
    for (const { thing, image, shine } of this.sites.values()) {
      image.setAlpha(thing.kind === "finale" ? 1 : FADED);
      shine?.setVisible(false);
    }
    for (const [name, image] of this.lights) {
      if (isThing(name)) {
        image.setAlpha(FADED);
      }
    }
  }

  /** The states that he lost, on their way back to gold. */
  private turn(state: GameState): void {
    if (works.of(state).returned === null) {
      return;
    }
    this.fade();
    for (const name of RETURN.states) {
      const share = turnedGold(state, name);
      if (share > 0) {
        const step = 1 + Math.floor(share * (TURNS + 1));
        this.light(name, false);
        this.swap(name, step > TURNS ? name : `${name} ${step}`, false);
      }
    }
  }

  private swap(name: string, piece: string, lifted: boolean): void {
    const image = this.lights.get(name);
    if (!image || image.frame.name === piece) {
      return;
    }
    const cut = this.sheet.cuts[piece]!;
    const { x, y } = this.locate({ x: cut.left, y: cut.top });
    image
      .setFrame(piece)
      .setPosition(x, y)
      .setDepth(DEPTH.map + (lifted ? 0.5 : 0.1));
    const middle = this.locate(name);
    this.flakes(middle.x, middle.y);
  }

  /** A ring round the state that there is a fight to pick with. Some of them are very small. */
  private dare(state: GameState): void {
    const fight = this.dressed === WON_2024.era ? nextFight(state) : null;
    if (!fight) {
      return;
    }
    const { x, y } = this.locate(fight.state);
    const beat = (this.scene.time.now % 900) / 900;
    this.work.lineStyle(3, PALETTE.ink).strokeCircle(x, y, RING);
    this.work.lineStyle(1, PALETTE.gold).strokeCircle(x, y, RING);
    this.work.lineStyle(1, PALETTE.gold, 1 - beat).strokeCircle(x, y, RING + beat * 9);
    this.work.fillStyle(PALETTE.ink).fillRect(x - 3, y - 6, 7, 12);
    this.work
      .fillStyle(PALETTE.gold)
      .fillRect(x - 1, y - 5, 3, 6)
      .fillRect(x - 1, y + 3, 3, 2);
  }

  /** What a judge has blocked is gray, with a gavel on it. */
  private block(state: GameState): void {
    const blocked = new Set(
      running(state)
        .filter(({ buff }) => buff.id === "judge")
        .map(({ thing }) => thing),
    );
    for (const [id, { image }] of this.sites) {
      const gavel = this.gavels.get(id);
      if (blocked.has(id)) {
        image.setTint(0x6a_64_70);
        const { x, y } = this.locate(thingOf(id).at);
        const over =
          gavel ??
          this.scene.add
            .image(0, 0, "buffs-tiny", BUFFS.indexOf(buffOf("judge")))
            .setDepth(DEPTH.pins + 0.85);
        this.gavels.set(id, over.setPosition(x, y - Math.round(image.height / 2)));
      } else if (gavel) {
        image.clearTint();
        gavel.destroy();
        this.gavels.delete(id);
      }
    }
  }

  /** The state with a fight to pick, if this is where its ring is. */
  daredAt({ x, y }: Point, reach: number): string | null {
    const fight =
      this.state && this.dressed === WON_2024.era && !isCounting(this.state)
        ? nextFight(this.state)
        : null;
    if (!fight) {
      return null;
    }
    const at = this.locate(fight.state);
    return Math.hypot(at.x - x, at.y - y) <= RING + reach ? fight.state : null;
  }

  /** Gold for good, on a state that he has just picked a fight with. */
  gild(name: string, calm: boolean): Point {
    this.light(name, !calm);
    const at = this.locate(name);
    if (!calm) {
      this.flakes(at.x, at.y);
    }
    return at;
  }

  /** Every frame. */
  show(state: GameState): void {
    this.state = state;
    const { done, of } = progress(state, this.dressed);
    const text = this.sheet.sign(Math.floor((done / of) * 100), state);
    if (this.title.text !== text) {
      this.title.setText(text);
      this.sign.setSize(this.title.width + 12, 13).setOrigin(0.5);
    }
    this.work.clear();
    works
      .of(state)
      .waiting.filter(isThing)
      .forEach((id) => this.point(thingOf(id)));
    for (const site of this.sites.values()) {
      this.build(site, state);
    }
    for (const id of Object.keys(works.of(state).runs)) {
      const thing = thingOf(id);
      if (thing.era === this.dressed) {
        this.gauge(thing, runOf(state, thing));
      }
    }
    this.dare(state);
    this.block(state);
    if (this.dressed === COUNT.era) {
      this.peel(state);
    }
    if (this.dressed === RETURN.era) {
      this.turn(state);
    }
  }

  /** It comes down where it really stood, and the ground it stands on is his. */
  land(thing: Thing, calm: boolean): Point {
    const site = this.site(thing);
    if (!calm) {
      const { y } = site.image;
      site.image.setY(y - DROP.from).setAlpha(0.4);
      this.scene.tweens.add({
        targets: site.image,
        y,
        alpha: 1,
        duration: DROP.ms,
        ease: "Quad.easeIn",
        onComplete: () => this.wobble(site.image, 1.6, 0.5),
      });
    }
    if (thing.kind === "finale") {
      this.polish(site, calm);
    }
    thing.lights.forEach((name) => this.light(name, !calm));
    return this.locate(thing.at);
  }

  find({ x, y }: Point): Rect | null {
    if (this.state && isCounting(this.state)) {
      this.found = null;
      return null;
    }
    const front = [...this.sites.values()].toSorted((a, b) => b.image.depth - a.image.depth);
    const near = front.filter(({ image: { x: across, y: foot, width, height } }) => {
      return x >= across - width / 2 && x <= across + width / 2 && y >= foot - height && y <= foot;
    });
    // What can be seen there comes before the empty corner of a picture in front of it.
    const hit = near.find(({ image }) => this.painted(image, x, y)) ?? near[0];
    this.found = hit
      ? {
          thing: hit.thing,
          area: {
            x: hit.image.x - hit.image.width / 2,
            y: hit.image.y - hit.image.height,
            width: hit.image.width,
            height: hit.image.height,
          },
        }
      : null;
    return this.found?.area ?? null;
  }

  /** Where one of his things is on the screen. Null if it is on another map. */
  boundsOf(id: string): Rect | null {
    const site = this.sites.get(id);
    if (!site) {
      return null;
    }
    const { x, y } = this.locate(site.thing.at);
    const { width, height } = site.image;
    return { x: x - width / 2, y: y - height, width, height };
  }

  /** The thing at a point, or else the nearest one no further off than this. */
  thingAt({ x, y }: Point, reach: number): Thing | null {
    const under = this.find({ x, y });
    if (under && this.found) {
      return this.found.thing;
    }
    if (this.state && isCounting(this.state)) {
      return null;
    }
    const off = ({ image }: Site): number =>
      Math.max(
        Math.abs(x - image.x) - image.width / 2,
        Math.abs(y - (image.y - image.height / 2)) - image.height / 2,
      );
    const [nearest] = [...this.sites.values()].toSorted((a, b) => off(a) - off(b));
    return nearest && off(nearest) <= reach ? nearest.thing : null;
  }

  private painted(
    { x, y, width, height, texture }: Phaser.GameObjects.Image,
    across: number,
    down: number,
  ) {
    const left = Math.floor(across - (x - width / 2));
    const top = Math.floor(down - (y - height));
    return (this.scene.textures.getPixelAlpha(left, top, texture.key) ?? 0) > 0;
  }

  collect(): { at: Point } | null {
    if (this.state && isCounting(this.state)) {
      return null;
    }
    const { state } = this;
    const paying = [...this.sites.values()].filter(
      ({ thing }) => state !== null && yieldOf(state, thing) > 0,
    );
    const site = paying[Math.floor(Math.random() * paying.length)];
    if (!site || this.scene.tweens.isTweening(site.image)) {
      return null;
    }
    this.wobble(site.image, 0.8, 1.3);
    const { x, y } = this.locate(site.thing.at);
    return { at: { x, y: y - site.image.height * 0.7 } };
  }

  locate(at: Point | string): Point {
    const { x, y } = typeof at === "string" ? this.middle(at) : at;
    return { x: Math.round(this.corner.x + x), y: Math.round(this.corner.y + y) };
  }

  /** The middle of one of its districts or states. */
  middle(name: string): Point {
    const cut = this.sheet.cuts[name];
    return cut
      ? { x: cut.left + cut.width / 2, y: cut.top + cut.height / 2 }
      : { x: HALF, y: TABLE.land.top + TABLE.land.tall / 2 };
  }

  /** Everything stands where it really stood. */
  private site(thing: Thing): Site {
    const known = this.sites.get(thing.id);
    if (known) {
      return known;
    }
    const { x, y } = this.locate(thing.at);
    const depth = DEPTH.pins + thing.at.y / 1000;
    const image = this.scene.add.image(x, y, onMap(thing.art)).setOrigin(0.5, 1).setDepth(depth);
    const site: Site = { thing, image };
    this.sites.set(thing.id, site);
    return site;
  }

  /** More of it, and it shows. */
  grow(thing: Thing, calm: boolean): Point {
    const site = this.site(thing);
    if (this.state) {
      this.build(site, this.state);
    }
    if (!calm) {
      this.wobble(site.image, 1.25, 0.8);
    }
    return this.locate(thing.at);
  }

  /** Shows as much on it as he has put into it. */
  private build({ thing, image }: Site, state: GameState): void {
    if (thing.kind !== "building") {
      return;
    }
    const step = Math.min(STEPS, stakeIn(state, thing) - 1);
    const key = pictureOf(this.scene, thing, step, works.of(state).upgraded.includes(thing.id));
    if (image.texture.key !== key) {
      image.setTexture(key);
      const { foot = 0 } = image.texture.customData as { foot?: number };
      image.setOrigin(0.5, 1 - foot / image.height);
    }
  }

  private polish(site: Site, calm: boolean): void {
    if (site.shine) {
      return;
    }
    const { x, y, depth } = site.image;
    site.shine = this.scene.add
      .image(x, y, onMap(site.thing.art))
      .setOrigin(0.5, 1)
      .setDepth(depth + 0.01)
      .setTint(0xff_d0_50)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.8);
    if (!calm) {
      this.scene.tweens.add({
        targets: site.shine,
        alpha: 0.35,
        duration: 380,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  /** How long a stunt still lasts, or how much a product still sells, under its picture. */
  private gauge(thing: Thing, share: number): void {
    const { x, y, height } = this.site(thing).image;
    const left = Math.round(x) - GAUGE / 2;
    const top = thing.at.y > EDGE ? y - height - 5 : y + 2;
    this.work.fillStyle(PALETTE.ink).fillRect(left - 1, top, GAUGE + 2, 4);
    this.work
      .fillStyle(thing.kind === "stunt" ? PALETTE.gold : PALETTE.green)
      .fillRect(left, top + 1, Math.ceil(GAUGE * (thing.kind === "stunt" ? 1 - share : share)), 2);
  }

  /** A sign over a thing with something to decide about it, until its turn comes. */
  private point(thing: Thing): void {
    if (thing.era !== this.dressed) {
      return;
    }
    const { x, y, height } = this.site(thing).image;
    const top = y - height - 13;
    this.work.fillStyle(PALETTE.ink).fillRect(x - 4, top, 9, 11);
    this.work.fillStyle(PALETTE.gold).fillRect(x - 3, top + 1, 7, 9);
    this.work
      .fillStyle(PALETTE.ink)
      .fillRect(x, top + 2, 1, 4)
      .fillRect(x, top + 8, 1, 1);
  }

  private light(name: string, flash: boolean): void {
    const { lit, cuts } = this.sheet;
    const cut = cuts[name];
    if (!cut || this.lights.has(name)) {
      return;
    }
    const at = this.locate({ x: cut.left, y: cut.top });
    const image = this.scene.add
      .image(at.x, at.y, lit, name)
      .setOrigin(0)
      .setDepth(DEPTH.map + 0.1 + this.lights.size / 1000);
    this.lights.set(name, image);
    if (flash) {
      image.setAlpha(0);
      this.scene.tweens.add({ targets: image, alpha: 1, duration: 420, ease: "Bounce.easeOut" });
    }
  }

  private settle(): void {
    const { x, y } = this.corner;
    this.base.setPosition(x, y);
    const { cuts } = this.sheet;
    for (const [name, image] of this.names) {
      const { left, top } = cuts[name]!;
      image.setPosition(x + left, y + top);
    }
    const middle = { x: x + HALF, y: y + TABLE.land.top - 10 };
    this.sign.setPosition(middle.x, middle.y);
    this.title.setPosition(middle.x, middle.y);
    for (const image of this.lights.values()) {
      const cut = cuts[image.frame.name];
      if (cut) {
        image.setPosition(x + cut.left, y + cut.top);
      }
    }
    for (const { thing, image, shine } of this.sites.values()) {
      const spot = this.locate(thing.at);
      this.scene.tweens.killTweensOf(image);
      image.setPosition(spot.x, spot.y).setScale(1).setAlpha(1);
      shine?.setPosition(spot.x, spot.y);
    }
  }

  private wobble(image: Phaser.GameObjects.Image, x: number, y: number): void {
    image.setScale(x, y);
    this.scene.tweens.add({ targets: image, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }
}
