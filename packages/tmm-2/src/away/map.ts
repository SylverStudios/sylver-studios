import Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look } from "../art/looks.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { TableMap } from "../stage/stage.ts";
import { middleOf, TABLE } from "../ui/tilt.ts";
import { boundsOf } from "../ui/tips.ts";
import { ADMIRED, PLAYED } from "./balance.ts";
import { thingOf, thingsOf } from "./facts.ts";
import type { Thing } from "./facts.ts";
import maps from "./maps.json";
import { admired, FINALE, progress, stopFor, works } from "./model.ts";
import { litMap, onMap } from "./pictures.ts";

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
  /** Printed over everything that is lit. */
  labels?: string;
  sign: (share: number) => string;
  /** What there will be is drawn in this colour, until there is. */
  blueprint: number;
}

const SHEETS: Readonly<Partial<Record<EraId, Sheet>>> = {
  "trust-fund-kid": {
    labels: "labels",
    sign: (share) => `FRED'S NEW YORK: ${share}% YOURS`,
    blueprint: 0xe8_f4_ff,
  },
  casinos: { sign: (share) => `THE EAST COAST: ${share}% LIT`, blueprint: 0xff_7a_d0 },
  apprentice: { sign: (share) => `AMERICA: ${share}% STICKERED`, blueprint: 0xff_e9_8a },
};
const CUTS: Readonly<Partial<Record<EraId, Readonly<Record<string, Cut>>>>> = maps;

/** Everything the map of one era is made of. */
function sheetOf(id: EraId) {
  const { sheet } = PLAYED.find((each) => each.id === id)!;
  return { ...SHEETS[id]!, cuts: CUTS[id]!, base: onMap(sheet), lit: litMap(sheet) };
}

const HALF = TABLE.width / 2;
/** How far down the sheet of names the first one goes. */
const MANHATTAN = 14;

interface Site {
  thing: Thing;
  /** What there will be, until there is. */
  plan: Phaser.GameObjects.Image;
  image: Phaser.GameObjects.Image;
  /** What ends an era is the only thing here that shines. */
  shine?: Phaser.GameObjects.Image;
}

/** The map of one era, as it lies on the table. Everything he has stands where it really stood. */
export class EraMap implements TableMap {
  private readonly scene: Phaser.Scene;
  private readonly base: Phaser.GameObjects.Image;
  private readonly labels: Phaser.GameObjects.Image;
  private readonly sign: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly work: Phaser.GameObjects.Graphics;
  private readonly lights = new Map<string, Phaser.GameObjects.Image>();
  private readonly sites = new Map<string, Site>();
  /** The top left corner of the picture of the table, on the screen. */
  private corner: Point = { x: 0, y: 0 };
  private dressed: EraId;
  private state: GameState | null = null;
  private found: { thing: Thing; area: Rect } | null = null;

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
    const { base, lit } = this.sheet;
    this.base = scene.add.image(0, 0, base).setOrigin(0).setDepth(DEPTH.map);
    this.labels = scene.add
      .image(0, 0, lit)
      .setOrigin(0)
      .setDepth(DEPTH.pins + 0.3);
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

  get pointed(): { thing: Thing; area: Rect } | null {
    return this.found;
  }

  dress(id: EraId): void {
    const moved = id !== this.dressed;
    this.dressed = id;
    const { fill, trim, text } = look(id).plate;
    this.sign.setFillStyle(fill).setStrokeStyle(1, trim);
    this.title.setTint(text);
    const { base, lit, cuts, labels } = this.sheet;
    this.base.setTexture(base);
    const cut = labels === undefined ? undefined : cuts[labels];
    this.labels.setVisible(cut !== undefined);
    if (cut && labels !== undefined) {
      this.labels.setTexture(lit, labels);
    }
    if (moved) {
      for (const image of this.lights.values()) {
        image.destroy();
      }
      for (const { image, plan, shine } of this.sites.values()) {
        image.destroy();
        plan.destroy();
        shine?.destroy();
      }
      this.lights.clear();
      this.sites.clear();
      if (this.state) {
        this.restore(this.state);
      }
    }
    this.settle();
  }

  place(rect: Rect): void {
    const { x, y } = middleOf(rect);
    this.corner = { x: x - HALF, y: y - TABLE.land.top };
    this.settle();
  }

  restore(state: GameState): void {
    for (const thing of thingsOf(this.dressed)) {
      if (works.of(state).done.includes(thing.id)) {
        this.stand(thing);
        thing.lights.forEach((name) => this.light(name, false));
      }
    }
    this.show(state);
  }

  /** Every frame. Whatever is being built goes up a little further. */
  show(state: GameState): void {
    this.state = state;
    const { done, of } = progress(state, this.dressed);
    const last = admired(state);
    const text = this.sheet.sign(Math.floor(((done + (last ? 1 : 0)) / of) * 100));
    if (this.title.text !== text) {
      this.title.setText(text);
      this.sign.setSize(this.title.width + 12, 13).setOrigin(0.5);
    }
    this.work.clear();
    // Trump Tower goes up where the map says MANHATTAN, and he would not have it the other way round.
    const covered = FINALE in works.of(state).jobs ? MANHATTAN : 0;
    this.labels.setCrop(0, covered, this.labels.width, this.labels.height - covered);
    const { waiting, open } = works.of(state);
    waiting.forEach((id) => this.point(thingOf(id), false));
    if (open) {
      this.point(thingOf(open.thing), true);
    }
    for (const [row, { thing: id, left }] of Object.entries(works.of(state).jobs)) {
      const thing = thingOf(id);
      if (thing.era === this.dressed && thing !== last) {
        const early = thing.row === null ? ADMIRED : 0;
        this.raise(thing, 1 - (left - early) / (thing.seconds - early), stopFor(state, row) > 0);
      }
    }
  }

