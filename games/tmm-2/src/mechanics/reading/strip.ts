import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import { centerOf, dockButton, grown, overlap } from "../../layout.ts";
import type { Layout, Rect } from "../../layout.ts";
import type { Stage } from "../../stage/stage.ts";
import { GIDDY } from "../../ui/trump.ts";
import { FLIES, send, TAKES } from "./flight.ts";
import { read } from "./model.ts";
import { cutPaper, perforate, write } from "./paper.ts";
import type { Item } from "./readings.ts";
import { slipOf } from "./slips.ts";
import type { Slip } from "./slips.ts";

/** So many wait behind the one he reads, and the printer has a light for each. */
const WAITS = 3;
/** Where the lines of a receipt are, from its top, and how tall its foot is. */
const FIT = { pad: 8, name: 5, body: 16, line: 12, sum: 11, foot: 14, footAt: 11, rolled: 17 };
const WIDE = 164;
/** How tall the printer is and how far it sticks out on each side of the paper. */
const PRINTER = { tall: 13, out: 5 };
/** The paper above the cut line: the last line of the next one, and a little more for each after that. */
const PEEK = { first: 13, more: 5 };
/** In pixels a second: out of the printer, down by a line under his eyes, and out of the way. */
const SPEED = { print: 150, shift: 38, wind: 260 };
/** After a tear, before the next comes down. */
const REST_MS = 260;
const FULL = { ms: 900, step: 150 };
const LAND_MS = 260;
/** From one that finds the printer full to the next. */
const APART_MS = 300;
/** The excitement at which he counts as let go of again. It is under that at which nothing prints, or the paper would go up and down. */
const CALMER = GIDDY.cheers - 0.1;
/** How long it hangs on a phone once he has unrolled it. */
const UNROLLED_MS = 9000;
/** A finger down for longer than this was keeping it there, not pressing it. */
const HOLD_MS = 380;
const GRAY = 0x8a_80_78;
const DARK = 0x4a_2a_1a;
const LIGHTS = [
  { x: 5, width: 10 },
  { x: 16, width: 10 },
  { x: 27, width: 30 },
];

/** Time enough to read it twice. */
const readMs = ({ text }: Slip): number => 3000 + text.length * 100;

interface Printed extends Slip {
  item: Item;
  lines: ReadonlyArray<string>;
  height: number;
  leftMs: number;
}

type Ask = "tear" | "more";

export interface Now {
  asleep: boolean;
  /** Something has to be answered, or he needs his map, so the paper is out of the way. */
  covered: boolean;
  /** Whatever is open over the map. The paper is never half behind it. */
  over: ReadonlyArray<Rect>;
  /** What is in front of it only while it is pointed at. */
  hint: Rect | null;
  mouse: { worldX: number; worldY: number } | null;
  /** A few words about something else are on the map. On a phone they need the room. */
  crowded: boolean;
}

export interface Strip {
  /** Where its paper is, if any is out. */
  readonly bounds: Rect | null;
  /** Where that will be once it has come to rest. */
  readonly room: Rect | null;
  /** What has not reached RECEIPTS yet, which has no red dot until it does. */
  holds: (id: string) => boolean;
  /** Prints it when there is room for it. False if it has no receipt. */
  take: (item: Item) => boolean;
  /** Makes room on a phone for a few words about something else. */
  crowd: (crowded: boolean) => void;
  /** Tears off the one he is reading. False if there is none. */
  tear: () => boolean;
  place: (layout: Layout) => void;
  /** Everything in it goes to RECEIPTS. */
  empty: () => void;
  update: (ms: number, now: Now) => void;
}

interface Ways {
  /** Opens the page of something in RECEIPTS. */
  file: (item: Item) => void;
  /** Puts away whatever keeps it rolled up. */
  uncrowd: () => void;
}

