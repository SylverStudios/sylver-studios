/**
 * The room: the fighter, the target and everything a press throws off. What the room and the target are
 * comes from the environment. All of it is drawn from the beat it happened on, so it looks the same
 * however the frames fall.
 *
 * Each reward looks different: the band lights the whole room (`lights.ts`), a set-up combo is gold and
 * lands twice, and mixing is many colours.
 */
import { frameAt, ownIcon, sprite } from "./art.ts";
import type { PageName } from "./art.ts";
import type { Hero } from "./combos.ts";
import type { GameEvent } from "./engine.ts";
import { rect, stamp } from "./draw.ts";
import type { Environment, Scene, Target } from "./environment.ts";
import { LIGHT, WHITE } from "./groove/brush.ts";
import type { Layout } from "./layout.ts";
import { drawLights } from "./lights.ts";
import type { Scored } from "./score.ts";
import { COLOUR } from "./signs.ts";

type Ctx = CanvasRenderingContext2D;
/** An arrow's flight, in ms. */
const FLIGHT = 110;

interface Effect {
  from: number; // beat
  ms: number;
  draw: (ctx: Ctx, p: number, age: number, scene: Moving) => void;
}
/** `feet` is where the target stands now, off the ground in a hop. */
type Moving = Scene & { feet: number };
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
  return { zoom, ground, top: stage.y, hero, spot: hero + apart, width };
}

/** How long a hop to the next spot takes, in beats. */
const HOP = 0.3;

/** Where the target is on a beat, from where it stands, in art pixels. */
export function targetAt({ path, hop = 0 }: Target, beat: number) {
  if (!path?.length) {
    return { x: 0, y: 0 };
  }
  const step = Math.floor(beat);
  const at = (i: number) => path[((i % path.length) + path.length) % path.length];
  const [fromX, fromY] = at(step - 1);
  const [toX, toY] = at(step);
  const p = Math.min(1, (beat - step) / HOP);
  const eased = p * p * (3 - 2 * p);
  const x = fromX + (toX - fromX) * eased;
  const y = fromY + (toY - fromY) * eased - Math.sin(Math.PI * p) * hop;
  return { x: Math.round(x), y: Math.round(y) };
}

/** Order's colour, and nothing else's. */
const GOLD = "#f5b835";
/** A repeatable scatter, so a test sees the same straw twice. */
const scatter = (seed: number) => {
  const x = Math.sin(seed * 127.1) * 43_758.545;
  return x - Math.floor(x);
};

/** Gems circling the fighter, one for each combo in the mix, behind and then in front. */
function orbit(
  ctx: Ctx,
  { hero: at, ground, zoom }: Scene,
  beat: number,
  { mix, colours }: { mix: number; colours: Array<string> },
  front: boolean,
) {
  if (mix <= 0) {
    return;
  }
  // Never fewer than two, so a mix of two reads as a pair.
  const count = Math.max(2, colours.length);
  for (let i = 0; i < count; i++) {
    const colour = colours[i % colours.length];
    for (let trail = mix - 1; trail >= 0; trail--) {
      const angle = ((beat - trail * 0.12) / 4 + i / count) * Math.PI * 2;
      if (Math.sin(angle) > 0 !== front) {
        continue;
      }
      // Wide of the fighter, but never off the screen.
      const x = at + Math.cos(angle) * Math.min(33 * zoom, at - 6 * zoom);
      const y = ground + (-28 + Math.sin(angle) * 12) * zoom;
      const size = (trail ? 2 : mix > 2 ? 4 : 3) * zoom;
      const alpha = 1 - trail * 0.3;
      rect(ctx, x - size, y, size * 2 + zoom, zoom, colour, alpha);
      rect(ctx, x - size / 2, y - size / 2, size + zoom, size + zoom, colour, alpha);
      rect(ctx, x, y - size, zoom, size * 2 + zoom, colour, alpha);
      if (!trail) {
        rect(ctx, x, y, zoom, zoom, WHITE, 0.9);
      }
    }
  }
}

