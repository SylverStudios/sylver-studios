import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import type { VoiceMoment } from "../../audio/voice.ts";
import { person } from "../../economy/cronies.ts";
import { DEPTH } from "../../juice/juice.ts";
import { Leaf } from "../../ui/leaf.ts";
import { BAR as SCROLL_BAR, Scroller } from "../../ui/scroller.ts";
import { between } from "../../ui/typography.ts";
import { centerOf, dockButton, grown, overlap } from "../../layout.ts";
import type { Layout, Rect } from "../../layout.ts";
import type { MechanicView, Stage } from "../../stage/stage.ts";
import { isCounting, works } from "../works/model.ts";
import { momentOf } from "./moments.ts";
import type { Moment, Place } from "./moments.ts";
import { chapterOf, readingOf } from "./readings.ts";
import type { Item, Reading } from "./readings.ts";
import { read, reading } from "./model.ts";
import { PAPER, print, strip as heading, STRIP } from "./sheet.ts";
import type { Sheet } from "./sheet.ts";
import { write } from "./paper.ts";
import { spotFor } from "./spot.ts";
import type { Shy } from "./spot.ts";
import { strip } from "./strip.ts";
import type { Book } from "./book.ts";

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
/** A finger down for longer than this was keeping it there, not pressing it. */
const REST_MS = 380;
/** The least a finger can press, in pixels of the real screen. */
const THUMB = 44;
const CROSS = 15;
/** The way to its page in RECEIPTS, at the foot of a story. */
const FOOT = 7 + between("paragraph", "body", "label-plain");
/** The frame round a moment, a story, and any other card. */
const RIM = { mine: 2, card: 3 };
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

/** A story in the first place that has room for it. In the last there may be more of it than fits. */
interface Fitted {
  area: Room;
  sheet: Sheet;
  height: number;
  long: boolean;
}

/** Finds something of his on the screen. Null if it is not there. */
type Find = (place: Place, which: string) => Rect | null;

