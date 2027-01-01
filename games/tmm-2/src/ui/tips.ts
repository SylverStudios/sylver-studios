import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { Tip } from "../content/tips.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { between, Paragraphs } from "./typography.ts";

/** A label that explains itself. Null bounds mean it is not on screen. */
export interface TipSpot {
  bounds: () => Rect | null;
  tip: () => Tip;
  /** The whole of it is something to press, so a finger has to hold it to ask. */
  press?: boolean;
  /** Of no use to a finger, like the name of a key. */
  mouseOnly?: boolean;
  /** Pressing it does nothing until it is held, so a finger gets the tip and the press. */
  heldToUse?: boolean;
  /**
   * For something with no box, like a country: finds what of it is at a point, or this near. Bounds
   * are those of the last thing found. It answers after every label, and never under a button.
   */
  find?: (point: Point, reach: number) => Rect | null;
  /** There is nothing to press here, and it looks like there might be, so a click explains it. */
  clickToAsk?: boolean;
  /** It is plain that it can be asked about, so it needs no dotted line. */
  bare?: boolean;
  /** It is printed on a card, so it answers even where a card covers the game. */
  onCard?: boolean;
  /** Where the explanation goes, given its size. Over the label, unless given. */
  put?: (size: { width: number; height: number }) => Point;
  /** Null to print its picture over the words. Otherwise it is this wide, with the picture beside them. */
  across?: () => number | null;
  /** A finger has just been held on it. */
  onAsk?: () => void;
}

/** Does what the button does. `down` says the finger or mouse is still on it and may be held there. */
type Act = (down: boolean) => void;

interface Touch {
  act: Act;
  spot: TipSpot;
  pointer: Phaser.Input.Pointer;
  ms: number;
}

/** A finger still down after this long is asking, not pressing. */
const ASK_MS = 380;
/** A second tap this soon after the first is no question, so it acts at once and can be held. */
const AGAIN_MS = 400;
const SLIP = 14;
/** What a key asked for closes by itself, because nobody points at anything. */
const TOLD_MS = 10_000;

/** Fingers are bigger than labels. */
const REACH = {
  mouse: { x: 3, y: 3, least: 0, find: 1 },
  touch: { x: 5, y: 3, least: 17, find: 5 },
};
const HOVER_MS = 220;
const PAD = { x: 9, y: 6 };
const WIDEST = 208;
const GAP = 6;
const SKY = 0xa9_cf_e6;

export const boundsOf = (object: Phaser.GameObjects.BitmapText): Rect | null =>
  object.visible && object.text !== "" ? object.getBounds() : null;

/** Whether a card lies over the middle of a label. */
const covers = (card: Rect, { x, y, width, height }: Rect): boolean => {
  const [across, down] = [x + width / 2 - card.x, y + height / 2 - card.y];
  return across >= 0 && across <= card.width && down >= 0 && down <= card.height;
};

/**
 * Explains whatever you hover over, or hold a finger on. A tap acts, wherever there is something to
 * press, and explains where there is not. Dotted lines mark the labels with something to say.
 */