  /** The last of it goes on, and the ground it stands on is his. */
  finish(thing: Thing, calm: boolean): Point {
    const site = this.stand(thing);
    if (!calm) {
      this.wobble(site.image, 1.6, 0.5);
    }
    if (thing.row === null) {
      this.polish(site, calm);
    }
    thing.lights.forEach((name) => this.light(name, !calm));
    return this.locate(thing.at);
  }

  find({ x, y }: Point): Rect | null {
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
    const paying = [...this.sites.values()].filter(({ image }) => !image.isCropped);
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

  /** Nothing in these eras leaves a mark of its own. */
  stamp(_id: string, _texture: string, at: Point | string): Point {
    return this.locate(at);
  }

  private site(thing: Thing): Site {
    const known = this.sites.get(thing.id);
    if (known) {
      return known;
    }
    const { x, y } = this.locate(thing.at);
    const depth = DEPTH.pins + thing.at.y / 1000;
    const draw = () =>
      this.scene.add.image(x, y, onMap(thing.art)).setOrigin(0.5, 1).setDepth(depth);
    const plan = draw()
      .setTint(this.sheet.blueprint)
      .setTintMode(Phaser.TintModes.FILL)
      .setAlpha(0.5);
    const site = { thing, plan, image: draw() };
    this.sites.set(thing.id, site);
    return site;
  }

  private stand(thing: Thing): Site {
    const site = this.site(thing);
    site.plan.setVisible(false);
    site.image.setCrop().setVisible(true).clearTint();
    return site;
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

  private raise(thing: Thing, share: number, stopped: boolean): void {
    const { image, plan } = this.site(thing);
    const { width, height, x, y } = image;
    const up = Math.round(height * Math.min(1, Math.max(0, share)));
    plan.setVisible(true);
    image.setVisible(up > 0).setCrop(0, height - up, width, up);
    const [left, right] = [Math.round(x - width / 2) - 2, Math.round(x + width / 2) + 1];
    const deck = y - up;
    this.work.fillStyle(PALETTE.ink).fillRect(left, y - height - 2, 1, height + 2);
    this.work.fillRect(right, y - height - 2, 1, height + 2);
    this.work.fillStyle(0xd9_9a_3a).fillRect(left, deck - 1, right - left + 1, 2);
    this.work.fillStyle(PALETTE.ink).fillRect(left, y + 2, right - left + 1, 4);
    this.work
      .fillStyle(stopped ? PALETTE.red : PALETTE.gold)
      .fillRect(left + 1, y + 3, Math.round((right - left - 1) * share), 2);
  }

  /** Marks a thing with something to decide about it: an arrow for the one he is deciding, and a sign for one that waits. */
  private point(thing: Thing, now: boolean): void {
    if (thing.era !== this.dressed) {
      return;
    }
    const { x, y, height } = this.site(thing).image;
    const beat = now ? Math.round(Math.sin(this.scene.time.now / 160) * 2) : 0;
    const top = y - height - 13 + beat;
    if (!now) {
      this.work.fillStyle(PALETTE.ink).fillRect(x - 4, top, 9, 11);
      this.work.fillStyle(PALETTE.gold).fillRect(x - 3, top + 1, 7, 9);
      this.work
        .fillStyle(PALETTE.ink)
        .fillRect(x, top + 2, 1, 4)
        .fillRect(x, top + 8, 1, 1);
      return;
    }
    this.work.lineStyle(1, PALETTE.gold, 0.9).strokeEllipse(x, y - 1, 34 - beat * 2, 12 - beat);
    for (const [colour, grown] of [
      [PALETTE.ink, 1],
      [PALETTE.gold, 0],
    ] as const) {
      this.work.fillStyle(colour).fillRect(x - 2 - grown, top - 6 - grown, 5 + grown * 2, 8);
      for (let i = 0; i < 6 + grown; i++) {
        const half = 5 + grown - i;
        this.work.fillRect(x - half, top + 1 + i, half * 2 + 1, 1);
      }
    }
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
    const { cuts, labels } = this.sheet;
    const print = labels === undefined ? undefined : cuts[labels];
    if (print) {
      this.labels.setPosition(x + print.left, y + print.top);
    }
    const middle = { x: x + HALF, y: y + TABLE.land.top - 10 };
    this.sign.setPosition(middle.x, middle.y);
    this.title.setPosition(middle.x, middle.y);
    for (const [name, image] of this.lights) {
      const cut = cuts[name];
      if (cut) {
        image.setPosition(x + cut.left, y + cut.top);
      }
    }
    for (const { thing, image, plan, shine } of this.sites.values()) {
      const spot = this.locate(thing.at);
      this.scene.tweens.killTweensOf(image);
      image.setPosition(spot.x, spot.y).setScale(1);
      plan.setPosition(spot.x, spot.y);
      shine?.setPosition(spot.x, spot.y);
    }
  }

  private wobble(image: Phaser.GameObjects.Image, x: number, y: number): void {
    image.setScale(x, y);
    this.scene.tweens.add({ targets: image, scale: 1, duration: 520, ease: "Elastic.easeOut" });
  }
}