/** Everything he buys and everything that happens to him, on one strip of receipt paper. He tears one off, or it does so itself once he has had the time to read it and another waits. */
export function strip(stage: Stage, { file, uncrowd }: Ways): Strip {
  const { scene, audio, settings, tips } = stage;
  let layout: Layout | null = null;
  let slips: ReadonlyArray<Printed> = [];
  /** What happened while there was no reading it. */
  let held: ReadonlyArray<Item> = [];
  const aboard = new Set<string>();
  /** Where the cut line is, below the slot. */
  let cut = 0;
  let speed = SPEED.print;
  let rolled = false;
  let away = false;
  let crowded = false;
  let holding = false;
  let moving = false;
  /** What is left of each: the light for one that has landed, that for a full printer, and the wait before the next. */
  let landedMs = 0;
  let fullMs = 0;
  let restMs = 0;
  let apartMs = 0;
  let asked: Ask | null = null;
  let finger: Phaser.Input.Pointer | null = null;
  let bounds: Rect | null = null;
  let drawn = "";

  const calm = (): boolean => settings.reducedMotion;
  const tall = (): boolean => scene.scale.width < scene.scale.height;
  const spot = () => {
    const { map, shop } = layout!;
    const width = tall() ? map.width - 12 : WIDE;
    // On a wide screen it is as far from the edge as the shop beside it.
    const top = tall() ? map.y : shop.y;
    return {
      x: tall() ? map.x + 6 : map.x + map.width - width - 6,
      top,
      slot: top + PRINTER.tall - 2,
      width,
    };
  };

  const art = scene.add.container(0, 0);
  const zoneFor = (act: Ask) => {
    const zone = scene.add.zone(0, 0, 1, 1).setOrigin(0).setInteractive({ useHandCursor: true });
    return zone
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        tips.take(pointer);
        if (pointer.wasTouch) {
          finger = pointer;
        } else {
          asked = act;
        }
      })
      .on("pointerup", (pointer: Phaser.Input.Pointer) => {
        if (finger === pointer && pointer.upTime - pointer.downTime < HOLD_MS) {
          asked = act;
        }
      });
  };
  const paperZone = zoneFor("tear");
  const moreZone = zoneFor("more");
  scene.add.container(0, 0, [art, paperZone, moreZone]).setDepth(DEPTH.shout - 1);

  const wrap = (words: string, width: number): ReadonlyArray<string> => {
    const text = scene.add
      .bitmapText(0, 0, "body", "", FONT_SIZE.body)
      .setMaxWidth(width)
      .setText(words);
    const { wrappedText } = text.getTextBounds(true);
    text.destroy();
    return (wrappedText || words).split("\n").map((each) => each.trim());
  };
  const printed = (item: Item, slip: Slip, leftMs: number): Printed => {
    const lines = wrap(slip.text, spot().width - FIT.pad * 2);
    const sums = slip.sum === "" ? 0 : slip.sum.split("\n").length;
    return {
      ...slip,
      item,
      lines,
      height: FIT.body + 1 + lines.length * FIT.line + sums * FIT.sum + FIT.foot,
      leftMs,
    };
  };

  const isRolled = (): boolean => rolled || crowded;
  const tail = (): number => (slips.length > 1 ? PEEK.first + (slips.length - 2) * PEEK.more : 0);
  const goal = (): number => {
    const [first] = slips;
    if (!first) {
      return 0;
    }
    return away ? -first.height - 3 : isRolled() ? FIT.rolled - first.height : tail();
  };
  const hangs = (to: number): Rect | null => {
    const [first] = slips;
    if (!first || !layout || to + first.height <= 0) {
      return null;
    }
    const { x, slot, width } = spot();
    return { x: x - 2, y: slot, width: width + 4, height: to + first.height + 4 };
  };

  const buttonAt = () => centerOf(dockButton(layout!.dock, "receipts"));
  /** Only now does it get its red dot. */
  const land = (id: string): void => {
    aboard.delete(id);
    landedMs = LAND_MS;
    audio.play("reading/land", 0.25);
    stage.dock.receive("receipts", TAKES, calm());
  };

  /** The words of one with its top at y. Whatever would be above `from` is still in the printer. */
  const words = (
    { name, text, lines, sum, height }: Printed,
    { x, y, width }: Pick<Rect, "x" | "y" | "width">,
    from: number,
    foot: boolean,
  ): ReadonlyArray<Phaser.GameObjects.BitmapText> => {
    const under = FIT.body + lines.length * FIT.line + 2;
    const end = { x: x + width - FIT.pad, end: true };
    const row = (
      at: number,
      font: FontKey,
      color: number,
      says: string,
      where: { x: number; end?: boolean } = { x: x + FIT.pad },
    ): ReadonlyArray<Phaser.GameObjects.BitmapText> =>
      y + at >= from ? [write(scene, { ...where, y: y + at }, font, color, says)] : [];
    return [
      ...row(FIT.name, "label-plain", PALETTE.crimson, name.toUpperCase()),
      ...(y + FIT.body >= from
        ? row(FIT.body, "body", PALETTE.ink, text).map((all) =>
            all.setLineSpacing(1).setMaxWidth(width - FIT.pad * 2),
          )
        : lines.flatMap((says, i) => row(FIT.body + i * FIT.line, "body", PALETTE.ink, says))),
      ...(sum === "" ? [] : sum.split("\n")).flatMap((says, i) =>
        row(under + i * FIT.sum, "label-plain", PALETTE.ink, says),
      ),
      ...(foot ? row(height - FIT.footAt, "label-plain", GRAY, "TEAR OFF") : []),
      ...(foot ? row(height - FIT.footAt, "label-plain", PALETTE.crimson, "MORE >", end) : []),
    ];
  };

  const drawPaper = (first: Printed, line: number): void => {
    const { x, slot, width } = spot();
    const g = scene.add.graphics();
    const y = slot + line;
    const bottom = y + first.height;
    art.add(g);
    cutPaper(g, { x, y: slot, width, height: bottom - slot });
    const [, next] = slips;
    if (next && line > 0) {
      // The name of the next is just above the cut line, and the paper of those after it above that.
      for (let i = 0; i < slips.length - 2; i++) {
        const at = y - PEEK.first - i * PEEK.more;
        if (at > slot + 1) {
          perforate(g, { x, y: at, width }, 0xb5_aa_94);
        }
      }
      if (line >= PEEK.first - 2) {
        const name = next.name.toUpperCase();
        art.add(write(scene, { x: x + FIT.pad, y: y - 10 }, "label-plain", GRAY, name));
      }
      perforate(g, { x, y, width }, 0x7a_6e_64);
    }
    if (isRolled()) {
      const at = { x: x + FIT.pad, y: bottom - FIT.footAt };
      art.add(write(scene, at, "label-plain", PALETTE.crimson, first.name.toUpperCase()));
    } else {
      art.add([...words(first, { x, y, width }, slot + 1, true)]);
    }
    paperZone.setPosition(x - 2, slot).setSize(width + 4, Math.max(bottom - slot + 4, 26));
    moreZone.setPosition(x + width - 58, bottom - 22).setSize(62, 30);
  };

  const drawPrinter = (lit: number, lamp: number): void => {
    const { x, top, width } = spot();
    const [left, wide] = [x - PRINTER.out, width + PRINTER.out * 2];
    const g = scene.add
      .graphics()
      .fillStyle(PALETTE.ink)
      .fillRect(left, top, wide, PRINTER.tall)
      .fillStyle(PALETTE.goldDark)
      .fillRect(left + 1, top + 1, wide - 2, PRINTER.tall - 3)
      .fillStyle(PALETTE.gold)
      .fillRect(left + 1, top + 1, wide - 2, 1)
      .fillStyle(PALETTE.ink)
      .fillRect(left + 4, top + PRINTER.tall - 3, wide - 8, 2);
    LIGHTS.forEach((light, i) => {
      g.fillStyle(PALETTE.ink)
        .fillRect(left + light.x, top + 1, light.width, 10)
        .fillStyle(i < lit ? PALETTE.red : DARK)
        .fillRect(left + light.x + 1, top + 2, light.width - 2, 8);
    });
    g.fillStyle(PALETTE.ink)
      .fillRect(left + wide - 13, top + 2, 7, 7)
      .fillStyle(lamp)
      .fillRect(left + wide - 12, top + 3, 5, 5);
    const sign = LIGHTS[2]!;
    const color = lit === WAITS ? 0xff_ff_ff : 0x7a_50_30;
    const at = { x: left + sign.x + sign.width / 2, y: top };
    art.add([g, write(scene, at, "label-plain", color, "FULL").setOrigin(0.5, 0)]);
  };

  const draw = (asleep: boolean): void => {
    const [first] = slips;
    const line = Math.round(cut);
    const waiting = Math.max(0, slips.length - 1);
    // The one that says FULL goes off and on again three times when one is turned away.
    const blinks = !calm() && Math.floor(fullMs / FULL.step) % 2 === 1;
    const lit = asleep ? 0 : blinks ? Math.min(waiting, WAITS - 1) : waiting;
    const lamp = asleep
      ? DARK
      : landedMs > 0 || moving
        ? PALETTE.green
        : holding && held.length > 0
          ? PALETTE.gold
          : DARK;
    const names = slips.map(({ item }) => item.id).join(" ");
    const now = [line, names, isRolled(), lit, lamp].join();
    if (now === drawn) {
      return;
    }
    drawn = now;
    art.removeAll(true);
    bounds = hangs(line);
    paperZone.input!.enabled = bounds !== null;
    moreZone.input!.enabled = bounds !== null && !isRolled();
    if (first && bounds) {
      drawPaper(first, line);
    }
    drawPrinter(lit, lamp);
  };

  /** Cut loose, and off to RECEIPTS. */
  const fly = (one: Printed): void => {
    if (calm()) {
      land(one.item.id);
      return;
    }
    const { x, slot, width } = spot();
    const top = slot + Math.max(0, cut);
    const loose = scene.add.container(x + width / 2, top + one.height / 2).setDepth(FLIES);
    const paper = { x: -width / 2, y: -one.height / 2, width, height: one.height };
    const g = scene.add.graphics();
    cutPaper(g, paper, true);
    loose.add([g, ...words(one, paper, -Infinity, false)]);
    send(stage, loose, { to: buttonAt(), wide: width, tall: tall() }, () => land(one.item.id));
  };

  /** One that finds the printer full: a scrap with its name goes straight to RECEIPTS, and never in front of what he is reading. */
  const turnAway = (item: Item, { name }: Slip): void => {
    fullMs = FULL.ms;
    apartMs = APART_MS;
    if (calm()) {
      land(item.id);
      return;
    }
    const { x, top, slot } = spot();
    const label = write(
      scene,
      { x: 0, y: -13 },
      "label-plain",
      PALETTE.crimson,
      name.toUpperCase(),
    ).setOrigin(0.5, 0);
    const wide = Math.max(72, Math.ceil(label.width) + 16);
    const g = scene.add.graphics();
    cutPaper(g, { x: -wide / 2, y: -18, width: wide, height: 36 }, true);
    g.fillStyle(GRAY);
    [16, 24, 34].forEach((short, i) => g.fillRect(8 - wide / 2, i * 5, wide - short, 1));
    const bit = scene.add.container(0, 0, [g, label]).setDepth(FLIES).setScale(1, 0.1);
    const to = buttonAt();
    if (tall()) {
      // The button is right over the printer, so it comes out at the top.
      const middle = Math.min(scene.scale.width - wide / 2 - 4, to.x);
      bit.setPosition(middle, top);
      scene.tweens.chain({
        targets: bit,
        tweens: [
          { scaleY: 1, y: top - 18, duration: 160 },
          {
            x: to.x,
            y: to.y,
            scale: 16 / wide,
            delay: 260,
            duration: 300,
            ease: "Quad.easeIn",
            onStart: () => stage.dock.brace("receipts", TAKES),
          },
        ],
        onComplete: () => {
          bit.destroy();
          land(item.id);
        },
      });
      return;
    }
    bit.setPosition(x - wide / 2 - PRINTER.out - 3, slot);
    scene.tweens.add({
      targets: bit,
      scaleY: 1,
      y: slot + 20,
      duration: 160,
      onComplete: () => send(stage, bit, { to, wide, tall: false }, () => land(item.id)),
    });
  };

  const print = (item: Item): void => {
    const slip = slipOf(item)!;
    if (slips.length > WAITS) {
      turnAway(item, slip);
      return;
    }
    const one = printed(item, slip, readMs(slip));
    if (slips.length === 0) {
      cut = -one.height;
      speed = SPEED.print;
      rolled = false;
      audio.play("reading/print", 0.22);
    } else {
      // One that is still coming out goes on as fast as it was.
      speed = cut < 0 && !isRolled() ? speed : SPEED.shift;
      audio.play("reading/feed", 0.16);
    }
    slips = [...slips, one];
  };

  const tearOff = (byHim: boolean): void => {
    const [first, ...rest] = slips;
    if (!first) {
      return;
    }
    if (byHim) {
      stage.note((state) => read(state, first.item.id));
    }
    audio.play("reading/tear", 0.3);
    fly(first);
    slips = rest;
    rolled = false;
    finger = null;
    speed = SPEED.print;
    const [next] = rest;
    // Its name was just above the cut line, so that is where its foot is now.
    cut = next ? Math.max(0, cut) - next.height : 0;
    if (next && !calm()) {
      restMs = REST_MS;
      scene.time.delayedCall(REST_MS, () => audio.play("reading/print", 0.18));
    }
  };

  const answer = (ask: Ask): void => {
    const [first] = slips;
    if (!first) {
      return;
    }
    if (isRolled()) {
      uncrowd();
      rolled = false;
      speed = SPEED.wind;
      slips = [{ ...first, leftMs: UNROLLED_MS }, ...slips.slice(1)];
      return;
    }
    tearOff(true);
    if (ask === "more") {
      file(first.item);
    }
  };

  /** Moves the paper to where it belongs. */
  const wind = (ms: number): void => {
    const to = goal();
    if (away || isRolled()) {
      speed = SPEED.wind;
    }
    const step = (ms * speed) / 1000;
    if (calm()) {
      cut = to;
    } else if (restMs === 0) {
      cut = cut < to ? Math.min(to, cut + step) : Math.max(to, cut - step);
    }
    moving = slips.length > 0 && cut !== to;
  };

  /** The time he has for the one that hangs there runs out. */
  const runOut = (ms: number): void => {
    const [first, ...rest] = slips;
    if (!first) {
      return;
    }
    if (isRolled()) {
      // Rolled up with another behind it, it has had its time.
      if (rolled && !crowded && rest.length > 0) {
        tearOff(false);
      }
      return;
    }
    const leftMs = first.leftMs - ms;
    slips = [{ ...first, leftMs }, ...rest];
    if (leftMs <= 0 && rest.length > 0) {
      tearOff(false);
    } else if (leftMs <= 0) {
      rolled = tall();
    }
  };

  return {
    get bounds() {
      return bounds;
    },
    get room() {
      return away ? null : hangs(goal());
    },
    holds: (id) => aboard.has(id),
    take(item) {
      if (!slipOf(item)) {
        return false;
      }
      aboard.add(item.id);
      held = [...held, item];
      return true;
    },
    crowd(now) {
      crowded = now && tall();
    },
    tear() {
      if (!bounds || away || isRolled()) {
        return false;
      }
      asked = "tear";
      return true;
    },
    place(spots) {
      layout = spots;
      slips = slips.map((one) => printed(one.item, one, one.leftMs));
      cut = goal();
      drawn = "";
      draw(false);
    },
    empty() {
      slips = [];
      held = [];
      aboard.clear();
      cut = 0;
      rolled = false;
      asked = null;
      finger = null;
      if (layout) {
        draw(false);
      }
    },
    update(ms, { asleep, covered, over, hint, mouse, crowded: others }) {
      if (!asleep) {
        landedMs = Math.max(0, landedMs - ms);
        fullMs = Math.max(0, fullMs - ms);
        restMs = Math.max(0, restMs - ms);
        apartMs = Math.max(0, apartMs - ms);
        crowded = others && tall();
        const { excitement } = stage.trump;
        holding = excitement >= (holding ? CALMER : GIDDY.cheers);
        const [first] = slips;
        const area = first && hangs(isRolled() ? FIT.rolled - first.height : tail());
        const buried = area ? over.some((each) => overlap(grown(each, 4), area)) : false;
        away = covered || buried || (tall() && holding);
        if (asked && !covered) {
          answer(asked);
        }
        if (!finger?.isDown) {
          finger = null;
        }
        const still = !away && !holding;
        if (still && !moving && restMs === 0 && apartMs === 0 && held.length > 0) {
          const [item, ...rest] = held;
          held = rest;
          print(item!);
        }
        wind(ms);
        const pointed =
          bounds !== null &&
          mouse !== null &&
          overlap(bounds, { x: mouse.worldX, y: mouse.worldY, width: 0.1, height: 0.1 });
        const behind = bounds !== null && hint !== null && overlap(bounds, hint);
        if (still && !moving && !pointed && !behind && finger === null) {
          runOut(ms);
        }
      }
      asked = null;
      draw(asleep);
      const [first, ...rest] = slips;
      const { x, width } = spot();
      const foot = bounds ? Math.round(bounds.y + bounds.height - 11) : 0;
      const ready = first && bounds && !away && !moving && !isRolled();
      document.body.dataset.strip = [
        ...(first
          ? [ready ? `${first.item.id}@${x + 22},${foot}@${x + width - 22},${foot}` : first.item.id]
          : []),
        ...rest.map(({ item }) => item.id),
      ].join(" ");
    },
  };
}
