import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import type { FontKey } from "../art/art.ts";
import { isAsleep } from "../economy/economy.ts";
import { fetchTranscripts, transcriptOf } from "../audio/transcripts.ts";
import { DEPTH } from "../juice/juice.ts";
import { dockKey } from "../art/looks.ts";
import { centerOf, dockButton, overlap, receiptsButton } from "../layout.ts";
import type { Layout, Rect } from "../layout.ts";
import type { MechanicView, Stage } from "../stage/stage.ts";
import type { Book } from "./book.ts";
import { isCounting, works } from "./model.ts";
import { momentOf } from "./moments.ts";
import type { Moment, Place } from "./moments.ts";
import { chapterOf, readingOf } from "./readings.ts";
import type { Item, Reading } from "./readings.ts";
import { read, reading } from "./receipts.ts";
import { PAPER, print } from "./sheet.ts";
import type { Sheet } from "./sheet.ts";
import type { TipSpot } from "../ui/tips.ts";
import { spotFor } from "./spot.ts";
import type { Shy } from "./spot.ts";

/** This many at once. When another comes, whichever has the least time left makes way. It is in the book. */
const MOST = { wide: 5, tall: 3 };
const WIDEST = { moment: 158, sheet: 320 };
const PAD = 6;
/** The timer, and MORE beside it. */
const BAR = { tall: 3, row: 13, more: 26 };
/** Clear of the nameplate over the map. */
const TOP = 5;
/** Room above a moment for its point, too. */
const HEAD = 9;
/** So that a line of his can be read to the end of it. */
const AFTER_WORDS_MS = 2500;
/** A finger down for longer than this was keeping it there, not pressing it. */
const REST_MS = 380;
/** The least a finger can press, in pixels of the real screen. */
const THUMB = 44;
/** A quote is printed whole or not at all. */
const MOST_WORDS = 120;
/** The frame of RECEIPTS in the sheet of the dock. */
const ICON = 12;
const CROSS = 15;
/** Behind the shouts and any card. An open one is in front of the shouts, because he is reading. */
const LAYER = { moment: DEPTH.shout - 1, sheet: DEPTH.shout + 0.5 };
/** Pixels that nothing may cover, that had better stay clear, and that are only nice to see. */
const MATTERS = { never: 50, much: 4, little: 0.15 };

/** One moment on the screen. */
interface Live {
  item: Item;
  moment: Moment;
  root: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Graphics;
  bar: Phaser.GameObjects.Graphics;
  more: Phaser.GameObjects.BitmapText | null;
  zone: Phaser.GameObjects.Zone;
  bounds: Rect;
  /** Where the timer runs. */
  track: Rect;
  /** His words, while he says them. */
  caption: string;
  leftMs: number;
  totalMs: number;
  /** The finger that is on it. */
  finger: Phaser.Input.Pointer | null;
  held: boolean;
  /** What he has pressed. It is done with the next frame, so that the press goes no further than this. */
  asked: "dismiss" | "open" | null;
}

/** One that has been opened. It has no timer: it stays. */
interface Open {
  item: Item;
  /** When it opened. The press that did it goes on to the rest of the screen, and must not shut it. */
  at: number;
  root: Phaser.GameObjects.Container;
  bounds: Rect;
}

/** `whole` is for one that has to be filled, or something under it would be cut in half. */
interface Room extends Rect {
  whole: boolean;
}

/** A story printed to fit its place. */
interface Fitted {
  area: Room;
  page: Sheet["root"];
  height: number;
}

/** Finds something of his on the screen. Null if it is not there. */
type Find = (place: Place, which: string) => Rect | null;

export interface Moments {
  view: MechanicView;
  /** Opens the story of a thing on the map, where it stands. False if there is none. */
  open: (thing: string, pointer: Phaser.Input.Pointer) => boolean;
}

const opens = ({ id }: Item): boolean => readingOf({ id, paid: 0 }) !== null;

