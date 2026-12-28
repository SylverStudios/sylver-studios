/** What clicking adds over the calm loop, in the order it comes in. */
export const PARTS = ["drums", "bass", "tune"] as const;
export type PartName = (typeof PARTS)[number];

/** How the music builds while he is clicked and settles afterward. Levels run from 0 to 1. */
export const BUILD = {
  /** What one click adds, and the most that any amount of clicking adds in a second. */
  click: 0.035,
  most: 0.1,
  /** Seconds without a click before the level falls, and how fast it then does. */
  hold: 1.5,
  fall: 0.15,
  /**
   * The level at which each part comes in and goes. It comes in where a new `every` beats begin,
   * over `rise` beats, and goes at a bar line over `leave` beats.
   */
  parts: {
    drums: { on: 0.001, off: 0, every: 1, rise: 1, leave: 6 },
    bass: { on: 0.25, off: 0.22, every: 4, rise: 0.1, leave: 4 },
    tune: { on: 0.6, off: 0.55, every: 4, rise: 2, leave: 4 },
  },
  /** How loud a part is. */
  part: 0.85,
  /** The calm loop steps back a little for each part, so that the whole is no louder for it. */
  calm: [1, 0.95, 0.9, 0.85],
} as const;

const BAR = 4;

/** A volume on its way somewhere. */
class Fader {
  gain: number;
  private to: number;
  private perBeat = 0;
  private next: { to: number; beats: number; every: number } | null = null;

  constructor(gain: number) {
    this.gain = gain;
    this.to = gain;
  }

  /** Goes there over this many beats, from the next multiple of `every`. */
  ask(to: number, beats: number, every: number): void {
    this.next = { to, beats, every };
  }

  move(beats: number, begins: (every: number) => boolean): void {
    if (this.next && begins(this.next.every)) {
      this.to = this.next.to;
      this.perBeat = Math.abs(this.to - this.gain) / this.next.beats;
      this.next = null;
    }
    const step = this.perBeat * beats;
    this.gain += Math.max(-step, Math.min(step, this.to - this.gain));
  }
}

/** Builds the music up with every click, one part at a time and on the beat, and lets it settle. */
export class Build {
  private level = 0;
  private quiet = Infinity;
  /** What clicks may still add just now. */
  private room: number = BUILD.most;
  private readonly in = { drums: false, bass: false, tune: false };
  private readonly faders = { drums: new Fader(0), bass: new Fader(0), tune: new Fader(0) };
  private readonly calmFader = new Fader(BUILD.calm[0]);
  private beat = 0;

  press(clicks: number): void {
    if (clicks <= 0) {
      return;
    }
    const add = Math.min(clicks * BUILD.click, this.room);
    this.room -= add;
    this.level = Math.min(1, this.level + add);
    this.quiet = 0;
  }

  /** `beat` is how far into the era's music it is, and `perSecond` how many beats go by in one. */
  update(seconds: number, beat: number, perSecond: number): void {
    this.quiet += seconds;
    this.room = Math.min(BUILD.most, this.room + BUILD.most * seconds);
    if (this.quiet > BUILD.hold) {
      this.level = Math.max(0, this.level - BUILD.fall * seconds);
    }
    let changed = false;
    for (const name of PARTS) {
      const { on, off, every, rise, leave } = BUILD.parts[name];
      const now = this.in[name] ? this.level > off : this.level >= on;
      if (now !== this.in[name]) {
        this.in[name] = now;
        this.faders[name].ask(now ? BUILD.part : 0, now ? rise : leave, now ? every : BAR);
        changed = true;
      }
    }
    if (changed) {
      const heard = PARTS.filter((name) => this.in[name]).length;
      this.calmFader.ask(BUILD.calm[heard]!, BAR, BAR);
    }
    const before = this.beat;
    this.beat = beat;
    const begins = (every: number): boolean =>
      Math.floor(beat / every) !== Math.floor(before / every);
    for (const fader of [this.calmFader, ...Object.values(this.faders)]) {
      fader.move(seconds * perSecond, begins);
    }
  }

  get calm(): number {
    return this.calmFader.gain;
  }

  part(name: PartName): number {
    return this.faders[name].gain;
  }
}
