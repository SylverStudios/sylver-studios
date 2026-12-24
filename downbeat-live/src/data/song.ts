import type { BarType, BossId, Form, Partner } from "../contract.ts";

/** What happens on the 1 after a phrase. */
export interface Ending {
  /** Pips of the crash; 0 is a rest. */
  size: number;
  /** The healer's dome is up for the last two bars and stops it. */
  dome: boolean;
}
export interface Plan extends Ending {
  /** Each teammate's four bars. */
  types: Record<Partner, Array<BarType>>;
}

/**
 * One word per phrase that has an ending: the pips of its crash, "d" for a dome, "0" for a rest. The first
 * crash is small so the stacks are learned early. The first three always land, so a tank who never defends
 * falls before the boss can run out of health.
 */
const ENDINGS: Record<BossId, Record<Form, Array<string>>> = {
  gate: {
    24: [
      "1 2 2 d3 2",
      "1 2 3 2 d3",
      "1 3 2 d2 3",
      "1 2 2 0 3",
      "1 2 3 d2 2",
      "1 2 2 3 d2",
      "1 3 2 0 2",
      "1 2 3 d3 2",
    ],
    12: ["2 3", "3 2", "2 3", "3 3"],
  },
  moth: {
    24: [
      "1 3 2 d2 3",
      "1 2 2 0 3",
      "1 2 3 d3 2",
      "1 3 2 2 d3",
      "1 2 2 d3 3",
      "1 2 3 0 2",
      "1 3 2 3 d2",
      "1 2 2 d2 3",
    ],
    12: ["2 3", "3 2", "2 3", "3 3"],
  },
};

/** Which bars the archer supports, by phrase. */
const SUPPORT = [[1], [2], [0, 2], [1, 3], [2], [1, 2]];

const parse = (word: string): Ending => ({
  size: Number(word.replace("d", "")),
  dome: word.startsWith("d"),
});

function types({ dome }: Ending, phrase: number, last: boolean): Plan["types"] {
  const supported = SUPPORT[phrase % SUPPORT.length];
  const archer = [0, 1, 2, 3].map((bar): BarType =>
    last && bar === 3 ? "solo" : supported.includes(bar) ? "support" : "offence",
  );
  const healer = [0, 1, 2, 3].map((bar): BarType => {
    if (last && bar === 3) {
      return "solo";
    }
    // The bar after a crash is where the healer mends.
    return dome && bar >= 2 ? "support" : bar === 0 && phrase > 0 ? "heal" : "offence";
  });
  return { archer, healer };
}

export interface SongPick {
  boss: BossId;
  form: Form;
  roll: number;
}

/** The last phrase ends on the song's last 1, where the boss falls or the party does. */
export function planSong({ boss, form, roll }: SongPick): Array<Plan> {
  const songs = ENDINGS[boss][form];
  const endings = songs[Math.floor(roll * songs.length)].split(" ").map(parse);
  return [...endings, { size: 0, dome: false }].map((ending, i) => ({
    ...ending,
    types: types(ending, i, i === endings.length),
  }));
}

const plan = (word: string, phrase: number): Plan => ({
  ...parse(word),
  types: types(parse(word), phrase, false),
});

/** Practice walks through every case in turn, for ever. */
export const DRILL: Array<Plan> = ["1", "2", "d2", "3"].map(plan);

/** The first minute: the same phrase again and again, so the next crash is never far away. */
export const LESSON: Array<Plan> = [plan("1", 0)];
