/** How often a recording is measured. */
const PER_SECOND = 30;
/** Reading one sample in this many is close enough. */
const STRIDE = 4;
/** Half a second either way, in measurements. */
const AROUND = PER_SECOND / 2;
/** Anything under this share of the loudest moment is quiet, whatever is around it. */
const FLOOR = 0.1;

const loudest = (levels: ReadonlyArray<number>): number =>
  levels.reduce((most, level) => Math.max(most, level), 0);

/**
 * How loud a recording is as it goes along, from 0 to 1. A moment is measured against the second
 * around it, so that he still speaks up in the quiet half of a line that ends in a shout.
 */
export function loudness(samples: Float32Array, rate: number): (seconds: number) => number {
  const size = Math.max(1, Math.round(rate / PER_SECOND));
  const levels: Array<number> = [];
  for (let from = 0; from < samples.length; from += size) {
    const to = Math.min(from + size, samples.length);
    let sum = 0;
    for (let i = from; i < to; i += STRIDE) {
      sum += samples[i]! ** 2;
    }
    levels.push(Math.sqrt((sum * STRIDE) / (to - from)));
  }
  const floor = loudest(levels) * FLOOR;
  const heard = levels.map((level, i) => {
    const near = loudest(levels.slice(Math.max(0, i - AROUND), i + AROUND + 1));
    return near > 0 ? level / Math.max(near, floor) : 0;
  });
  return (seconds) => heard[Math.floor(seconds * PER_SECOND)] ?? 0;
}
