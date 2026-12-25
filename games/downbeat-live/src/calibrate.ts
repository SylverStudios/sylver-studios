import type { Sound } from "./sound.ts";
import type { Transport } from "./transport.ts";

export const CALIBRATE_BPM = 80;
export const CALIBRATE_TAPS = 8;
/** Offsets are read in this range: late headphones are common, early taps are only nerves. */
const EARLIEST = -150;
const BEAT_MS = 60_000 / CALIBRATE_BPM;

export function median(values: Array<number>) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Click track the player taps along to. The middle tap error becomes the offset. */
export function createCalibration(transport: Transport, sound: Sound) {
  let taps: Array<number> = [];
  let clicked = -1;

  return {
    begin() {
      taps = [];
      clicked = -1;
      transport.begin(-1, CALIBRATE_BPM, 100);
    },
    /** Queue the clicks that fall inside the look-ahead. */
    pump() {
      const ahead = transport.edge() + 0.25;
      while (clicked + 1 <= ahead) {
        clicked++;
        sound.tick(clicked, (clicked + 3) % 4, 4);
      }
    },
    tap(at: number) {
      const raw = transport.heard(at) * BEAT_MS + transport.offset;
      const late = ((((raw - EARLIEST) % BEAT_MS) + BEAT_MS) % BEAT_MS) + EARLIEST;
      taps.push(late);
      return taps.length;
    },
    get count() {
      return taps.length;
    },
    /** The first two taps find the pulse, so they do not count. */
    result: () => Math.round(median(taps.slice(2))),
  };
}
