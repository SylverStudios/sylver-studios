/**
 * The room: the fighter, the dummy and everything a press throws off. All of it is drawn from the
 * beat it happened on, so it looks the same however the frames fall.
 */
import { dummyPicture, frameAt, ownIcon, sprite } from "./art.ts";
import type { PageName } from "./art.ts";
import type { Hero } from "./combos.ts";
import type { GameEvent } from "./engine.ts";
import { rect, stamp } from "./draw.ts";
import { lettering } from "./groove/brush.ts";
import type { Layout } from "./layout.ts";
import { COLOUR } from "./signs.ts";

type Ctx = CanvasRenderingContext2D;
/** An arrow's flight, in ms. */
const FLIGHT = 110;

interface Effect {
  from: number; // beat
  ms: number;
  draw: (ctx: Ctx, p: number, age: number, scene: Scene) => void;
}
interface Scene {
  zoom: number;
  ground: number;
  /** Nothing to be read goes above this: the buttons are there. */
  top: number;
  hero: number;
  dummy: number;
  width: number;
}
interface Pose {
  from: number;
  parts: Array<{ animation: string; ms: number }>;
  /** Stay on the last frame until something else happens. */
  hold?: boolean;
}

export function compose({ stage, width, zoom }: Layout): Scene {
  const apart = zoom === 2 ? Math.min(96, stage.w - 92) : Math.min(84, stage.w - 70);
  const hero = Math.round(stage.x + (stage.w - (apart + 43 * zoom)) / 2 + 25 * zoom);
  const ground = Math.round(stage.y + Math.min(stage.h - 6, stage.h * 0.55 + 40 * zoom));
  return { zoom, ground, top: stage.y, hero, dummy: hero + apart, width };
}

/** Numbers as short as they can be: 1, 1.5, 0.75. */
const amount = (value: number) => String(Math.round(value * 100) / 100);
/** A repeatable scatter, so a test sees the same straw twice. */
const scatter = (seed: number) => {
  const x = Math.sin(seed * 127.1) * 43_758.545;
  return x - Math.floor(x);
};

