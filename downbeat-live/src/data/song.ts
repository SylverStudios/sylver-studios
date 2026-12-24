import type { BossId, Form, Player } from "../contract.ts";

/** What happens on the 1 after a phrase: an open crash, a crash under the ward, or a rest. */
export type Ending = "crash" | "ward" | "rest";
export interface Plan {
  light: Player;
  ending: Ending;
}

/**
 * Endings to choose from. The first is always open, so the block is learned early. In a full song three of
 * the first four are open: that many end a tank who never guards, before the boss can run out of health.
 */
const ENDINGS: Record<BossId, Record<Form, Array<string>>> = {
  gate: {
    24: [
      "crash ward crash crash ward",
      "crash ward crash crash crash",
      "crash ward crash crash rest",
      "crash crash crash ward crash",
      "crash crash crash ward ward",
      "crash crash crash ward rest",
      "crash rest crash crash ward",
      "crash crash crash rest ward",
    ],
    12: ["crash crash", "crash crash", "crash crash", "crash ward", "ward crash"],
  },
  moth: {
    24: [
      "crash rest crash crash ward",
      "crash rest crash crash crash",
      "crash ward crash crash rest",
      "crash ward crash crash crash",
      "crash crash crash rest ward",
      "crash crash crash rest crash",
      "crash crash crash ward rest",
      "crash crash crash ward crash",
    ],
    12: ["crash crash", "crash crash", "crash crash", "crash ward", "ward crash"],
  },
};
const isEnding = (word: string): word is Ending => ["crash", "ward", "rest"].includes(word);

/** One phrase each: the last is always the tank's, so the light alternates back from there. */
export function lights(phrases: number): Array<Player> {
  const partners: Array<Player> = ["archer", "healer"];
  let turn = 0;
  return Array.from({ length: phrases }, (_, i) =>
    (phrases - 1 - i) % 2 ? partners[turn++ % 2] : "tank",
  );
}

export interface SongPick {
  boss: BossId;
  form: Form;
  roll: number;
  /** Only songs where the player's first light is under the ward, so a first fill is safe. */
  welcome: boolean;
}

/** The last ending is the song's last 1, where the boss falls or the party does. */
export function planSong({ boss, form, roll, welcome }: SongPick): Array<Plan> {
  const order = lights(ENDINGS[boss][form][0].split(" ").length + 1);
  const first = order.indexOf("tank");
  const songs = ENDINGS[boss][form]
    .map((song) => song.split(" ").filter(isEnding))
    .filter((endings) => !welcome || endings[first] === "ward");
  const endings = songs[Math.floor(roll * songs.length)];
  return order.map((light, i) => ({ light, ending: endings[i] ?? "crash" }));
}

/** Practice walks through every case in turn, for ever. */
export const DRILL: Array<Plan> = [
  { light: "archer", ending: "crash" },
  { light: "tank", ending: "ward" },
  { light: "healer", ending: "crash" },
  { light: "tank", ending: "crash" },
];

/** The first minute: the same phrase again and again, so the next crash is never far away. */
export const LESSON: Array<Plan> = [{ light: "tank", ending: "crash" }];