/** `calm` keeps the screen still, for people who ask for less motion. */
export function createStage(hero: Hero, environment: Environment, calm = false) {
  const { target } = environment;
  const page: PageName = hero === "tank" ? "shield" : "allies";
  const named = (animation: string) => (hero === "tank" ? animation : `archer.${animation}`);
  let effects: Array<Effect> = [];
  let hits: Array<{ from: number; force: number }> = [];
  let pose: Pose | null = null;
  let shakes: Array<{ from: number; force: number }> = [];
  let flash = -Infinity;
  let seed = 1;
  let swings = 0;

  const add = (from: number, ms: number, draw: Effect["draw"]) => effects.push({ from, ms, draw });
  const act = (from: number, parts: Array<[string, number]>, hold = false) => {
    pose = { from, parts: parts.map(([animation, ms]) => ({ animation, ms })), hold };
  };

  /** `dy` is measured from the middle of the target. */
  function burst(from: number, animation: string, dx: number, dy: number, ms = 220, size = 1) {
    add(from, ms, (ctx, p, _age, { spot, feet, zoom }) => {
      const y = feet + (dy - target.middle) * zoom;
      sprite(ctx, "fx", frameAt("fx", animation, p), spot + dx * zoom, y, { scale: zoom * size });
    });
  }

  /** Bits off the target. */
  function bits(from: number, count: number) {
    for (let i = 0; i < count; i++) {
      const n = seed++;
      const vx = (scatter(n) - 0.3) * 70;
      const vy = -30 - scatter(n + 0.5) * 60;
      add(from, 500, (ctx, p, age, { spot, feet, zoom }) => {
        const t = age / 1000;
        const x = spot + vx * t * zoom;
        const y = feet + (-target.middle + vy * t + 160 * t * t) * zoom;
        rect(ctx, x, y, 2 * zoom, zoom, target.bits[i % 2], 1 - p);
      });
    }
  }

  /** The target takes it: wobble, bits and a spark, bigger the harder it is hit. */
  function strike(from: number, damage: number, lane: number, spark = "burst") {
    hits.push({ from, force: Math.min(2, 0.6 + damage * 0.4) });
    burst(from, spark, -4 + lane * 8, lane * -4, 200, 0.8 + Math.min(1.5, damage) * 0.25);
    bits(from, 3 + Math.round(Math.min(3, damage) * 2));
  }

  /** Order: a gold streak goes across and the target is hit a second time, harder. All of it is gold. */
  function chain(from: number, extra: number) {
    const flight = 150;
    add(from, flight + 120, (ctx, _p, age, { hero: at, spot, ground, zoom }) => {
      for (let i = 0; i < 11; i++) {
        const along = age / flight - i * 0.07;
        if (along > 0 && along <= 1) {
          const x = at + 14 * zoom + (spot - at - 14 * zoom) * along;
          const y = ground - (24 + Math.sin(Math.PI * along) * 20) * zoom;
          const size = Math.max(1, 7 - Math.floor(i / 2)) * zoom;
          rect(ctx, x - size / 2, y - size / 2, size, size, i < 2 ? WHITE : GOLD, 1 - i * 0.07);
        }
      }
    });
    // A beat of the arm later, so it is heard and seen as one-two.
    const lands = from + 0.28;
    hits.push({ from: lands, force: 3 });
    shakes.push({ from: lands, force: 7 });
    bits(lands, 12 + Math.round(extra * 3));
    add(lands, 620, (ctx, p, _age, { spot, feet, top, width, ground, zoom }) => {
      const y = feet - target.middle * zoom;
      const grow = 1 - (1 - p) ** 3;
      // Eight long rays, a ring of sparks and stars thrown up.
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
        for (let step = 0; step < 9; step++) {
          const reach = (8 + grow * 26 + step * 2.5) * zoom;
          const size = (step < 4 ? 3 : 2) * zoom;
          const x = spot + Math.cos(angle) * reach;
          rect(ctx, x, y + Math.sin(angle) * reach, size, size, GOLD, (1 - p) * (1 - step / 12));
        }
      }
      for (let i = 0; i < 24; i++) {
        const angle = (i / 24) * Math.PI * 2;
        const reach = (6 + grow * 34) * zoom;
        const size = (i % 2 ? 2 : 3) * zoom;
        const x = spot + Math.cos(angle) * reach;
        rect(ctx, x, y + Math.sin(angle) * reach * 0.8, size, size, LIGHT, 1 - p);
      }
      for (let i = 0; i < 3; i++) {
        const x = spot + (i - 1) * 14 * zoom;
        stamp(ctx, ownIcon("star"), x, y - (24 + grow * 16) * zoom, zoom + 1, 1 - p * p);
      }
      // The room flashes gold round its edges.
      const edge = calm ? 0 : Math.round(5 * zoom * (1 - p));
      const tall = ground + 20 * zoom - top;
      rect(ctx, 0, top, edge, tall, GOLD, 0.8 * (1 - p));
      rect(ctx, width - edge, top, edge, tall, GOLD, 0.8 * (1 - p));
    });
  }

  /** Combination: a shower in the colours of what has been mixed, more of it for more steps. */
  function confetti(from: number, { mix, colours }: Scored) {
    for (let i = 0; i < 10 * mix; i++) {
      const n = seed++;
      const vx = (scatter(n) - 0.5) * 150;
      const vy = -50 - scatter(n + 0.5) * 100;
      const colour = colours[i % colours.length];
      add(from, 900, (ctx, p, age, { spot, feet, zoom }) => {
        const t = age / 1000;
        const x = spot + vx * t * zoom;
        const y = feet + (-target.middle + vy * t + 150 * t * t) * zoom;
        const turned = Math.floor(age / 70 + i) % 2;
        rect(
          ctx,
          x,
          y,
          (turned ? 3 : 1) * zoom,
          (turned ? 1 : 3) * zoom,
          colour,
          p > 0.7 ? (1 - p) / 0.3 : 1,
        );
      });
    }
  }

  function arrow(from: number, height: number, lands: boolean) {
    add(from, lands ? FLIGHT : 420, (ctx, p, age, { hero: at, spot, ground, zoom }) => {
      const start = at + 24 * zoom;
      const y = ground + height * zoom;
      if (lands) {
        const x = start + (spot - 8 * zoom - start) * p;
        sprite(ctx, "fx", frameAt("fx", "arrow", 0), x, y, { scale: zoom });
      } else {
        // Short and tumbling.
        const t = age / 420;
        const x = start + (spot - start) * 0.6 * t;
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
      // Seeing stars.
      for (let i = 0; i < 3; i++) {
        const angle = age / 140 + (i / 3) * Math.PI * 2;
        const x = at + Math.cos(angle) * 12 * zoom;
        stamp(
          ctx,
          ownIcon("star"),
          x,
          ground + (-56 + Math.sin(angle) * 4) * zoom,
          zoom,
          1 - p * p,
        );
      }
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

  function combo(event: Extract<GameEvent, { type: "combo" }>, reward: Scored) {
    landing(event, reward);
    // Last, so that the gold lies over everything else the combo throws.
    if (event.from) {
      chain(event.beat + 0.05, event.extra);
    }
  }

  function landing(event: Extract<GameEvent, { type: "combo" }>, reward: Scored) {
    const { beat, size, damage, from, extra } = event;
    if (reward.mix > 0) {
      confetti(beat + 0.1, reward);
    }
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
    shakes.push({ from: beat, force: crash ? 6 : 3 });
    if (damage > 0) {
      // The bigger the whole hit, bonuses and all, the bigger it looks.
      const weight = 1 + Math.min(12, damage + extra + reward.bonus) / 20;
      hits.push({ from: beat + 0.15, force: crash ? 3 : 2 });
      burst(beat + 0.1, "shock", 0, 26, crash ? 420 : 300, (crash ? 1.1 : 0.6) * weight);
      // A set-up combo's burst is its gold one.
      if (!from) {
        burst(beat + 0.1, "pop", 0, -2, 320, (crash ? 1.3 : 0.9) * weight);
      }
      bits(beat + 0.15, crash ? 18 : 8);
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
      add(beat, 800, (ctx, p, age, { spot, ground, top, zoom }) => {
        const pop = Math.max(0, 1 - age / 140);
        const size = zoom * 2 + Math.round(pop * 2);
        const middle = Math.max(ground - 70 * zoom, top + 12 * zoom);
        stamp(ctx, ownIcon("cymbal"), spot - 30 * zoom, middle, size, 1 - p * p);
        for (let i = 0; i < 10; i++) {
          const angle = (i / 10) * Math.PI * 2;
          const reach = (8 + p * 34) * zoom;
          const x = spot - 30 * zoom + Math.cos(angle) * reach;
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
      } else if (event.type === "release" && hero === "tank" && event.button === "F") {
        pose = null;
      }
    },
    combo,
    draw(
      ctx: Ctx,
      layout: Layout,
      {
        beat,
        beatMs,
        held,
        arrows,
        level,
        rose,
        mix,
        colours,
      }: {
        beat: number;
        beatMs: number;
        held: boolean;
        arrows: number;
        level: number;
        rose: number;
        mix: number;
        colours: Array<string>;
      },
    ) {
      const stood = compose(layout);
      const { zoom, ground, hero: at, width } = stood;
      const offset = targetAt(target, beat);
      // Where the target is now: what is thrown at it goes there.
      const spot = Math.min(width - 18 * zoom, stood.spot + offset.x * zoom);
      const scene = { ...stood, spot };
      let jolt = 0;
      for (const shake of shakes) {
        const age = (beat - shake.from) * beatMs;
        if (!calm && age >= 0 && age < 220) {
          const by = Math.round(shake.force * (1 - age / 220));
          jolt = Math.max(jolt, by);
        }
      }
      ctx.save();
      if (jolt) {
        ctx.translate(Math.floor((beat * beatMs) / 40) % 2 ? -jolt : jolt, 0);
      }
      environment.backdrop(ctx, layout, stood);
      for (const { every, on, draw } of environment.events ?? []) {
        const since = (((beat - on) % every) + every) % every;
        if (since < 1) {
          draw(ctx, since, stood);
        }
      }
      drawLights(ctx, stood, layout.height, {
        lights: environment.lights,
        level,
        beat,
        rose,
        calm,
      });

      // The target, sliced so it can lean from its feet.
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
      const body = target.picture();
      const shadow = Math.max(6, 14 + offset.y / 2);
      rect(ctx, spot - shadow * zoom, ground - zoom, shadow * 2 * zoom, 3 * zoom, "#120d1f", 0.45);
      const feet = ground + offset.y * zoom;
      for (let row = 0; row < body.height; row++) {
        const sway = Math.round(lean * target.give * ((body.height - row) / body.height) ** 1.5);
        ctx.drawImage(
          body,
          0,
          row,
          body.width,
          1,
          spot + (sway - body.width / 2) * zoom,
          feet + (row - body.height + 1) * zoom,
          body.width * zoom,
          zoom,
        );
      }
      if (white) {
        const y = feet - (target.middle + 8) * zoom;
        rect(ctx, spot - 8 * zoom, y, 16 * zoom, 14 * zoom, "#ffffff", 0.55);
      }

      const mixed = { mix, colours };
      orbit(ctx, stood, beat, mixed, false);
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
      orbit(ctx, stood, beat, mixed, true);

      const moving = { ...scene, feet };
      for (const effect of effects) {
        const since = (beat - effect.from) * beatMs;
        if (since >= 0 && since < effect.ms) {
          effect.draw(ctx, since / effect.ms, since, moving);
        }
      }
      ctx.restore();
      const lit = (beat - flash) * beatMs;
      if (!calm && lit >= 0 && lit < 160) {
        rect(ctx, 0, 0, width, layout.height, "#fff3b0", 0.4 * (1 - lit / 160));
      }
      effects = effects.filter((effect) => (beat - effect.from) * beatMs < effect.ms);
      hits = hits.filter((hit) => (beat - hit.from) * beatMs < 900);
      shakes = shakes.filter((shake) => (beat - shake.from) * beatMs < 220);
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
