import { PALETTE } from "../../art/art.ts";
import type { SoundKey } from "../../audio/director.ts";
import { ALL_LINES } from "../../audio/voice.ts";
import { tightMoney } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import { overlap } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { Clipping } from "./clipping.ts";
import { factsOf, quoteFor } from "./visitors.ts";
import { crossing, press } from "./model.ts";
import { Notes } from "./notes.ts";
import { ground } from "./paths.ts";
import type { Ground, Path } from "./paths.ts";
import { CARDS, RULES } from "./rules.ts";
import { UNDRAWN, visitors } from "./slot.ts";
import type { Told } from "./slot.ts";
import { MapMarks } from "./map-marks.ts";
import { Visitor } from "./visitor.ts";
import { notices, visitorTip } from "./words.ts";

interface Manner {
  path?: Path;
  /** As it comes in, instead of the chime. */
  arrives?: SoundKey;
  /** Each press that does not finish it. */
  pressed?: SoundKey;
  /** When it is done, along with the till. */
  caught?: SoundKey;
}

const MANNERS_BY_ID = {
  "thirteen-cents": { caught: "visitors/pen" },
  pizza: { path: "halt", caught: "visitors/chomp" },
  "sixty-eight": { path: "halt" },
  "john-barron": { path: "halt", arrives: "visitors/ring" },
  escalator: { path: "ride", caught: "crowd-cheer" },
  eagle: { path: "swoop", arrives: "visitors/eagle", caught: "whoosh" },
  windmill: {
    arrives: "whoosh",
    pressed: "whoosh",
    caught: "visitors/halt",
  },
  served: { path: "drift", pressed: "whoosh", caught: "visitors/gavel" },
  "golf-ball": { path: "halt", caught: "visitors/putt" },
  orangutan: { caught: "jackpot" },
  covfefe: { path: "drift" },
  "sharpie-map": { path: "drift", caught: "visitors/squeak" },
  "diet-coke": { path: "halt", pressed: "visitors/fizz", caught: "visitors/fizz" },
  hamberders: { caught: "visitors/chomp" },
  toilet: { path: "halt", pressed: "ui-press", caught: "visitors/flush" },
  eclipse: { path: "halt" },
  "five-words": { path: "halt", pressed: "ui-press" },
  orb: { path: "halt", arrives: "visitors/orb", caught: "visitors/choir" },
  bedbug: { path: "scurry", caught: "visitors/splat" },
  shark: { path: "halt" },
  fries: { caught: "visitors/chomp" },
  "garbage-truck": { arrives: "visitors/horn", pressed: "visitors/catch", caught: "visitors/horn" },
  hannibal: { path: "halt", caught: "visitors/chomp" },
  "un-escalator": { path: "climb", caught: "visitors/halt" },
  autopen: { path: "halt", caught: "visitors/pen" },
  "peace-prize": { path: "halt" },
  penguins: {
    arrives: "visitors/squawk",
    pressed: "visitors/squawk",
    caught: "visitors/squawk",
  },
  "fifty-five": { path: "halt", arrives: "visitors/ping", caught: "visitors/ping" },
  jesus: { path: "halt", arrives: "visitors/choir", caught: "visitors/choir" },
  shoes: { caught: "hire" },
  statue: { path: "halt", caught: "visitors/choir" },
} satisfies Record<string, Manner>;
const MANNERS: ReadonlyMap<string, Manner> = new Map(Object.entries(MANNERS_BY_ID));

/** What these do is on the map, in the south. */
const ON_MAP = new Set(["sharpie-map", "statue"]);
/** Room each letter takes in the big print and the small. */
const WIDE = 11;
const NARROW = 7;
/** The payoff first, and then what he said about it. */
const SHOUT_MS = 2000;
const QUOTE_AFTER_MS = 1300;
const HOLD_MS = 450;
const NIGHTFALL = 0.72;
const KEY = "e";

