import type { EraId } from "../economy/eras.ts";
import { ERAS } from "../economy/eras.ts";
import { MOMENTS } from "../away/spoken.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import { PROPERTY_LINES, VOICE_LINES } from "./lines.ts";

/** What gives way to what, quietest first. A line only cuts off one that matters less. */
const RANKS = ["bark", "remark", "moment", "showpiece"] as const;
export type Rank = (typeof RANKS)[number];
/** Worth hearing late. Anything less is stale by the time it has been fetched. */
const WAITS: ReadonlySet<Rank> = new Set(["moment", "showpiece"]);

export interface Lines {
  /** Names of recordings in public/audio/voice, which the sources files there account for. */
  clips: ReadonlyArray<string>;
  /** More for the same moment. Each era's join the pool when it opens, and stay. */
  eras?: Readonly<Partial<Record<EraId, ReadonlyArray<string>>>>;
  /** The era it can first happen in, so nothing is fetched for it before. From the start, unless given. */
  from?: EraId;
  /** It is all over with that era too, so nothing is fetched for it afterward. */
  only?: boolean;
  /** How long he must have been silent before this is worth saying. */
  quietMs: number;
  /** How often he bothers. Always, unless given. */
  chance?: number;
  /** Goes through the list from the top rather than in any order. */
  inOrder?: boolean;
  /** A remark, unless given. A bark is chatter, and he rests between bouts of it. */
  rank?: Rank;
  /** Not worth hearing late, whatever its rank: it is dropped if the recording is not there. */
  prompt?: boolean;
}

/** Moments the game itself knows, and any that a mechanic brings, as "<mechanic>/<moment>". */
export type VoiceMoment = keyof typeof VOICE_LINES | `${string}/${string}`;

export const ALL_LINES: ReadonlyMap<string, Lines> = new Map<string, Lines>([
  ...Object.entries(VOICE_LINES),
  ...PROPERTY_LINES,
  ...Object.entries(MOMENTS),
  ...MECHANIC_ASSETS.flatMap(({ voice }) => Object.entries(voice ?? {})),
]);

const everything = ({ clips, eras = {} }: Lines): ReadonlyArray<string> => [
  ...clips,
  ...Object.values(eras).flat(),
];

export const VOICE_CLIPS: ReadonlySet<string> = new Set(
  [...ALL_LINES.values()].flatMap(everything),
);

/** Everything he might say for a moment once an era has opened. */
export function poolOf({ clips, eras = {} }: Lines, era: EraId): ReadonlyArray<string> {
  const reached = ERAS.slice(0, ERAS.findIndex(({ id }) => id === era) + 1);
  return [...clips, ...reached.flatMap(({ id }) => eras[id] ?? [])];
}

/** This many lines inside the window, and he keeps his chatter to himself until it has passed. */
export const CHATTER = { lines: 4, withinMs: 75_000 };

export interface Situation {
  now: number;
  era: EraId;
  /** What he is in the middle of saying. */
  talking: Rank | null;
  /** Whether a recording has arrived. A big moment is worth waiting for one that has not. */
  ready?: (clip: string) => boolean;
  /** What he has already said about whoever this is about. He says something else, if there is anything else. */
  not?: string;
}

export interface Utterance {
  clip: string;
  rank: Rank;
  prompt?: boolean;
}

/** Decides whether he speaks, so that he punctuates the game instead of narrating it. */
export class Voice {
  private readonly random: () => number;
  /** What has been said for each moment since its pool was last full. */
  private readonly spent = new Map<string, Set<string>>();
  /** When each clip was last heard, for any moment, as a count of lines. */
  private readonly heard = new Map<string, number>();
  private recent: Array<number> = [];
  private lines = 0;
  private quietSince = -Infinity;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** What to say now, or null to hold his tongue. */
  pick(
    moment: string,
    { now, era, talking, ready = () => true, not }: Situation,
  ): Utterance | null {
    const lines = ALL_LINES.get(moment);
    if (!lines) {
      throw new Error(`Nothing to say for ${moment}`);
    }
    const { quietMs, chance = 1, inOrder = false, rank = "remark", prompt = false } = lines;
    if (talking && RANKS.indexOf(rank) <= RANKS.indexOf(talking)) {
      return null;
    }
    if (now - this.quietSince < quietMs || (rank === "bark" && this.chattering(now))) {
      return null;
    }
    if (this.random() >= chance) {
      return null;
    }
    const pool = poolOf(lines, era);
    const waits = WAITS.has(rank) && !prompt && !pool.some(ready);
    const clip = this.next(moment, pool, inOrder, waits ? () => true : ready, not);
    if (clip === null) {
      return null;
    }
    this.lines += 1;
    this.heard.set(clip, this.lines);
    this.recent.push(now);
    return { clip, rank, prompt };
  }

  finished(now: number): void {
    this.quietSince = now;
  }

  private chattering(now: number): boolean {
    this.recent = this.recent.filter((at) => now - at < CHATTER.withinMs);
    return this.recent.length >= CHATTER.lines;
  }

  /**
   * Nothing comes round again until the whole pool has been said, and what another moment has used
   * goes last. Nothing is said twice running, unless there is nothing else.
   */
  private next(
    moment: string,
    pool: ReadonlyArray<string>,
    inOrder: boolean,
    ready: (clip: string) => boolean,
    not?: string,
  ): string | null {
    let spent = this.spent.get(moment) ?? new Set<string>();
    if (pool.every((clip) => spent.has(clip))) {
      spent = new Set();
    }
    const last = (clip: string): number => this.heard.get(clip) ?? 0;
    const here = pool.filter(ready);
    const others = here.filter(
      (clip) => clip !== not && (last(clip) === 0 || last(clip) < this.lines),
    );
    const can = inOrder || others.length === 0 ? here : others;
    const unsaid = can.filter((clip) => !spent.has(clip));
    const left = unsaid.length === 0 && here.some((clip) => !spent.has(clip)) ? can : unsaid;
    const freshest = Math.min(...left.map(last));
    const choices = inOrder ? left : left.filter((clip) => last(clip) === freshest);
    const clip = choices[inOrder ? 0 : Math.floor(this.random() * choices.length)];
    if (clip === undefined) {
      return null;
    }
    this.spent.set(moment, spent.add(clip));
    return clip;
  }
}