export class Tips {
  enabled = false;
  /** Whatever card is up. A label underneath it is out of reach. */
  card: () => Rect | null = () => null;
  /** While he is asleep, the only places where a label still answers. */
  private only: ReadonlyArray<Rect> | null = null;
  private readonly scene: Phaser.Scene;
  private readonly spots: Array<TipSpot> = [];
  private readonly dots: Phaser.GameObjects.Graphics;
  private readonly cardDots: Phaser.GameObjects.Graphics;
  private readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly trim: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly body: Paragraphs;
  /** For something that runs out. */
  private readonly face: Phaser.GameObjects.Image;
  private readonly left: Phaser.GameObjects.BitmapText;
  private readonly foot: Phaser.GameObjects.BitmapText;
  /** For something with a picture of its own. */
  private readonly sky: Phaser.GameObjects.Rectangle;
  private readonly picture: Phaser.GameObjects.Image;
  private shown: TipSpot | null = null;
  private pinned = false;
  private hoverMs = 0;
  /** How much longer an explanation stays that nobody asked for, which press it came from and where the mouse was then. */
  private told: { ms: number; press: number; x: number; y: number } | null = null;
  /**
   * Someone clicking wants the button, not the explanation. This is what they clicked, as it was before that.
   * Once anything else is under the mouse, because it has moved or because the click changed what is there, it is explained again.
   */
  private quiet: { spot: TipSpot | null; title: string } | null = null;
  /** The press that is from. */
  private quietFrom = 0;
  private readonly touches = new Map<number, Touch>();
  private readonly taken = new Set<number>();
  private lastTap: { spot: TipSpot; at: number } | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    // A line belongs to its label, so whatever passes in front of the label passes in front of the line.
    this.dots = scene.add.graphics().setDepth(DEPTH.words - 0.5);
    this.cardDots = scene.add.graphics().setDepth(DEPTH.crossing + 1);
    this.plate = scene.add.rectangle(0, 0, 10, 10, PALETTE.gold).setOrigin(0);
    this.plate.setStrokeStyle(1, PALETTE.ink);
    this.trim = scene.add.rectangle(2, 2, 10, 10, PALETTE.velvet).setOrigin(0);
    this.title = scene.add.bitmapText(PAD.x, PAD.y + 1, "label", "").setTint(PALETTE.gold);
    this.body = new Paragraphs(scene);
    this.face = scene.add.image(PAD.x + 14, PAD.y + 15, "buffs").setVisible(false);
    this.left = scene.add.bitmapText(0, 0, "label", "").setLineSpacing(3);
    this.foot = scene.add.bitmapText(0, 0, "label", "").setTint(PALETTE.dim).setLineSpacing(2);
    this.sky = scene.add.rectangle(PAD.x, PAD.y + 13, 10, 10, SKY).setOrigin(0);
    this.picture = scene.add.image(0, 0, "seal").setOrigin(0.5, 1);
    this.root = scene.add
      .container(0, 0, [
        this.plate,
        this.trim,
        this.sky,
        this.picture,
        this.title,
        this.body.root,
        this.face,
        this.left,
        this.foot,
      ])
      .setDepth(DEPTH.tip)
      .setVisible(false);
    scene.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (!pointer.wasTouch) {
        if (this.told?.press === pointer.downTime) {
          return;
        }
        const spot = this.at(pointer, "mouse");
        const found = spot?.find || spot?.clickToAsk ? spot : null;
        if (found) {
          this.quiet = null;
        } else if (this.quietFrom !== pointer.downTime) {
          this.silence(pointer);
        }
        this.open(found);
        return;
      }
      const taken = this.taken.delete(pointer.id);
      const last = this.shown?.bounds();
      const spot = taken ? null : this.at(pointer, "touch");
      const next = spot?.bounds();
      const again = spot === this.shown && last?.x === next?.x && last?.y === next?.y;
      this.open(!spot || spot.press || again ? null : spot, true);
    });
    scene.input.on("pointerup", ({ id, downTime, upTime }: Phaser.Input.Pointer) => {
      const touch = this.touches.get(id);
      if (this.pinned && this.shown?.heldToUse && upTime - downTime >= ASK_MS) {
        this.open(null);
      }
      if (!touch) {
        return;
      }
      this.touches.delete(id);
      // By the browser's clock, for a phone too busy to have drawn a frame in between.
      if (upTime - downTime >= ASK_MS) {
        this.ask(touch);
      } else {
        this.lastTap = { spot: touch.spot, at: scene.time.now };
        touch.act(false);
      }
    });
  }

  add(...spots: ReadonlyArray<TipSpot>): void {
    this.spots.push(...spots);
  }

  /** Only labels in these places answer from now on, and the others go quiet at once. Null lets all of them answer. */
  limit(only: ReadonlyArray<Rect> | null): void {
    this.only = only;
    if (only) {
      this.touches.clear();
      if (this.shown && !this.answers(this.shown)) {
        this.open(null);
      }
    }
  }

  private answers({ find, bounds }: TipSpot): boolean {
    if (!this.only) {
      return true;
    }
    const area = find ? null : bounds();
    return area !== null && this.only.some((place) => covers(place, area));
  }

  /** Where the explanation is, while one is up. */
  get bounds(): Rect | null {
    const { x, y } = this.root;
    return this.shown ? { x, y, width: this.plate.width, height: this.plate.height } : null;
  }

  /** Whether this press was a finger on a label printed on a card, so the card should stay. */
  claims(pointer: Phaser.Input.Pointer): boolean {
    const spot = pointer.wasTouch ? this.at(pointer, "touch") : null;
    return spot?.onCard === true && !spot.press;
  }

  /** Explains something that was pressed and cannot be had yet. It stays until the next press, or until the mouse goes somewhere. */
  tell(spot: TipSpot): void {
    if (this.enabled) {
      const { activePointer, mousePointer } = this.scene.input;
      this.open(spot, true);
      this.told = {
        ms: TOLD_MS,
        press: activePointer.downTime,
        x: mousePointer.worldX,
        y: mousePointer.worldY,
      };
    }
  }

  /** Says no more until somebody points at something else. */
  hush(): void {
    this.open(null);
    const { mousePointer } = this.scene.input;
    this.silence(mousePointer, this.at(mousePointer, "mouse"));
  }

  /**
   * While Phaser is still telling buttons of a press, asking it what else is under the mouse makes one hear of it twice.
   * A button covers anything on the map anyway, so unless told otherwise this looks at the labels alone.
   */
  private silence(pointer: Phaser.Input.Pointer, spot = this.labelAt(pointer, "mouse")): void {
    this.quiet = { spot, title: spot?.tip().title ?? "" };
    this.quietFrom = pointer.downTime;
  }

  /** This press is spoken for, so no label near it answers. */
  take(pointer: Phaser.Input.Pointer): void {
    if (pointer.wasTouch) {
      this.taken.add(pointer.id);
    } else {
      this.silence(pointer);
    }
  }

  /**
   * Every button with a tip is pressed through this. A mouse acts at once. A finger acts when it
   * lifts, or gets the explanation if it stays: of `spot`, or else of whatever label is under it.
   */
  tap(pointer: Phaser.Input.Pointer, act: Act, spot: TipSpot | null = null): void {
    this.take(pointer);
    const asked = pointer.wasTouch && this.enabled ? (spot ?? this.at(pointer, "touch")) : null;
    const { now } = this.scene.time;
    const again = this.lastTap?.spot === asked && now - (this.lastTap?.at ?? 0) < AGAIN_MS;
    if (!asked || (again && !asked.onAsk)) {
      this.lastTap = asked && { spot: asked, at: now };
      act(true);
      return;
    }
    this.touches.set(pointer.id, { act, spot: asked, pointer, ms: 0 });
  }

  update(deltaMs: number): void {
    this.drawDots();
    this.wait(deltaMs);
    if (!this.enabled) {
      this.open(null);
      return;
    }
    if (this.pinned) {
      this.runOut(deltaMs);
      this.leave();
    } else {
      this.hover(deltaMs);
    }
    this.refresh();
  }

  private wait(deltaMs: number): void {
    for (const [id, touch] of this.touches) {
      touch.ms += deltaMs;
      const { downX, downY, worldX, worldY } = touch.pointer;
      if (Math.hypot(worldX - downX, worldY - downY) > SLIP) {
        this.touches.delete(id);
      } else if (touch.ms >= ASK_MS) {
        this.touches.delete(id);
        this.ask(touch);
      }
    }
  }

  /** What somebody asked for stays until the next press, unless a card lands on it. */
  private leave(): void {
    const area = this.shown?.bounds();
    if (area && !this.shown?.onCard && this.buried(area)) {
      this.open(null);
    }
  }

  private runOut(deltaMs: number): void {
    const { told } = this;
    if (told) {
      told.ms -= deltaMs;
      const { worldX, worldY } = this.scene.input.mousePointer;
      if (told.ms <= 0) {
        this.open(null);
      } else if (Math.hypot(worldX - told.x, worldY - told.y) > SLIP) {
        // From here on it is up to whatever the mouse points at.
        this.pinned = false;
        this.told = null;
        this.quiet = null;
      }
    }
  }

  private buried(area: Rect): boolean {
    const card = this.card();
    return card !== null && covers(card, area);
  }

  private ask({ spot }: Touch): void {
    this.open(spot, true);
    spot.onAsk?.();
  }

  private hover(deltaMs: number): void {
    const { mousePointer, isOver } = this.scene.input;
    const mouse = mousePointer && isOver && !mousePointer.wasTouch;
    const spot = mouse ? this.at(mousePointer, "mouse") : null;
    if (this.quiet && spot && spot === this.quiet.spot && spot.tip().title === this.quiet.title) {
      return;
    }
    this.quiet = null;
    this.hoverMs = spot ? this.hoverMs + deltaMs : 0;
    if (!spot || this.shown || this.hoverMs >= HOVER_MS) {
      this.open(spot);
    }
  }

  /** What has no box of its own at a point, unless there is something to press or a card in front. */
  private under(pointer: Phaser.Input.Pointer, reach: number): TipSpot | null {
    const { worldX: x, worldY: y } = pointer;
    const card = this.card();
    const behind = card && covers(card, { x, y, width: 0, height: 0 });
    if (behind || this.scene.input.hitTestPointer(pointer).length > 0) {
      return null;
    }
    return this.spots.find((spot) => this.answers(spot) && spot.find?.({ x, y }, reach)) ?? null;
  }

  private at(pointer: Phaser.Input.Pointer, by: "mouse" | "touch"): TipSpot | null {
    const label = this.labelAt(pointer, by);
    return label ?? (this.enabled ? this.under(pointer, REACH[by].find) : null);
  }

  private labelAt(pointer: Phaser.Input.Pointer, by: "mouse" | "touch"): TipSpot | null {
    if (!this.enabled) {
      return null;
    }
    const { worldX, worldY } = pointer;
    const reach = REACH[by];
    const card = this.card();
    let closest: TipSpot | null = null;
    let least = Infinity;
    for (const spot of this.spots) {
      const area = spot.find || (by === "touch" && spot.mouseOnly) ? null : spot.bounds();
      if (!area || !this.answers(spot) || (card && !spot.onCard && covers(card, area))) {
        continue;
      }
      const dx = Math.abs(worldX - area.x - area.width / 2);
      const dy = Math.abs(worldY - area.y - area.height / 2);
      const inside =
        dx <= Math.max(area.width, reach.least) / 2 + reach.x &&
        dy <= Math.max(area.height, reach.least) / 2 + reach.y;
      const far = Math.max(0, dx - area.width / 2) + dy;
      if (inside && far < least) {
        closest = spot;
        least = far;
      }
    }
    return closest;
  }

  private open(spot: TipSpot | null, pinned = false): void {
    this.pinned = pinned && spot !== null;
    this.told = null;
    if (spot === this.shown) {
      return;
    }
    this.shown = spot;
    document.body.dataset["tip"] = spot?.tip().title ?? "";
    this.root.setVisible(spot !== null);
    if (spot) {
      this.refresh();
      this.scene.tweens.killTweensOf(this.root);
      this.root.setScale(0.92).setAlpha(0.4);
      this.scene.tweens.add({ targets: this.root, scale: 1, alpha: 1, duration: 90 });
    }
  }

  /** Keeps the numbers live, and closes when the label goes away. */
  private refresh(): void {
    const area = this.shown?.bounds();
    if (!this.shown || !area) {
      this.open(null);
      return;
    }
    const { title, body: all, running, picture } = this.shown.tip();
    const body = this.pinned ? all.replace(/ Key: .\.$/, "") : all;
    const { width, height } = this.scene.scale;
    const heading = title.toUpperCase();
    if (this.title.text !== heading) {
      this.title.setText(heading);
    }
    this.sky.setVisible(picture !== undefined);
    this.picture.setVisible(picture !== undefined);
    if (picture !== undefined && this.picture.texture.key !== picture) {
      this.picture.setTexture(picture);
    }
    const across = picture === undefined ? null : (this.shown.across?.() ?? null);
    const column = across === null ? 0 : this.picture.width + 16;
    const most = across === null ? Math.min(WIDEST, width - 30) : across - PAD.x * 2 - column;
    this.body.write(body, most);
    const beside = running ? 38 : 0;
    this.face.setVisible(running !== undefined).setFrame(running?.icon ?? 0);
    this.title.setX(PAD.x + beside);
    this.left
      .setText(
        running
          ? `${running.amount}
${running.left}`
          : "",
      )
      .setTint(running?.good ? PALETTE.green : PALETTE.red)
      .setPosition(PAD.x + beside, PAD.y + 15);
    const framed = picture === undefined || across !== null ? 0 : this.picture.height + 8;
    const top = this.title.y + Math.ceil(this.title.height) + between("tied", "label", "body");
    const told = Math.ceil(this.left.y + this.left.height) + between("paragraph", "label", "body");
    this.body.root.setPosition(PAD.x + column, running ? told : top + framed);
    const end = this.body.root.y + this.body.height;
    this.foot
      .setMaxWidth(Math.min(WIDEST, width - 30))
      .setText(running?.from ?? "")
      .setPosition(PAD.x, end + between("paragraph", "body", "label"));
    const wide =
      across ??
      Math.ceil(
        Math.max(
          this.title.width + beside,
          this.left.width + beside,
          this.body.width,
          this.foot.width,
        ),
      ) +
        PAD.x * 2;
    const words = (running ? Math.ceil(this.foot.y + this.foot.height) : end) + PAD.y;
    const tall =
      across === null ? words : Math.max(words, PAD.y * 2 + 13 + this.picture.height + 4);
    this.plate.setSize(wide, tall);
    this.trim.setSize(wide - 4, tall - 4);
    if (across === null) {
      this.sky.setSize(wide - PAD.x * 2, framed - 4);
    } else {
      this.sky.setSize(column - 8, tall - PAD.y - this.sky.y);
    }
    this.picture.setPosition(
      Math.round(this.sky.x + this.sky.width / 2),
      this.sky.y + this.sky.height,
    );
    const at = this.shown.put?.({ width: wide, height: tall });
    if (at) {
      this.root.setPosition(
        Math.round(Math.min(width - wide - 3, Math.max(3, at.x))),
        Math.round(Math.min(height - tall - 3, Math.max(3, at.y))),
      );
      return;
    }
    const x = Math.min(width - wide - 3, Math.max(3, area.x + area.width / 2 - wide / 2));
    const above = area.y - tall - GAP;
    const y = above >= 3 ? above : Math.min(height - tall - 3, area.y + area.height + GAP);
    this.root.setPosition(Math.round(x), Math.round(y));
  }

  private drawDots(): void {
    this.dots.clear();
    this.cardDots.clear();
    if (!this.enabled) {
      return;
    }
    for (const spot of this.spots) {
      const plain = !spot.bare && !spot.mouseOnly && !spot.press && !spot.heldToUse && !spot.find;
      const area = plain ? spot.bounds() : null;
      if (!area || !this.answers(spot) || (!spot.onCard && this.buried(area))) {
        continue;
      }
      const dots = spot.onCard ? this.cardDots : this.dots;
      dots.fillStyle(spot === this.shown ? PALETTE.gold : PALETTE.goldDark, 1);
      const y = Math.round(area.y + area.height);
      for (let x = Math.round(area.x); x < area.x + area.width - 1; x += 3) {
        dots.fillRect(x, y, 1, 1);
      }
    }
  }
}
