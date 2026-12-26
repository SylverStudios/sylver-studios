/**
 * The player's own noises, made in code: wood, string, muted drum and light metal. They are heard
 * hundreds of times a session, so each one is soft, short and eases in and out. Nothing here touches
 * the DOM or the sound card, so another game can render the same voices.
 */

export interface Instrument {
  /** Pitched voices play the note asked for; the others are only nudged by "@". */
  pitched?: true;
  /** Seconds. */
  length: number;
  /** How loud against the others. */
  level: number;
  /** One take. `rand` makes every take a little different; `hz` is the note of a pitched voice. */
  render: (out: Float32Array, rate: number, rand: () => number, hz: number) => void;
}

const TAU = Math.PI * 2;
/** Every voice ends on silence, over this many seconds. */
const FADE = 0.015;

export function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d_2b_79_f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Within `share` of one. */
const near = (rand: () => number, share: number) => 1 + (rand() * 2 - 1) * share;

interface Tone {
  hz: number;
  amp: number;
  /** Seconds to die away by 60 dB. */
  decay: number;
  /** Seconds to ease in. */
  attack?: number;
  /** Where the pitch starts, as a multiple of `hz`, and how fast it settles. */
  from?: number;
  glide?: number;
}

/** Adds one sine that eases in and dies away. */
function tone(
  out: Float32Array,
  rate: number,
  { hz, amp, decay, attack = 0.004, from = 1, glide = 0.02 }: Tone,
) {
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const bend = from === 1 ? 1 : 1 + (from - 1) * Math.exp(-t / glide);
    const rise = t < attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : 1;
    phase += (TAU * hz * bend) / rate;
    out[i] += Math.sin(phase) * amp * rise * 10 ** ((-3 * t) / decay);
  }
}

/** Adds a soft breath of filtered noise that swells and goes: no click and no burst. */
function breath(out: Float32Array, rate: number, rand: () => number, hz: number, amp: number) {
  const low = 1 - Math.exp((-TAU * hz) / rate);
  let smooth = 0;
  let smoother = 0;
  for (let i = 0; i < out.length; i++) {
    smooth += (rand() * 2 - 1 - smooth) * low;
    smoother += (smooth - smoother) * low;
    out[i] += smoother * amp * Math.sin((Math.PI * i) / out.length) ** 2;
  }
}

