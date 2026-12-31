import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Stage } from "../../stage/stage.ts";
import { PAPER } from "./sheet.ts";

/** In front of everything but his sleep. */
export const FLIES = DEPTH.crossing + 1;
/** The button comes out in front of what lands in it. */
export const TAKES = FLIES + 0.1;

/**
 * Cut loose, on its way, and into the button. Bills go up to the money, so on a wide screen this goes down
 * to the bar and only then along it, which keeps it off him. On a phone the button is over the map.
 */
const WAYS = {
  wide: { cutMs: 200, drop: 10, tilt: 3, ms: 900, ease: "Linear", small: 58, by: 0.5, last: 0.8 },
  tall: {
    cutMs: 200,
    drop: 8,
    tilt: 1.5,
    ms: 620,
    ease: "Sine.easeInOut",
    small: 84,
    by: 0.6,
    last: 0.6,
  },
};
const TUCK_MS = 220;
/** How wide it is as it gets there, and once it is in. */
const END = { there: 24, in: 16 };
const STITCH = 9;

const smooth = (part: number): number =>
  (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, part)))) / 2;

/** Sends a loose piece of paper, `wide` pixels wide, to the RECEIPTS button in the bar, with a line of stitches behind it. */
export function send(
  { scene, dock, trump }: Stage,
  loose: Phaser.GameObjects.Container,
  { to, wide, tall }: { to: Point; wide: number; tall: boolean },
  landed: () => void,
): void {
  const way = WAYS[tall ? "tall" : "wide"];
  const small = Math.min(1, way.small / wide);
  const end = END.there / wide;
  const from = { x: loose.x, y: loose.y + way.drop };
  /** Off to the side of his hands, for one that starts over them. */
  const { reach } = trump;
  const down = tall ? from.x : Math.max(from.x, reach.x + reach.width + small * wide * 0.5 + 4);
  const trail = scene.add.graphics().setDepth(FLIES - 0.1);
  const stitches: Array<Point & { t: number }> = [];
  const flight = { t: 0 };

  const pointAt = (t: number): Point => {
    if (!tall) {
      return {
        x:
          from.x +
          (down - from.x) * smooth(t / 0.3) +
          (to.x + 14 - down) * smooth((t - 0.42) / 0.58),
        y: from.y + (to.y - from.y) * smooth(t / 0.5),
      };
    }
    const bend = { x: (from.x + to.x) / 2, y: from.y + 34 };
    const along = (a: number, b: number, c: number): number =>
      (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
    return { x: along(from.x, bend.x, to.x), y: along(from.y, bend.y, to.y - 24) };
  };

  const move = (): void => {
    const { t } = flight;
    const { x, y } = pointAt(t);
    const scale =
      t < way.by
        ? 1 + ((small - 1) * t) / way.by
        : small + ((end - small) * Math.max(0, t - way.last)) / (1 - way.last);
    loose
      .setPosition(x, y)
      .setScale(scale)
      .setAngle(way.tilt * (1 - t));
    const last = stitches.at(-1) ?? from;
    if (Math.hypot(x - last.x, y - last.y) > STITCH) {
      stitches.push({ x, y, t });
    }
    trail.clear();
    for (const stitch of stitches) {
      const left = 1 - (t - stitch.t) * 2;
      if (left > 0) {
        trail
          .fillStyle(PALETTE.ink, left)
          .fillRect(stitch.x - 3, stitch.y - 2, 6, 4)
          .fillStyle(PAPER, left)
          .fillRect(stitch.x - 2, stitch.y - 1, 4, 2);
      }
    }
  };

  scene.tweens.chain({
    targets: loose,
    tweens: [
      { y: from.y, angle: way.tilt, duration: way.cutMs, ease: "Quad.easeOut" },
      {
        targets: flight,
        t: 1,
        duration: way.ms,
        ease: way.ease,
        onUpdate: move,
        onComplete: () => {
          trail.destroy();
          dock.brace("receipts", TAKES);
        },
      },
      { x: to.x, y: to.y, scale: END.in / wide, duration: TUCK_MS, ease: "Quad.easeIn" },
    ],
    onComplete: () => {
      loose.destroy();
      landed();
    },
  });
}