const inside = ({ x, y, width, height }: Rect, at: { worldX: number; worldY: number }): boolean =>
  at.worldX >= x && at.worldX <= x + width && at.worldY >= y && at.worldY <= y + height;

/** A moment is always on the map, whatever it is about, so it never touches the news, the dock or his money. */
const areaOf = ({ map }: Layout): Rect => ({
  x: map.x + 3,
  y: map.y + HEAD,
  width: map.width - 6,
  height: map.height - HEAD - 2,
});

const within = (at: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, at));

/** With its frame, and a little air. */
const framed = ({ x, y, width, height }: Rect): Rect => ({
  x: x - 4,
  y: y - 4,
  width: width + 8,
  height: height + 8,
});

/** Whether any of it would be behind one of these, frames and all. */
const isUnder = ({ x, y, width, height }: Rect, front: ReadonlyArray<Rect>): boolean =>
  front.some((each) =>
    overlap(each, { x: x - 4, y: y - 6, width: width + 8, height: height + 12 }),
  );

/**
 * What happens is on the screen for a moment, where it happens, several at once. Each goes by itself,
 * unless it is pointed at. A press on one puts it away, and MORE opens its story. Nobody ever has to press one. The button to the book is here too.
 */
export function moments(stage: Stage, book: Book, find: Find): Moments {
  const { scene, audio, tips, settings, trump, floor } = stage;
  let layout: Layout | null = null;
  let live: ReadonlyArray<Live> = [];
  let open: Open | null = null;
  /** The press that closed one does not open it again. */
  let closed = { id: "", at: 0 };
  let shown = reading.of(stage.state).told;
  let saying: typeof audio.saying = null;
  fetchTranscripts();

  const icon = scene.add.image(0, 0, dockKey(stage.look), ICON);
  const dot = scene.add
    .rectangle(7, -7, 5, 5, PALETTE.red)
    .setStrokeStyle(1, PALETTE.ink)
    .setVisible(false);
  const button = scene.add.container(0, 0, [icon, dot]).setDepth(DEPTH.hud).setVisible(false);
  let buttonAt: Rect = { x: 0, y: 0, width: 0, height: 0 };
  const spot: TipSpot = {
    bounds: () => (button.visible ? buttonAt : null),
    tip: () => ({
      title: "Receipts",
      body: "Everything you bought, everything you decided, and how everybody left. It keeps, so you can miss things.",
    }),
    press: true,
    // Beside it on a wide screen, or it would be over the sign on the map. On a phone there is only room above.
    put: ({ width, height }) =>
      scene.scale.width >= scene.scale.height
        ? { x: buttonAt.x - width - 6, y: buttonAt.y }
        : { x: buttonAt.x + (buttonAt.width - width) / 2, y: buttonAt.y - height - 6 },
  };
  tips.add(spot);
  const press = scene.add
    .zone(0, 0, 1, 1)
    .setOrigin(1, 0)
    .setInteractive({ useHandCursor: true })
    .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      tips.tap(pointer, book.show, spot);
      scene.tweens.killTweensOf(button);
      button.setScale(1.4);
      scene.tweens.add({ targets: button, scale: 1, duration: 300, ease: "Back.easeOut" });
    });

  /** Whatever is over the map is in front of it, so nothing under that explains itself. */
  const card = tips.card;
  tips.card = () => card() ?? stage.landed ?? open?.bounds ?? null;

  const targetOf = ({ at, which }: Moment): Rect => {
    const { map, dock } = layout!;
    const middle = { x: map.x + map.width / 2, y: map.y + map.height * 0.6, width: 0, height: 0 };
    switch (at) {
      case "trophy":
        return dockButton(dock, 2);
      case "gear":
        return dockButton(dock, 4);
      case "till":
        return { ...stage.till, width: 0, height: 0 };
      default:
        return find(at, which) ?? middle;
    }
  };

  /** Everything open over the map, but for a tooltip. Whatever would be half behind it is taken away until it is gone. */
  const opened = (): ReadonlyArray<Rect> =>
    [
      open?.root.visible ? open.bounds : null,
      floor.bounds,
      stage.landed,
      stage.banner.bounds,
    ].filter((each) => each !== null);

  /** With the tooltip, which a moment waits for too. */
  const inFront = (): ReadonlyArray<Rect> => [...opened(), ...(tips.bounds ? [tips.bounds] : [])];

  const shyOf = (one?: Live): ReadonlyArray<Shy> => [
    { rect: trump.reach, matters: MATTERS.never },
    { rect: framed(buttonAt), matters: MATTERS.never },
    ...(stage.map.titleBounds ? [{ rect: stage.map.titleBounds, matters: MATTERS.little }] : []),
    ...inFront().map((rect) => ({ rect, matters: MATTERS.never })),
    ...live
      .filter((each) => each !== one)
      .map(({ bounds }) => ({ rect: framed(bounds), matters: MATTERS.never })),
    ...live
      .filter((each) => each !== one)
      .map(({ moment }) => ({ rect: targetOf(moment), matters: MATTERS.little })),
  ];

  const outline = ({ frame, bounds, moment, held }: Live): void => {
    const { width, height } = bounds;
    const target = targetOf(moment);
    frame.clear().fillStyle(0, 0.4).fillRect(3, 4, width, height);
    const rim = held ? 0xff_ff_ff : PALETTE.gold;
    const middle = target.x + target.width / 2 - bounds.x;
    const points = moment.at !== "map" && middle > 4 && middle < width - 4;
    const above = target.y >= bounds.y + height;
    const below = target.y + target.height <= bounds.y;
    if (points && (above || below)) {
      for (let i = 0; i < 5; i++) {
        const y = above ? height + 1 + i : -2 - i;
        frame
          .fillStyle(PALETTE.ink)
          .fillRect(middle - 6 + i, y, 13 - i * 2, 1)
          .fillStyle(rim)
          .fillRect(middle - 5 + i, y, 11 - i * 2, 1);
      }
    }
    frame
      .fillStyle(PALETTE.ink)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(rim)
      .fillRect(-1, -1, width + 2, height + 2)
      .fillStyle(PAPER)
      .fillRect(0, 0, width, height);
  };

  /** The timer runs from right to left. While somebody is holding it, it stands still and is lit. */
  const drawBar = ({ bar, track, held, leftMs, totalMs, more }: Live): void => {
    const share = Math.max(0, leftMs / totalMs);
    bar
      .clear()
      .fillStyle(held ? PALETTE.ink : 0xd8_cf_bb)
      .fillRect(track.x - 1, track.y - 1, track.width + 2, track.height + 2)
      .fillStyle(held ? PALETTE.gold : PALETTE.crimson)
      .fillRect(track.x, track.y, Math.ceil(track.width * share), track.height);
    more?.setTint(held ? PALETTE.ink : PALETTE.crimson);
  };

  const destroy = ({ root }: Live | Open): void => {
    scene.tweens.killTweensOf(root);
    root.destroy();
  };

  /** Off it goes: into the book, if it is kept there. */
  const leave = (one: Live, quickly = false): void => {
    live = live.filter((each) => each !== one);
    const { root, item, bounds, zone } = one;
    zone.disableInteractive();
    if (settings.reducedMotion || quickly) {
      destroy(one);
      return;
    }
    const kept = chapterOf(item.id) !== undefined && button.visible;
    const to = kept
      ? { x: button.x, y: button.y, scale: 0.08 }
      : { y: Math.max(bounds.y - 6, layout ? areaOf(layout).y : 0) };
    scene.tweens.killTweensOf(root);
    scene.tweens.add({
      targets: root,
      ...to,
      alpha: kept ? 0.5 : 0,
      duration: kept ? 260 : 180,
      ease: "Quad.easeIn",
      onComplete: () => root.destroy(),
    });
  };

  const close = (): void => {
    if (open) {
      closed = { id: open.item.id, at: scene.time.now };
      destroy(open);
      open = null;
    }
  };

  /** Where a story may go, from the best place down. It is over his hands or beside them. On a phone it may cover the nameplate, or that and the money, but then all of it. */
  const rooms = ({ map, cash, era }: Layout): ReadonlyArray<Room> => {
    const { reach } = trump;
    const right = map.x + map.width - 5;
    const foot = map.y + map.height - 3;
    const from = (x: number, top: number, bottom: number): Rect => {
      const width = Math.min(WIDEST.sheet, right - x);
      return { x, y: top, width, height: bottom - top };
    };
    if (overlap(reach, map)) {
      const over = from(map.x + 5, map.y + TOP, reach.y - 5);
      return [
        { ...over, width: right - map.x - 5, whole: false },
        { ...from(reach.x + reach.width + 4, map.y + TOP, foot), whole: false },
      ];
    }
    const edge = { x: 2, width: scene.scale.width - 4 };
    return [
      { ...from(map.x + 5, map.y + TOP, foot), whole: false },
      ...[era.y - 1, cash.y].map((y) => ({ ...edge, y, height: foot - y, whole: true })),
    ];
  };

  const fitted = (words: Reading): Fitted => {
    const all = rooms(layout!);
    for (const [i, area] of all.entries()) {
      const { root, height } = print(scene, words, area.width, area.height);
      if (height <= area.height || i === all.length - 1) {
        return { area, page: root, height: area.whole ? area.height : height };
      }
      root.destroy();
    }
    throw new Error("There is no room to read");
  };

  /** The whole story, on the spot. It stays until he presses the X or anything else. */
  const unfold = (item: Item, target: Rect): boolean => {
    const words = readingOf(item);
    if (!words || !layout) {
      return false;
    }
    close();
    const { area, page, height } = fitted(words);
    const wide = area.width;
    const shy = { ...layout.cash, height: layout.map.y - layout.cash.y };
    const bounds = spotFor(area, { width: wide, height }, target, [
      { rect: shy, matters: MATTERS.much },
    ]);
    const back = scene.add
      .graphics()
      .fillStyle(0, 0.45)
      .fillRect(4, 5, wide, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-2, -2, wide + 4, height + 4)
      .fillStyle(PALETTE.gold)
      .fillRect(-1, -1, wide + 2, height + 2)
      .fillStyle(PAPER)
      .fillRect(0, 0, wide, height);
    const cross = scene.add
      .graphics()
      .fillStyle(PALETTE.crimson)
      .fillRect(wide - CROSS - 3, 0, CROSS + 3, CROSS);
    const x = scene.add
      .bitmapText(wide - CROSS / 2 - 2, CROSS / 2, "label", "X", FONT_SIZE.label)
      .setOrigin(0.5);
    const all = scene.add.zone(0, 0, wide, height).setOrigin(0).setInteractive();
    all.on("pointerdown", (pointer: Phaser.Input.Pointer) => tips.take(pointer));
    const shut = scene.add
      .zone(wide - 38, -10, 48, 40)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        tips.take(pointer);
        audio.play("ui-press", 0.4, 0.85);
        close();
      });
    const root = scene.add
      .container(bounds.x, bounds.y, [back, page, cross, x, all, shut])
      .setDepth(LAYER.sheet);
    open = { item, at: scene.time.now, root, bounds };
    stage.note((state) => read(state, item.id));
    return true;
  };

  const openUp = (one: Live): void => {
    const target = targetOf(one.moment);
    if (opens(one.item)) {
      leave(one, true);
      audio.play("ui-press", 0.5);
      unfold(one.item, target);
    } else if (one.moment.at === "trophy") {
      leave(one, true);
      stage.overlays.show("achievements");
    }
  };

  /** How far around a moment a press still counts, so that even the smallest is as tall as a finger. */
  const airOf = ({ height }: Pick<Rect, "height">): number =>
    Math.max(3, Math.ceil((THUMB / scene.scale.zoom - height) / 2));

  /** MORE opens the story, with room for a finger around it. Anywhere else puts the moment away. */
  const answerTo = ({ bounds, more }: Live, pointer: Phaser.Input.Pointer): Live["asked"] => {
    const { x, y, width, height } = bounds;
    const least = pointer.wasTouch ? THUMB / scene.scale.zoom : 0;
    const air = airOf(bounds);
    const wide = Math.max(least, (more?.width ?? 0) + PAD * 2);
    const tall = Math.max(least, BAR.row + air);
    const [left, top] = [x + width + air - wide, y + height + air - tall];
    const corner = { x: left, y: top, width: wide, height: tall };
    return more && inside(corner, pointer) ? "open" : "dismiss";
  };

  /** Prints one, and finds a place for it. `again` is for one that was already up. */
  const put = (
    one: Omit<Live, "root" | "frame" | "bar" | "more" | "zone" | "bounds" | "track">,
    again: boolean,
  ): Live => {
    const { moment, item, caption } = one;
    const area = areaOf(layout!);
    const widest = Math.min(WIDEST.moment, area.width) - PAD * 2;
    const text = (font: FontKey, tint: number, words: string, most: number) =>
      scene.add
        .bitmapText(PAD, 0, font, "", FONT_SIZE[font])
        .setTint(tint)
        .setLineSpacing(1)
        .setMaxWidth(most)
        .setText(words);
    const name = text("label-plain", PALETTE.crimson, moment.name.toUpperCase(), widest);
    const words = text("label-plain", PALETTE.ink, moment.words, widest);
    const quote = text("body-small", PALETTE.ink, caption === "" ? "" : `“${caption}”`, widest);
    const more =
      opens(item) || moment.at === "trophy"
        ? text("label-plain", PALETTE.crimson, "MORE", 0)
        : null;
    const widths = [name, words, quote].map((each) => (each.text === "" ? 0 : each.width));
    const width = Math.max(84, Math.ceil(Math.max(...widths)) + PAD * 2);
    let y = 4;
    for (const each of [name, words, quote]) {
      each.setY(y);
      y += each.text === "" ? 0 : Math.ceil(each.height) + 2;
    }
    const height = y + BAR.row;
    const target = targetOf(moment);
    const bounds = spotFor(area, { width, height }, target, shyOf());
    const track = {
      x: PAD,
      y: height - 9,
      width: width - PAD * 2 - (more ? BAR.more : 0),
      height: BAR.tall,
    };
    more?.setPosition(width - PAD - Math.ceil(more.width), height - 12);
    const frame = scene.add.graphics();
    const bar = scene.add.graphics();
    const air = airOf(bounds);
    const zone = scene.add
      .zone(-air, -air, width + air * 2, height + air * 2)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true });
    const root = scene.add
      .container(bounds.x, bounds.y, [
        frame,
        name,
        words,
        quote,
        bar,
        ...(more ? [more] : []),
        zone,
      ])
      .setDepth(LAYER.moment);
    const made: Live = { ...one, root, frame, bar, more, zone, bounds, track };
    zone
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        tips.take(pointer);
        if (pointer.wasTouch) {
          made.finger = pointer;
        } else {
          made.asked = answerTo(made, pointer);
        }
      })
      .on("pointerup", (pointer: Phaser.Input.Pointer) => {
        if (made.finger === pointer && pointer.upTime - pointer.downTime < REST_MS) {
          made.asked = answerTo(made, pointer);
        }
      });
    outline(made);
    drawBar(made);
    if (!again && !settings.reducedMotion) {
      // Out of the thing, or out of the edge of the map nearest to it.
      root
        .setPosition(
          within(target.x + target.width / 2, area.x, area.x + area.width - width * 0.2),
          within(target.y, area.y, area.y + area.height - height * 0.2),
        )
        .setScale(0.2)
        .setAlpha(0.4);
      scene.tweens.add({
        targets: root,
        x: bounds.x,
        y: bounds.y,
        scale: 1,
        alpha: 1,
        duration: 230,
        ease: "Cubic.easeOut",
      });
    }
    return made;
  };

  /** Prints one again, where there is room for it now. */
  const renew = (one: Live): void => {
    destroy(one);
    live = live.filter((each) => each !== one);
    join(put(one, true));
  };

  /** Where there is no room for both, the one that was there first makes way. */
  const join = (one: Live): void => {
    live.filter((each) => overlap(each.bounds, one.bounds)).forEach((each) => leave(each));
    live = [...live, one];
  };

  const pop = (item: Item, words?: string): void => {
    const found = momentOf(stage.state, item);
    if (!found || !layout) {
      return;
    }
    const moment = words === undefined ? found : { ...found, words };
    const most = scene.scale.width >= scene.scale.height ? MOST.wide : MOST.tall;
    if (live.length >= most) {
      const [next] = live.filter(({ held }) => !held).toSorted((a, b) => a.leftMs - b.leftMs);
      if (!next) {
        return;
      }
      leave(next);
    }
    const totalMs = moment.seconds * 1000;
    const fresh = {
      item,
      moment,
      caption: "",
      leftMs: totalMs,
      totalMs,
      finger: null,
      held: false,
      asked: null,
    };
    join(put(fresh, false));
    if (moment.at === "trophy") {
      audio.play("achievements/unlock", 0.6);
    }
  };

  /** Everything that has happened since the last frame. Of those who left with their era, one speaks for all. */
  const popAll = (): void => {
    const { news, told } = reading.of(stage.state);
    // The one he is talking about comes last, so that none of the others takes its place.
    const fresh = news
      .filter(({ n }) => n > shown)
      .toSorted((a, b) => Number(a.id === "woken") - Number(b.id === "woken"));
    shown = told;
    const gone = fresh.filter(({ id }) => id.startsWith("goodbye/"));
    for (const item of fresh) {
      if (item === gone[0]) {
        pop(item, gone.length > 1 ? `AND ${gone.length - 1} MORE` : undefined);
      } else if (!gone.includes(item)) {
        pop(item);
      }
    }
    const [first] = gone;
    if (first) {
      audio.play("cronies/sendoff", 0.9);
      const { speaks } = momentOf(stage.state, first) ?? {};
      if (speaks) {
        audio.speak(speaks);
      }
    }
  };

  /** What he is saying now goes on the moment it is about. */
  const caption = (): void => {
    const now = audio.saying;
    if (now === saying) {
      return;
    }
    saying = now;
    const words = now && transcriptOf(now.clip);
    const about = live.findLast(
      (each) => each.moment.speaks === now?.moment && each.caption === "",
    );
    if (!words || words.length > MOST_WORDS || !about) {
      return;
    }
    about.caption = words;
    about.leftMs = Math.max(about.leftMs, AFTER_WORDS_MS + words.length * 55);
    about.totalMs = Math.max(about.totalMs, about.leftMs);
    renew(about);
  };

  scene.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    if (
      open &&
      open.at !== scene.time.now &&
      floor.kind === null &&
      !inside(open.bounds, pointer)
    ) {
      close();
    }
  });

  const openThing: Moments["open"] = (id, pointer) => {
    const { book: all } = reading.of(stage.state);
    const item =
      all.findLast((each) => each.id.startsWith(`decision/${id}/`)) ??
      all.find((each) => each.id === `thing/${id}`);
    const target = find("thing", id);
    // A card stops everything until it is answered, stories too.
    if (!item || !target || floor.kind !== null) {
      return false;
    }
    if (closed.id === item.id && closed.at === scene.time.now) {
      return true;
    }
    live.filter((each) => each.item.id === `thing/${id}`).forEach((each) => leave(each, true));
    tips.take(pointer);
    tips.hush();
    audio.play("ui-press", 0.4);
    return unfold(item, target);
  };

  const view: MechanicView = {
    dress(look) {
      icon.setTexture(dockKey(look), ICON);
      live.forEach((each) => leave(each, true));
      close();
    },

    place(spots) {
      layout = spots;
      const { map } = spots;
      buttonAt = receiptsButton(map);
      const { x, y } = centerOf(buttonAt);
      button.setPosition(x, y);
      // Into the corner of the map as far as a finger needs, and never onto the dock above it.
      const thumb = Math.max(buttonAt.width + 8, Math.ceil(THUMB / scene.scale.zoom));
      press.setPosition(map.x + map.width + 4, map.y).setSize(thumb, thumb);
      live.forEach(renew);
      if (open) {
        const { item } = open;
        const [kind = "", which = ""] = item.id.split("/");
        const at = kind === "thing" || kind === "decision" ? "thing" : "crony";
        unfold(item, find(at, which) ?? open.bounds);
      }
    },

    update(_, __, realMs) {
      const { state } = stage;
      const { book: all, unread } = reading.of(state);
      const asleep = isAsleep(state);
      if (asleep) {
        close();
      }
      dot.setVisible(unread.length > 0);
      const here = live.filter(({ root }) => root.visible).map(({ bounds }) => bounds);
      const over = [tips.bounds, floor.bounds, stage.landed].filter((each) => each !== null);
      if (floor.kind !== null && open?.item.id.split("/")[1] === works.of(state).open?.thing) {
        // The card tells the same story, and more of it.
        close();
      }
      open?.root.setVisible(floor.kind === null && !isUnder(open.bounds, over));
      const front = inFront();
      // A tooltip is drawn over whatever is there, and takes away neither this nor a name on the map.
      const reads = opened();
      button.setVisible(all.length > 0 && !isUnder(buttonAt, reads));
      press.input!.enabled = button.visible && !(tips.bounds && overlap(tips.bounds, buttonAt));
      const { titleBounds } = stage.map;
      stage.map.hideNames(
        titleBounds !== null && isUnder(titleBounds, [...reads, ...here]),
        (place) => reads.some((each) => overlap(framed(each), place)),
      );
      document.body.dataset.receipts = button.visible
        ? [button.x, button.y, unread.length].join()
        : "";
      // Behind a curtain or a page nothing runs out, and what happened there comes up afterward.
      if (floor.closed || stage.look !== state.era) {
        return;
      }
      if (isCounting(state)) {
        // He needs his map for that.
        live.forEach((each) => leave(each));
        shown = reading.of(state).told;
      }
      popAll();
      caption();
      const { mousePointer, isOver } = scene.input;
      const mouse =
        !asleep && isOver && mousePointer && !mousePointer.wasTouch ? mousePointer : null;
      for (const one of live) {
        one.more?.setVisible(!asleep);
        if (one.asked === "open") {
          openUp(one);
          continue;
        }
        if (one.asked === "dismiss") {
          audio.play("ui-press", 0.4, 0.85);
          leave(one);
          continue;
        }
        if (!one.finger?.isDown) {
          one.finger = null;
        }
        const under = floor.kind !== null || isUnder(one.bounds, front);
        one.root.setVisible(!under);
        const held =
          !under && (one.finger !== null || (mouse !== null && inside(one.bounds, mouse)));
        if (held !== one.held) {
          one.held = held;
          outline(one);
        }
        if (!held && !under) {
          one.leftMs -= realMs;
        }
        drawBar(one);
        if (one.leftMs <= 0) {
          leave(one);
        }
      }
      document.body.dataset.moments = live
        .filter(({ root }) => root.visible)
        .map(({ item, more, bounds: { x, y } }) =>
          [
            item.id,
            `${Math.round(x)},${Math.round(y)}`,
            ...(more ? [`${Math.round(x + more.x + 9)},${Math.round(y + more.y + 4)}`] : []),
          ].join("@"),
        )
        .join(" ");
      document.body.dataset.open = open?.item.id ?? "";
    },

    firstKey(key, repeat) {
      if (!open || floor.kind !== null || (key !== "enter" && key !== "escape")) {
        return false;
      }
      if (!repeat) {
        close();
      }
      return true;
    },
  };
  return { view, open: openThing };
}