export const INSTRUMENTS = new Map(
  Object.entries<Instrument>({
    /** A wood tap: the nock. */
    tap: {
      length: 0.08,
      level: 0.26,
      render(out, rate, rand) {
        const hz = 640 * near(rand, 0.03);
        tone(out, rate, { hz, amp: 1, decay: 0.065 * near(rand, 0.15), attack: 0.003 });
        tone(out, rate, { hz: hz * 2.41, amp: 0.18, decay: 0.03, attack: 0.003 });
      },
    },
    /** A warm plucked string: each higher harmonic is quieter and dies sooner. */
    pluck: {
      pitched: true,
      length: 0.36,
      level: 0.2,
      render(out, rate, rand, hz) {
        for (let harmonic = 1; harmonic <= 6; harmonic++) {
          const amp = (near(rand, 0.2) / harmonic ** 1.8) * (harmonic === 1 ? 0.7 : 1);
          const decay = (0.42 * near(rand, 0.1)) / harmonic ** 0.8;
          tone(out, rate, { hz: hz * harmonic, amp, decay, attack: 0.006 });
        }
        // A second string a hair out of tune makes it warmer.
        tone(out, rate, { hz: hz * 1.003, amp: 0.3, decay: 0.3, attack: 0.008 });
      },
    },
    /** The bow letting go: a low thrum and a little air. */
    bow: {
      length: 0.09,
      level: 0.11,
      render(out, rate, rand) {
        const hz = 130 * near(rand, 0.05);
        tone(out, rate, { hz, amp: 1, decay: 0.09, attack: 0.008, from: 1.5 });
        breath(out, rate, rand, 1400 * near(rand, 0.15), 0.9);
      },
    },
    /** A small muted drum: the tank's attack. */
    drum: {
      length: 0.14,
      level: 0.3,
      render(out, rate, rand) {
        const hz = 180 * near(rand, 0.04);
        tone(out, rate, { hz, amp: 1, decay: 0.12 * near(rand, 0.12), attack: 0.005, from: 1.5 });
        // The middle tones are what a phone's speaker can play.
        tone(out, rate, { hz: hz * 2.3, amp: 0.55, decay: 0.08, attack: 0.005, from: 1.2 });
        tone(out, rate, { hz: hz * 3.6, amp: 0.2, decay: 0.05, attack: 0.005 });
      },
    },
    /** A deeper drum: the bang. */
    knock: {
      length: 0.22,
      level: 0.36,
      render(out, rate, rand) {
        const hz = 112 * near(rand, 0.03);
        tone(out, rate, { hz, amp: 1, decay: 0.2 * near(rand, 0.1), attack: 0.006, from: 1.8 });
        tone(out, rate, { hz: hz * 2.3, amp: 0.55, decay: 0.12, attack: 0.006, from: 1.25 });
        tone(out, rate, { hz: hz * 4.1, amp: 0.25, decay: 0.07, attack: 0.006 });
      },
    },
    /** Light metal, tuned: the sword's edge. */
    tink: {
      pitched: true,
      length: 0.16,
      level: 0.085,
      render(out, rate, rand, hz) {
        tone(out, rate, { hz, amp: 1, decay: 0.17 * near(rand, 0.15), attack: 0.004 });
        tone(out, rate, { hz: hz * 2.76, amp: 0.22 * near(rand, 0.3), decay: 0.07 });
      },
    },
    /** The shield coming up: a leathery thock with a low ring of metal. */
    plate: {
      length: 0.2,
      level: 0.24,
      render(out, rate, rand) {
        const hz = 420 * near(rand, 0.015);
        tone(out, rate, { hz, amp: 0.8, decay: 0.2, attack: 0.008 });
        tone(out, rate, { hz: hz * 1.5, amp: 0.55 * near(rand, 0.2), decay: 0.15, attack: 0.008 });
        tone(out, rate, { hz: hz * 2.76, amp: 0.14, decay: 0.09, attack: 0.008 });
        tone(out, rate, { hz: 150, amp: 0.7, decay: 0.07, attack: 0.006, from: 1.4 });
      },
    },
    /** A dull pat: an attack between the beats. */
    thud: {
      length: 0.08,
      level: 0.18,
      render(out, rate, rand) {
        const hz = 220 * near(rand, 0.08);
        tone(out, rate, { hz, amp: 1, decay: 0.07, attack: 0.007, from: 1.25 });
        tone(out, rate, { hz: hz * 2.2, amp: 0.3, decay: 0.04, attack: 0.007 });
      },
    },
    /** A string going slack: an arrow that falls short. */
    sag: {
      length: 0.26,
      level: 0.09,
      render(out, rate, rand) {
        const hz = 196 * near(rand, 0.02);
        tone(out, rate, { hz, amp: 1, decay: 0.3, attack: 0.012, from: 1.35, glide: 0.12 });
        tone(out, rate, {
          hz: hz * 2,
          amp: 0.2,
          decay: 0.2,
          attack: 0.012,
          from: 1.35,
          glide: 0.12,
        });
      },
    },
    /** A small soft bell: a combo landing. */
    bell: {
      pitched: true,
      length: 0.42,
      level: 0.09,
      render(out, rate, rand, hz) {
        tone(out, rate, { hz, amp: 1, decay: 0.5 * near(rand, 0.1), attack: 0.012 });
        tone(out, rate, { hz: hz * 2, amp: 0.22 * near(rand, 0.3), decay: 0.25, attack: 0.012 });
        tone(out, rate, { hz: hz * 3.01, amp: 0.07, decay: 0.14, attack: 0.012 });
      },
    },
    /** A brushed cymbal, far off: the crash that ends a fill. */
    shimmer: {
      length: 0.65,
      level: 0.028,
      render(out, rate, rand) {
        for (let i = 0; i < 14; i++) {
          const hz = 2400 * 2.6 ** rand();
          tone(out, rate, {
            hz,
            amp: 0.3 + rand() * 0.3,
            decay: 0.35 + rand() * 0.35,
            attack: 0.03,
          });
        }
        breath(out, rate, rand, 6000, 2);
      },
    },
    /** A bow held at full draw, for as long as the button is down. */
    draw: {
      pitched: true,
      length: 3.2,
      level: 0.028,
      render(out, rate, rand, hz) {
        const sway = 5 * near(rand, 0.15);
        for (let i = 0; i < out.length; i++) {
          const t = i / rate;
          const swell = Math.min(1, t / 0.3) * (1 + 0.12 * Math.sin(TAU * sway * t));
          out[i] = swell * (Math.sin(TAU * hz * t) + 0.25 * Math.sin(TAU * hz * 2 * t));
        }
      },
    },
  }),
);

/** One take of a voice: its peak is its level, and it ends on silence. */
export function render(name: string, rate: number, take: number, hz = 440) {
  const instrument = INSTRUMENTS.get(name)!;
  const out = new Float32Array(Math.ceil(instrument.length * rate));
  let seed = 2_166_136_261;
  for (const letter of `${name}/${take}`) {
    seed = Math.imul(seed ^ letter.charCodeAt(0), 16_777_619);
  }
  instrument.render(out, rate, random(seed), hz);
  const tail = Math.floor(FADE * rate);
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const left = out.length - 1 - i;
    if (left < tail) {
      out[i] *= left / tail;
    }
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const gain = peak ? instrument.level / peak : 0;
  for (let i = 0; i < out.length; i++) {
    out[i] *= gain;
  }
  return out;
}