const view: MakeView = (stage) => {
  const { scene, audio, juice, settings, tips } = stage;
  const calm = (): boolean => settings.reducedMotion;
  const clipping = new Clipping(scene, stage.floor, (pointer) => tips.claims(pointer));
  const notes = new Notes(scene, tips);
  const marks = new MapMarks(scene, stage.map, calm);
  const dark = scene.add
    .rectangle(0, 0, 10, 10, 0x05_03_12)
    .setOrigin(0)
    .setDepth(DEPTH.shop + 0.3)
    .setAlpha(0);
  let visitor: Visitor | null = null;
  let where: Ground | null = null;
  let heldMs: number | null = null;
  let quoting: Phaser.Time.TimerEvent | null = null;
  let last: Point = { x: 0, y: 0 };

  if (visitors.of(stage.state).seed === UNDRAWN) {
    const seed = 1 + Math.floor(Math.random() * 0xff_ff_ff_fe);
    stage.act((state) => visitors.put(state, { seed }));
  }

  tips.add(
    {
      bounds: () => visitor?.labelBounds ?? null,
      tip: () => (visitor ? visitorTip(visitor.id) : { title: "", body: "" }),
    },
    { bounds: () => clipping.moreBounds, tip: () => clipping.moreTip, onCard: true },
  );

  /** Keeps shouting on the screen, however far off the thing itself is. */
  const shout = ({ x, y }: Point, text: string, tint: number, ms: number): void => {
    const { width } = scene.scale;
    const fits = text.length * WIDE < width - 8;
    const half = Math.min(width, text.length * (fits ? WIDE : NARROW)) / 2 + 4;
    juice.words(Math.min(width - half, Math.max(half, x)), y, text, {
      font: fits ? "title" : "label",
      tint,
      ms,
      rise: 26,
    });
  };

  const poke = (choice: number | null): void => {
    const id = crossing(stage.state)?.id;
    if (!visitor || !id) {
      return;
    }
    const before = stage.state;
    const { n = 0 } = visitors.of(before).told ?? {};
    const at = choice === null ? visitor.point : visitor.target(choice);
    if (!stage.act((state) => press(state, choice ?? 0, new Date().getHours()))) {
      return;
    }
    const { told, said } = visitors.of(stage.state);
    if (told && told.n !== n) {
      last = at;
      return;
    }
    const made = stage.state.lifetimeEarned - before.lifetimeEarned;
    visitor.hit();
    const sound = MANNERS.get(id)?.pressed;
    if (sound) {
      audio.play(sound, 0.4, 0.9 + visitors.of(stage.state).hits * 0.04);
    }
    if (said !== "") {
      shout({ x: at.x + (Math.random() - 0.5) * 40, y: at.y - 30 }, said, 0xff_ff_ff, 700);
    }
    if (made > 0) {
      juice.burst(at.x, at.y, {
        frame: stage.state.mintTier,
        count: 3,
        power: 0.8,
        target: stage.till,
      });
    }
  };

  const release = (): void => {
    heldMs = null;
  };

  const welcome = (id: string): void => {
    const { path = "cross", arrives = "visitors/arrive" } = MANNERS.get(id) ?? {};
    quoting?.remove();
    visitor = new Visitor(scene, id, path, scene.scale.width, visitors.of(stage.state).seed, calm, {
      press(choice, pointer) {
        tips.take(pointer);
        poke(choice);
        if (RULES.get(id)?.held) {
          heldMs = 0;
        }
      },
      release,
    });
    audio.play(arrives, 0.5);
  };

  /** A case stops everything. Any other card only stops what it lies on. */
  const wait = (): void => {
    const { kind, bounds } = stage.floor;
    const behind =
      kind === "case" || (bounds !== null && visitor !== null && overlap(bounds, visitor.bounds));
    if (visitors.of(stage.state).behind !== behind) {
      stage.act((state) => visitors.put(state, { behind }));
    }
  };

  /** Each big one gets a moment of its own. */
  const flourish = (id: string, good: boolean, { x, y }: Point): void => {
    switch (id) {
      case "eclipse":
        juice.hitPause(160);
        juice.flash(0xff_ff_ff, 1, 900);
        juice.shake(0.5);
        break;
      case "shark":
        juice.hitPause(110);
        juice.flash(good ? 0x9f_e4_ff : 0xa8_12_1e, 0.85, 500);
        juice.shake(0.9);
        audio.play(good ? "visitors/zap" : "visitors/chomp", 0.8);
        break;
      case "hannibal":
        if (!good) {
          juice.flash(0xa8_12_1e, 0.7, 700);
          juice.shake(0.6);
        }
        break;
      case "un-escalator":
        juice.hitPause(220);
        juice.shake(0.7);
        break;
      case "jesus":
        juice.flash(0xff_f2_b0, 0.8, 1100);
        juice.ring(x, y, 170, PALETTE.gold);
        break;
      case "statue":
        marks.shine(juice, stage.state.mintTier);
        juice.shake(0.5);
        break;
      case "sharpie-map":
        marks.draw({ x, y });
        break;
      case "eagle":
      case "served":
        juice.shake(good ? 0.35 : 0.7);
        break;
      default:
        juice.shake(good ? 0.2 : 0.35);
    }
  };

  const conclude = ({ id, words, pay, good, times }: Told, caught: boolean): void => {
    const { caught: sound } = MANNERS.get(id) ?? {};
    if (caught && ALL_LINES.has(`visitors/${id}`)) {
      audio.speak(`visitors/${id}`);
    }
    audio.play(good ? "visitors/catch" : "visitors/miss", good ? 0.5 : 0.7);
    if (sound && (caught || id === "golf-ball")) {
      audio.play(sound, 0.65);
    }
    const { width, height } = scene.scale;
    const spot = {
      x: Math.min(width - 30, Math.max(30, last.x)),
      y: Math.min(height - 90, Math.max(104, last.y)),
    };
    juice.ring(spot.x, spot.y, good ? 70 : 40, good ? PALETTE.gold : PALETTE.red);
    if (words !== "") {
      shout({ x: spot.x, y: spot.y - 24 }, words, good ? PALETTE.gold : PALETTE.red, SHOUT_MS);
    }
    if (pay !== 0) {
      shout(
        spot,
        `${pay > 0 ? "+" : "-"}${tightMoney(Math.abs(pay))}`,
        pay > 0 ? PALETTE.green : PALETTE.red,
        SHOUT_MS,
      );
    }
    if (good && pay >= 1) {
      juice.burst(spot.x, spot.y, {
        frame: stage.state.mintTier,
        count: 26,
        power: 1.2,
        spread: 1.8,
        target: stage.till,
      });
    }
    flourish(id, good, spot);
    const shown = factsOf(id);
    quoting?.remove();
    quoting = scene.time.delayedCall(QUOTE_AFTER_MS, () => {
      clipping.show(shown, quoteFor(shown, stage.state.era, times), ON_MAP.has(id), calm());
    });
  };

  return {
    place(layout) {
      where = ground(layout);
      clipping.place(layout.map);
      notes.place(layout.map);
      dark.setPosition(-20, -20).setSize(scene.scale.width + 40, scene.scale.height + 40);
    },

    key(key, repeat) {
      const here = crossing(stage.state);
      if (!here) {
        return false;
      }
      const { options, targets, held } = RULES.get(here.id)!;
      if (options && (key === "arrowleft" || key === "arrowright")) {
        if (!repeat) {
          poke(key === "arrowleft" ? 0 : 1);
        }
        return true;
      }
      if (targets && /^[1-5]$/.test(key)) {
        return false;
      }
      if (key !== KEY || options) {
        return false;
      }
      if (held) {
        heldMs ??= 0;
        scene.input.keyboard?.once("keyup", release);
      }
      if (!repeat) {
        const { hits, taken } = visitors.of(stage.state);
        const free = CARDS.findIndex((_, i) => (taken & (1 << i)) === 0);
        poke(targets ? (here.id === "five-words" ? hits : free) : null);
      }
      return true;
    },

    update(deltaMs, before) {
      const { state } = stage;
      const { told, hits, taken } = visitors.of(state);
      const here = crossing(state);
      if (visitor && told && told.n !== visitors.of(before).told?.n) {
        conclude(told, visitors.of(state).caught[told.id] !== visitors.of(before).caught[told.id]);
        visitor.destroy();
        visitor = null;
      } else if (visitor && visitor.id !== here?.id) {
        visitor.destroy();
        visitor = null;
      }
      if (!here) {
        heldMs = null;
      }
      if (here && !visitor) {
        welcome(here.id);
      }
      if (heldMs !== null) {
        heldMs += deltaMs;
        if (heldMs > HOLD_MS) {
          heldMs -= HOLD_MS;
          poke(null);
        }
      }
      if (here && where) {
        visitor?.update(deltaMs, here.progress, hits, taken, where);
        last = visitor?.point ?? last;
      }
      wait();
      const night =
        here?.id === "eclipse" ? NIGHTFALL * Math.max(0, Math.sin(here.progress * Math.PI)) : 0;
      dark.setAlpha(dark.alpha + (night - dark.alpha) * Math.min(1, deltaMs / 160));
      notes.show(notices(state));
      marks.update(state);
    },
  };
};

export default view;
