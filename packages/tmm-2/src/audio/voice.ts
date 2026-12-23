import { MECHANIC_ASSETS } from "../mechanics/assets.ts";

export interface Lines {
  /** Names of recordings in public/audio/voice, which sources.json there accounts for. */
  clips: ReadonlyArray<string>;
  /** How long he must have been silent before this is worth saying. */
  quietMs: number;
  /** How often he bothers. Always, unless given. */
  chance?: number;
  /** Starts from the first clip every time rather than anywhere in the list. */
  inOrder?: boolean;
  /** Cuts off whatever he was saying. */
  interrupts?: boolean;
}

/** What Trump says and when. Every line is a real recording of him. */
export const VOICE_LINES = {
  inherit: { clips: ["small-loan"], quietMs: 0 },
  "welcome-back": { clips: ["do-you-miss-me"], quietMs: 0 },
  click: {
    clips: ["im-really-rich", "excuse-me-debate", "own-money", "hell-of-a-lot"],
    quietMs: 20_000,
    chance: 0.08,
  },
  frenzy: { clips: ["win-so-much", "tired-of-winning", "best-words"], quietMs: 10_000 },
  buy: { clips: ["big-ego", "beautiful-thing", "own-money"], quietMs: 14_000, chance: 0.35 },
  "cannot-afford": {
    clips: ["dont-have-the-money", "very-sad", "not-going-to-happen", "so-sad"],
    quietMs: 9000,
  },
  mint: {
    clips: ["tremendous-income", "massive-huge", "stable-genius", "i-beat-china"],
    quietMs: 1000,
    inOrder: true,
  },
  "tenement-milestone": {
    clips: ["building-like-this", "buildings-all-over", "largest-developer"],
    quietMs: 1000,
    inOrder: true,
  },
  hire: { clips: ["best-people", "unbelievable-job"], quietMs: 0, inOrder: true },
  father: {
    clips: ["love-my-father", "very-small-loan", "small-loan"],
    quietMs: 0,
    inOrder: true,
  },
  fire: {
    clips: ["youre-fired-rod", "youre-fired-dennis", "youre-fired-anand"],
    quietMs: 0,
    inOrder: true,
    interrupts: true,
  },
  "sound-check": { clips: ["im-really-rich"], quietMs: 0 },
  "good-riddance": { clips: ["hell-out-of-here", "showboat"], quietMs: 0, inOrder: true },
  "era-casinos": { clips: ["building-like-this"], quietMs: 0, interrupts: true },
  "era-apprentice": { clips: ["billions-in-debt"], quietMs: 0, interrupts: true },
  "era-first-term": { clips: ["wow-group-of-people"], quietMs: 0, interrupts: true },
  "era-exile": { clips: ["back-in-some-form"], quietMs: 0, interrupts: true },
  "era-second-term": { clips: ["golden-age"], quietMs: 0, interrupts: true },
  "era-golden-age": { clips: ["golden-age-rally"], quietMs: 0, interrupts: true },
  "farewell-dad": { clips: ["own-money"], quietMs: 0 },
  "farewell-self": { clips: ["smart-person"], quietMs: 0 },
  "farewell-her": { clips: ["wish-her-well"], quietMs: 0 },
  flipped: {
    clips: ["no-responsibility", "very-innocent-man", "its-a-hoax"],
    quietMs: 0,
    inOrder: true,
  },
} satisfies Record<string, Lines>;
/** Moments the game itself knows, and any that a mechanic brings, as "<mechanic>/<moment>". */
export type VoiceMoment = keyof typeof VOICE_LINES | `${string}/${string}`;

const ALL_LINES = new Map<string, Lines>([
  ...Object.entries(VOICE_LINES),
  ...MECHANIC_ASSETS.flatMap(({ voice }) => Object.entries(voice ?? {})),
]);

export const VOICE_CLIPS: ReadonlySet<string> = new Set(
  [...ALL_LINES.values()].flatMap(({ clips }) => clips),
);

/** Decides whether he speaks, so that he punctuates the game instead of narrating it. */
export class Voice {
  private readonly random: () => number;
  private readonly turns = new Map<VoiceMoment, number>();
  private quietSince = -Infinity;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** The clip to play now, or null to hold his tongue. */
  pick(moment: VoiceMoment, now: number, talking: boolean): string | null {
    const lines = ALL_LINES.get(moment);
    if (!lines) {
      throw new Error(`Nothing to say for ${moment}`);
    }
    const { clips, quietMs, chance = 1, inOrder, interrupts } = lines;
    if (talking && !interrupts) {
      return null;
    }
    if (now - this.quietSince < quietMs || this.random() >= chance) {
      return null;
    }
    const first = inOrder ? 0 : Math.floor(this.random() * clips.length);
    const turn = this.turns.get(moment) ?? first;
    this.turns.set(moment, turn + 1);
    return clips[turn % clips.length]!;
  }

  finished(now: number): void {
    this.quietSince = now;
  }
}