export interface Moments {
  view: MechanicView;
  /** Opens the story of a thing on the map, where it stands. False if there is none. */
  open: (thing: string, pointer: Phaser.Input.Pointer) => boolean;
  /** Whether something is on the strip of receipts, and has not reached RECEIPTS. */
  holds: (id: string) => boolean;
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
const framed = (rect: Rect): Rect => grown(rect, 4);

/** Whether any of it would be behind one of these, frames and all. */
const isUnder = ({ x, y, width, height }: Rect, front: ReadonlyArray<Rect>): boolean =>
  front.some((each) =>
    overlap(each, { x: x - 4, y: y - 6, width: width + 8, height: height + 12 }),
  );

/**
 * What he buys and what the news brings is printed on the strip of receipts. Anything else that happens is
 * on the screen for a moment, where it happens, several at once. Each goes by itself, unless it is pointed
 * at. A press on one puts it away, and MORE opens its story. Nobody ever has to press one.
 */
export function moments(stage: Stage, book: Book, find: Find): Moments {
  const { scene, audio, tips, settings, trump, floor } = stage;
  let layout: Layout | null = null;
  let live: ReadonlyArray<Live> = [];
  let open: Open | null = null;
  /** The press that closed one does not open it again. */
  let closed = { id: "", at: 0 };
  let shown = reading.of(stage.state).told;
  let parting: VoiceMoment | undefined;
  /** What he wants to see in RECEIPTS. It opens with the next frame, so that the press goes no further than this. */
  let filing: Item | null = null;
  const scroller = new Scroller(scene, {
    audio,
    settings,
    leaf: new Leaf(scene, () => settings.reducedMotion),
    behind: () => floor.closed || floor.taken,
  });
  const take = (pointer: Phaser.Input.Pointer): void => tips.take(pointer);
  const paper = strip(stage, {
    file: (item) => file(item),
    uncrowd: () => live.forEach((each) => leave(each)),
  });

  /** Whatever is over the map is in front of it, so nothing under that explains itself. */
  const card = tips.card;
  tips.card = () => card() ?? stage.landed ?? stage.arrived ?? open?.bounds ?? paper.bounds;

  const targetOf = ({ at, which }: Moment): Rect => {
    const { map, dock } = layout!;
    const middle = { x: map.x + map.width / 2, y: map.y + map.height * 0.6, width: 0, height: 0 };
    switch (at) {
      case "trophy":
        return dockButton(dock, "achievements");
      case "gear":
        return dockButton(dock, "settings");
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
      stage.arrived,
      stage.banner.bounds,
    ].filter((each) => each !== null);

  /** With the tooltip, which a moment waits for too. */
  const inFront = (): ReadonlyArray<Rect> => [...opened(), ...(tips.bounds ? [tips.bounds] : [])];

  const shyOf = (one?: Live): ReadonlyArray<Shy> => [
    { rect: trump.reach, matters: MATTERS.never },
    ...(stage.map.titleBounds ? [{ rect: stage.map.titleBounds, matters: MATTERS.little }] : []),
    ...[...inFront(), ...(paper.room ? [framed(paper.room)] : [])].map((rect) => ({
      rect,
      matters: MATTERS.never,
    })),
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
    const book = layout && centerOf(dockButton(layout.dock, "receipts"));
    const kept = book !== null && chapterOf(item.id) !== undefined;
    const to = kept
      ? { ...book, scale: 0.08 }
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

  /** Where a story may go, from the best place down. It is over his hands or beside them. On a phone it may cover the nameplate, that and the money, or that and his cronies, but then all of it. */
  const rooms = ({ map, cash, era, cronies }: Layout): ReadonlyArray<Room> => {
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
      ...[
        { y: era.y - 1, to: foot },
        { y: cash.y, to: foot },
        { y: era.y - 1, to: cronies.y + cronies.height - 1 },
      ].map(({ y, to }) => ({ ...edge, y, height: to - y, whole: true })),
    ];
  };

  /** A page of RECEIPTS, and the way to it at the foot of its story. */
  const file = (item: Item): void => {
    close();
    book.show(item.id);
  };

  const fitted = (words: Reading, foot: number): Fitted => {
    const all = rooms(layout!);
    for (const [i, area] of all.entries()) {
      for (const small of [false, true]) {
        const sheet = print(scene, words, area.width, small);
        const height = sheet.height + foot;
        if (height <= area.height) {
          return { area, sheet, height: area.whole ? area.height : height, long: false };
        }
        sheet.root.destroy();
      }
      if (i === all.length - 1) {
        const narrow = print(scene, words, area.width - SCROLL_BAR);
        return { area, sheet: narrow, height: area.height, long: true };
      }
    }
    throw new Error("There is no room to read");
  };

  /** The whole story, on the spot. It stays until he presses the X or anything else. */
  const unfold = (item: Item, target: Rect): boolean => {
    const words = readingOf(item);
    if (!words || !layout) {
      return false;
    }
    if (open?.item.id !== item.id) {
      scroller.reset();
    }
    close();
    const foot = chapterOf(item.id) ? FOOT : 0;
    const { area, sheet, height, long } = fitted(words, foot);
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
    all.on("pointerdown", take);
    // Where there is a bar, its arrows are close to the cross and the link, and each has its own place.
    const shut = scene.add
      .zone(wide - 38, -10, 48, long ? 10 + STRIP : 40)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        tips.take(pointer);
        audio.play("ui-press", 0.4, 0.85);
        close();
      });
    const link =
      foot === 0
        ? []
        : [
            write(
              scene,
              { x: wide - 8, y: height - 12, end: true },
              "label-plain",
              PALETTE.crimson,
              "RECEIPTS >",
            ),
            scene.add
              .zone(wide + 6, height + 8, 92, long ? 8 + foot : 34)
              .setOrigin(1)
              .setInteractive({ useHandCursor: true })
              .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
                tips.take(pointer);
                filing = item;
              }),
          ];
    const root = scene.add.container(bounds.x, bounds.y, [back, all]).setDepth(LAYER.sheet);
    if (long) {
      const page = scene.add.container(0, 0);
      const window = { x: 0, y: STRIP, width: wide, height: height - STRIP - foot };
      const parts = [sheet.root.setY(-STRIP)];
      scroller.show(root, page, window, { parts, tall: sheet.height - STRIP, presses: [] });
      page.list
        .filter(({ type }) => type === "Zone")
        .forEach((zone) => zone.on("pointerdown", take));
      root.add([page, heading(scene, words.kicker, wide)]);
    } else {
      root.add(sheet.root);
    }
    root.add([cross, x, shut, ...link]);
    open = { item, at: scene.time.now, root, bounds };
    stage.reads((state) => read(state, item.id));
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
    const { moment, item } = one;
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
    const more =
      opens(item) || moment.at === "trophy"
        ? text("label-plain", PALETTE.crimson, "MORE", 0)
        : null;
    const widths = [name, words].map((each) => (each.text === "" ? 0 : each.width));
    const width = Math.max(84, Math.ceil(Math.max(...widths)) + PAD * 2);
    let y = 4;
    for (const each of [name, words]) {
      each.setY(y);
      y +=
        each.text === ""
          ? 0
          : Math.ceil(each.height) + between("tied", "label-plain", "label-plain");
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
      .container(bounds.x, bounds.y, [frame, name, words, bar, ...(more ? [more] : []), zone])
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
    paper.crowd(true);
    const totalMs = moment.seconds * 1000;
    const fresh = {
      item,
      moment,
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
      } else if (!gone.includes(item) && !paper.take(item)) {
        pop(item);
      }
    }
    const [first] = gone;
    if (first) {
      audio.play("cronies/sendoff", 0.9);
      parting = person(first.id.split("/")[1] ?? "").farewell;
    }
  };

  /** What he says about whoever left with the last era, once he has said what there is to say about this one. */
  const sayGoodbye = (): void => {
    if (parting && !audio.talking) {
      audio.speak(parting);
      parting = undefined;
    }
  };

  scene.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    // The press that wakes him is for him alone, and so is any on the bar while he sleeps.
    if (
      open &&
      !stage.hush.asleep &&
      open.at !== scene.time.now &&
      !floor.taken &&
      !floor.closed &&
      !inside(open.bounds, pointer)
    ) {
      close();
    }
  });

  const openThing: Moments["open"] = (id, pointer) => {
    const { book: all } = reading.of(stage.state);
    const item =
      all.findLast((each) => each.id.startsWith(`decision/${id}/`)) ??
      all.find((each) => each.id === `golden/${id}`) ??
      all.find((each) => each.id === `thing/${id}`);
    const target = find("thing", id);
    // A card stops everything until it is answered, stories too.
    if (!item || !target || floor.taken) {
      return false;
    }
    if (closed.id === item.id && closed.at === scene.time.now) {
      return true;
    }
    tips.take(pointer);
    tips.hush();
    audio.play("ui-press", 0.4);
    return unfold(item, target);
  };

  const view: MechanicView = {
    dress() {
      live.forEach((each) => leave(each, true));
      paper.empty();
      close();
    },

    place(spots) {
      layout = spots;
      paper.place(spots);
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
      const { asleep, mouse } = stage.hush;
      const up = live.filter(({ root }) => root.visible).map(({ bounds }) => bounds);
      const here = [...up, ...(paper.bounds ? [paper.bounds] : [])];
      const over = [tips.bounds, floor.bounds, stage.landed, stage.arrived].filter(
        (each) => each !== null,
      );
      if (floor.taken && open?.item.id.split("/")[1] === works.of(state).open?.thing) {
        // The card tells the same story, and more of it.
        close();
      }
      open?.root.setVisible(!floor.taken && !isUnder(open.bounds, over));
      const front = inFront();
      // A tooltip is drawn over whatever is there, and takes away no name on the map.
      const reads = opened();
      trump.reading = [...reads, ...here].map(framed);
      stage.dusk.covers = [
        ...(open?.root.visible ? [open.bounds, ...here] : here).map((each) =>
          grown(each, RIM.mine),
        ),
        ...(floor.bounds ? [grown(floor.bounds, RIM.card)] : []),
        ...(stage.landed?.parts ?? []),
        ...(stage.arrived ? [grown(stage.arrived, RIM.mine)] : []),
        ...(stage.banner.bounds ? [stage.banner.bounds] : []),
      ];
      const { titleBounds } = stage.map;
      stage.map.hideNames(
        titleBounds !== null && isUnder(titleBounds, [...reads, ...here]),
        (place) =>
          [...reads, ...(paper.bounds ? [paper.bounds] : [])].some((each) =>
            overlap(framed(each), place),
          ),
      );
      scroller.update(realMs);
      // Behind a curtain or a page nothing runs out, and what happened there comes up afterward.
      if (floor.closed || stage.look !== state.era) {
        return;
      }
      if (isCounting(state)) {
        // He needs his map for that.
        live.forEach((each) => leave(each));
        shown = reading.of(state).told;
      }
      if (filing) {
        file(filing);
        filing = null;
        return;
      }
      popAll();
      const { room } = paper;
      if (room && !asleep) {
        live.filter(({ bounds }) => overlap(bounds, room)).forEach(renew);
      }
      paper.update(realMs, {
        asleep,
        covered: floor.taken || isCounting(state),
        over: opened(),
        crowded: live.length > 0,
        words: scene.time.now < stage.wordsUntil,
      });
      stage.printer = paper.printer;
      stage.paper = paper.room;
      sayGoodbye();
      for (const one of live) {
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
        const under = floor.taken || isUnder(one.bounds, front);
        one.root.setVisible(!under);
        const held =
          !under && (one.finger !== null || (mouse !== null && inside(one.bounds, mouse)));
        if (held !== one.held) {
          one.held = held;
          outline(one);
        }
        if (!held && !under && !asleep) {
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
      if (key === "enter" && !open && !floor.closed && !repeat && paper.tear()) {
        return true;
      }
      if (open && key !== " " && scroller.window !== null && scroller.key(key)) {
        return true;
      }
      if (!open || floor.taken || (key !== "enter" && key !== "escape")) {
        return false;
      }
      if (!repeat) {
        close();
      }
      return true;
    },
  };
  return { view, open: openThing, holds: (id) => paper.holds(id) };
}