/** `calm` keeps the screen still, for people who ask for less motion. */
export function createStage(hero: Hero, calm = false) {
  const page: PageName = hero === "tank" ? "shield" : "allies";
  const named = (animation: string) => (hero === "tank" ? animation : `archer.${animation}`);
  let effects: Array<Effect> = [];
  let hits: Array<{ from: number; force: number }> = [];
  let pose: Pose | null = null;
  let shake = { from: -Infinity, force: 0 };
  let flash = -Infinity;
  let seed = 1;
  let swings = 0;

  const add = (from: number, ms: number, draw: Effect["draw"]) => effects.push({ from, ms, draw });
  const act = (from: number, parts: Array<[string, number]>, hold = false) => {
    pose = { from, parts: parts.map(([animation, ms]) => ({ animation, ms })), hold };
  };

  function burst(from: number, animation: string, dx: number, dy: number, ms = 220, size = 1) {
    add(from, ms, (ctx, p, _age, { dummy, ground, zoom }) => {
      sprite(ctx, "fx", frameAt("fx", animation, p), dummy + dx * zoom, ground + dy * zoom, {
        scale: zoom * size,
      });
    });
  }

  /** Bits of straw off the dummy. */
  function straw(from: number, count: number) {
    for (let i = 0; i < count; i++) {
      const n = seed++;
      const vx = (scatter(n) - 0.3) * 70;
      const vy = -30 - scatter(n + 0.5) * 60;
      add(from, 500, (ctx, p, age, { dummy, ground, zoom }) => {
        const t = age / 1000;
        const x = dummy + vx * t * zoom;
        const y = ground + (-28 + vy * t + 160 * t * t) * zoom;
        rect(ctx, x, y, 2 * zoom, zoom, i % 2 ? "#f5b835" : "#e8c48a", 1 - p);
      });
    }
  }

  let numbers = 0;
  function number(from: number, content: string, colour: string, lane: number, big = false) {
    // One after another they step aside, so a run of hits stays readable.
    const aside = big ? 0 : (numbers++ % 2 ? 7 : -7) + lane * 14;
    add(from, big ? 1100 : 750, (ctx, p, age, { dummy, ground, top, width, zoom }) => {
      const rise = Math.min(1, age / 180);
      const size = (big ? 2 : 1) * zoom + (age < 90 ? 1 : 0);
      const high = ground - (big ? 78 : 58) * zoom - rise * 8 * zoom - p * 6 * zoom;
      const y = Math.max(high, top + (big ? 6 : 5) * size);
      const art = lettering(content, colour);
      const beside = dummy + (big ? 34 * (high < y ? 1 : 0) : aside) * zoom;
      const x = Math.min(beside, width - (art.width * size) / 2 - 1);
      stamp(ctx, art, x, y, size, p > 0.75 ? (1 - p) * 4 : 1);
    });
  }

  /** The dummy takes it: wobble, straw, a spark and a number. */
  function strike(from: number, damage: number, lane: number, spark = "burst") {
    hits.push({ from, force: Math.min(2, 0.6 + damage * 0.4) });
    burst(from, spark, -4, -28, 200);
    straw(from, 4);
    number(from, amount(damage), "#f7efd8", lane);
  }

  function arrow(from: number, height: number, lands: boolean) {
    add(from, lands ? FLIGHT : 420, (ctx, p, age, { hero: at, dummy, ground, zoom }) => {
      const start = at + 24 * zoom;
      const y = ground + height * zoom;
      if (lands) {
        const x = start + (dummy - 8 * zoom - start) * p;
        sprite(ctx, "fx", frameAt("fx", "arrow", 0), x, y, { scale: zoom });
      } else {
        // Short and tumbling.
        const t = age / 420;
        const x = start + (dummy - start) * 0.6 * t;
        sprite(ctx, "fx", frameAt("fx", "arrow", 0), x, y + 36 * zoom * t * t, {
          scale: zoom,
          turn: t * 4,
          alpha: 1 - t * t,
        });
      }
    });
  }

  function spill(from: number) {
    for (let i = 0; i < 6; i++) {
      const n = seed++;
      const vx = (scatter(n) - 0.5) * 120;
      const vy = -90 - scatter(n + 0.3) * 70;
      add(from, 1100, (ctx, p, age, { hero: at, ground, zoom }) => {
        const t = age / 1000;
        const fall = -30 + vy * t + 260 * t * t;
        const lands = fall > 2;
        sprite(
          ctx,
          "fx",
          frameAt("fx", "arrow", 0),
          at + vx * Math.min(t, 0.55) * zoom,
          ground + Math.min(2, fall) * zoom,
          {
            scale: zoom,
            turn: lands ? (i - 2.5) * 0.2 : t * 9 + i,
            alpha: p > 0.8 ? (1 - p) * 5 : 1,
          },
        );
      });
    }
    add(from, 1000, (ctx, p, age, { hero: at, ground, zoom }) => {
      stamp(
        ctx,
        lettering("?!", "#ffe680"),
        at + 4 * zoom,
        ground - 62 * zoom,
        zoom + 1,
        1 - p * p,
      );
      if (age < 300) {
        sprite(ctx, "fx", frameAt("fx", "puff", age / 300), at, ground, { scale: zoom });
      }
    });
  }

  function press(event: Extract<GameEvent, { type: "press" }>) {
    const { beat, kind, button, damage } = event;
    if (kind === "scramble") {
      return;
    }
    if (kind === "shield") {
      act(beat, [["toBrace", 90]], true);
      return;
    }
    if (kind === "whiff") {
      act(beat, [["miss", 220]]);
      return;
    }
    if (kind === "strike" || kind === "note") {
      // Turn and turn about, so a run of attacks does not look like one.
      const swing = swings++ % 2 ? ["bqHit", "rec"] : ["qHit", "r1"];
      const bang = event.combo?.includes("bang") || event.combo === "anvil";
      act(
        beat,
        bang
          ? [
              ["bwHit", 260],
              ["rec", 140],
            ]
          : [
              [swing[0], 190],
              [swing[1], 150],
            ],
      );
      for (const [i, value] of damage.entries()) {
        strike(beat + i * 0.08, value, i - (damage.length - 1) / 2, bang ? "burst" : "slash");
      }
      return;
    }
    if (kind === "nock") {
      act(beat, [["castWind", 130]], true);
      return;
    }
    if (kind === "fumble") {
      act(beat, [
        ["hurt", 220],
        ["down", 480],
        ["idle", 100],
      ]);
      spill(beat);
      return;
    }
    if (button === "J") {
      act(beat, [
        ["castHit", 150],
        ["castRec", 180],
      ]);
      if (kind === "wobble") {
        arrow(beat, -30, false);
      }
      for (const [i, value] of damage.entries()) {
        const flies = beat + i * 0.12;
        const height = -30 + i * 6 - (damage.length - 1) * 3;
        arrow(flies, height, true);
        const lands = flies + FLIGHT / 700;
        strike(lands, value, i - (damage.length - 1) / 2);
      }
    }
  }

  function combo(event: Extract<GameEvent, { type: "combo" }>) {
    const { beat, size, damage } = event;
    if (size === "small") {
      add(beat, 320, (ctx, p, _age, { hero: at, ground, zoom }) => {
        sprite(ctx, "fx", frameAt("fx", "ring", p), at + 8 * zoom, ground - 24 * zoom, {
          scale: zoom * 0.7,
          alpha: 1 - p,
        });
      });
      return;
    }
    const crash = size === "crash";
    shake = { from: beat, force: crash ? 6 : 3 };
    if (damage > 0) {
      hits.push({ from: beat + 0.15, force: crash ? 3 : 2 });
      number(beat + 0.2, amount(damage), crash ? "#ff8561" : "#ffe680", 0, true);
      burst(beat + 0.1, "shock", 0, -2, crash ? 420 : 300, crash ? 1.1 : 0.6);
      burst(beat + 0.1, "pop", 0, -30, 320, crash ? 1.5 : 1);
      straw(beat + 0.15, crash ? 18 : 8);
    } else {
      // A whole bar held: the shield rings.
      for (const delay of [0, 0.35]) {
        add(beat + delay, 420, (ctx, p, _age, { hero: at, ground, zoom }) => {
          sprite(ctx, "fx", frameAt("fx", "ring", p), at + 10 * zoom, ground - 24 * zoom, {
            scale: zoom * (1 + p),
            alpha: 1 - p,
          });
        });
      }
    }
    if (crash) {
      flash = beat;
      add(beat, 800, (ctx, p, age, { dummy, ground, top, zoom }) => {
        const pop = Math.max(0, 1 - age / 140);
        const size = zoom * 2 + Math.round(pop * 2);
        const middle = Math.max(ground - 70 * zoom, top + 12 * zoom);
        stamp(ctx, ownIcon("cymbal"), dummy - 30 * zoom, middle, size, 1 - p * p);
        for (let i = 0; i < 10; i++) {
          const angle = (i / 10) * Math.PI * 2;
          const reach = (8 + p * 34) * zoom;
          const x = dummy - 30 * zoom + Math.cos(angle) * reach;
          const y = middle + Math.sin(angle) * reach * 0.6;
          stamp(ctx, ownIcon("star"), x, y, zoom, 1 - p);
        }
      });
    }
  }

  function idle(beat: number, held: boolean, arrows: number) {
    if (hero === "tank") {
      return held
        ? frameAt(page, "brace", beat / 2, true)
        : frameAt(page, "attack", beat / 2, true);
    }
    return arrows > 0
      ? frameAt(page, "archer.castWind", 0.99)
      : frameAt(page, "archer.idle", beat / 2, true);
  }

  function heroFrame(beat: number, beatMs: number, held: boolean, arrows: number) {
    if (pose) {
      let age = (beat - pose.from) * beatMs;
      for (const [i, part] of pose.parts.entries()) {
        if (age < part.ms) {
          return frameAt(page, named(part.animation), Math.max(0, age) / part.ms);
        }
        age -= part.ms;
        if (i === pose.parts.length - 1 && pose.hold && (held || arrows > 0)) {
          return hero === "tank"
            ? frameAt(page, "brace", beat / 2, true)
            : frameAt(page, named(part.animation), 0.99);
        }
      }
    }
    return idle(beat, held, arrows);
  }

  return {
    hero,
    event(event: GameEvent) {
      if (event.type === "press") {
        press(event);
      } else if (event.type === "combo") {
        combo(event);
      } else if (event.type === "release" && hero === "tank" && event.button === "F") {
        pose = null;
      }
    },
    draw(
      ctx: Ctx,
      layout: Layout,
      {
        beat,
        beatMs,
        held,
        arrows,
      }: { beat: number; beatMs: number; held: boolean; arrows: number },
    ) {
      const scene = compose(layout);
      const { zoom, ground, dummy, hero: at, width } = scene;
      const age = (beat - shake.from) * beatMs;
      const jolt = !calm && age >= 0 && age < 220 ? Math.round(shake.force * (1 - age / 220)) : 0;
      ctx.save();
      if (jolt) {
        ctx.translate(Math.floor(age / 40) % 2 ? -jolt : jolt, 0);
      }
      backdrop(ctx, layout, scene);

      // The dummy, sliced so it can lean from its feet.
      let lean = 0;
      let white = 0;
      for (const hit of hits) {
        const since = (beat - hit.from) * beatMs;
        if (since >= 0 && since < 900) {
          lean += hit.force * 5 * Math.exp(-since / 220) * Math.sin(since / 55);
          if (since < 60) {
            white = 1;
          }
        }
      }
      const body = dummyPicture();
      rect(ctx, dummy - 14 * zoom, ground - zoom, 28 * zoom, 3 * zoom, "#120d1f", 0.45);
      for (let row = 0; row < body.height; row++) {
        const sway = Math.round(lean * ((body.height - row) / body.height) ** 1.5);
        ctx.drawImage(
          body,
          0,
          row,
          body.width,
          1,
          dummy + (sway - body.width / 2) * zoom,
          ground + (row - body.height + 1) * zoom,
          body.width * zoom,
          zoom,
        );
      }
      if (white) {
        rect(ctx, dummy - 8 * zoom, ground - 36 * zoom, 16 * zoom, 14 * zoom, "#ffffff", 0.55);
      }

      rect(ctx, at - 14 * zoom, ground - zoom, 30 * zoom, 3 * zoom, "#120d1f", 0.45);
      sprite(ctx, page, heroFrame(beat, beatMs, held, arrows), at, ground, { scale: zoom });
      if (hero === "archer") {
        for (let i = 0; i < arrows; i++) {
          const x = at + (i - (arrows - 1) / 2) * 13 * zoom;
          stamp(ctx, ownIcon("nock"), x, ground - 62 * zoom, zoom);
        }
      }
      if (hero === "tank" && held) {
        rect(ctx, at + 16 * zoom, ground - 38 * zoom, 2 * zoom, 30 * zoom, COLOUR.F, 0.6);
      }

      for (const effect of effects) {
        const since = (beat - effect.from) * beatMs;
        if (since >= 0 && since < effect.ms) {
          effect.draw(ctx, since / effect.ms, since, scene);
        }
      }
      ctx.restore();
      const lit = (beat - flash) * beatMs;
      if (!calm && lit >= 0 && lit < 160) {
        rect(ctx, 0, 0, width, layout.height, "#fff3b0", 0.4 * (1 - lit / 160));
      }
      effects = effects.filter((effect) => (beat - effect.from) * beatMs < effect.ms);
      hits = hits.filter((hit) => (beat - hit.from) * beatMs < 900);
    },
  };
}
export type Stage = ReturnType<typeof createStage>;

/** The main game's foundry, dimmed so the fighter and the dummy stand out. */
export function backdrop(ctx: Ctx, layout: Layout, { zoom, ground, width }: Scene) {
  const kind: PageName = layout.portrait ? "foundry.tall" : "foundry.wide";
  const cx = Math.round(layout.stage.x + layout.stage.w / 2);
  const horizon = ground - (layout.portrait ? 30 : 34) * zoom;
  rect(ctx, -8, 0, width + 16, layout.height, "#1a1330");
  sprite(ctx, kind, frameAt(kind, "wall", 0), cx, horizon, { scale: zoom });
  sprite(ctx, kind, frameAt(kind, "rail", 0), cx, horizon, { scale: zoom });
  sprite(ctx, kind, frameAt(kind, "floor", 0), cx, horizon, { scale: zoom });
  rect(ctx, -8, 0, width + 16, layout.height, "#120d1f", 0.3);
}
