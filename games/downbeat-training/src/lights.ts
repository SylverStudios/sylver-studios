/**
 * The room lights up with the band: dark with only the drums, then the floor with the bass, shafts from
 * above with the chords and drifting motes with the melody.
 */
import { rect } from "./draw.ts";
import type { Lights, Scene } from "./environment.ts";

/** How dark the room is with no layer, one, two and all three. */
const DARK = [0.66, 0.48, 0.3, 0.08];
const share = (level: number, layer: number) => Math.max(0, Math.min(1, level - layer + 1));
const fraction = (value: number) => ((value % 1) + 1) % 1;
const scatter = (seed: number) => fraction(Math.sin(seed * 127.1) * 43_758.545);

export interface Room {
  lights: Lights;
  /** Layers in, from 0 to 3, between whole numbers as one arrives. */
  level: number;
  beat: number;
  /** The bar line the last layer arrived on. */
  rose: number;
  calm: boolean;
}

export function drawLights(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  height: number,
  { lights, level, beat, rose, calm }: Room,
) {
  const { ground, top, width, zoom, hero, spot } = scene;
  const low = Math.floor(level);
  const dark = DARK[low] + ((DARK[low + 1] ?? DARK[low]) - DARK[low]) * (level - low);
  rect(ctx, -8, 0, width + 16, height, lights.dark, dark);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // The bass: a pool of light on the floor that swells on 1 and 3.
  const bass = share(level, 1);
  if (bass > 0) {
    const swell = calm ? 0.5 : (1 - fraction(beat / 2)) ** 3;
    const middle = (hero + spot) / 2;
    const reach = (spot - hero) / 2 + 46 * zoom;
    for (let ring = 0; ring < 4; ring++) {
      const half = reach * (1 - ring * 0.2);
      const tall = (16 - ring * 3) * zoom;
      const alpha = bass * (0.05 + swell * 0.075);
      rect(ctx, middle - half, ground - tall / 2, half * 2, tall, lights.floor, alpha);
    }
    rect(ctx, -8, ground + 3 * zoom, width + 16, zoom, lights.floor, bass * (0.2 + swell * 0.5));
  }

  // The chords: three shafts from above in this bar's colour.
  const chords = share(level, 2);
  if (chords > 0) {
    const bar = Math.floor(beat / 4);
    const count = lights.beams.length;
    const colour = lights.beams[((bar % count) + count) % count];
    for (let i = 0; i < 3; i++) {
      const from = width * (0.18 + i * 0.32);
      const sway = calm ? 0 : Math.sin((beat / 8 + i / 3) * Math.PI * 2) * 14 * zoom;
      for (let y = top; y < ground + 3 * zoom; y += 3) {
        const down = (y - top) / Math.max(1, ground - top);
        const half = (5 + down * 15) * zoom;
        const x = from + sway * down;
        rect(ctx, x - half, y, half * 2, 3, colour, chords * 0.09 * (1 - down * 0.35));
        rect(ctx, x - half / 2, y, half, 3, colour, chords * 0.07);
      }
    }
  }

  // The melody: motes rising off the floor.
  const melody = share(level, 3);
  if (melody > 0) {
    const tall = ground - top;
    for (let i = 0; i < 34; i++) {
      const rise = calm
        ? scatter(i + 0.3)
        : fraction(beat / (6 + scatter(i) * 6) + scatter(i + 0.3));
      const x = scatter(i + 0.7) * width + (calm ? 0 : Math.sin(beat * 1.5 + i) * 3 * zoom);
      const y = ground - rise * tall;
      const size = i % 4 === 0 ? zoom * 2 : zoom;
      rect(ctx, x, y, size, size, lights.motes, melody * (1 - rise) * 0.95);
    }
    rect(ctx, -8, 0, width + 16, height, lights.floor, melody * 0.05);
  }

  // A layer arriving washes out along the floor.
  const since = beat - rose;
  if (!calm && since >= 0 && since < 1) {
    const half = since * width;
    const x = (hero + spot) / 2;
    const alpha = 0.55 * (1 - since);
    rect(ctx, x - half, ground - 2 * zoom, half * 2, 7 * zoom, lights.motes, alpha);
  }
  ctx.restore();
}
