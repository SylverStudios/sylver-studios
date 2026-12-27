/** How the training room's two buttons and its combos look in the shared lane and list. */
import { ownIcon, picture } from "./art.ts";
import { COMBOS, LINKS, STRIKES } from "./combos.ts";
import type { Button, Hero } from "./combos.ts";
import type { Pattern } from "./engine.ts";
import { angular, round } from "./groove/head.ts";
import type { Sign } from "./groove/head.ts";
import type { Entry } from "./groove/list.ts";

export const COLOUR: Record<Button, string> = { F: "#3cc7b2", J: "#f5b835" };
/** F is angular and teal, J is round and gold, as the main game's guard and attack are. */
const LOOKS = { F: angular(COLOUR.F), J: round(COLOUR.J) };

export const signsFor = (hero: Hero): Record<Button, Sign> => ({
  F: { look: LOOKS.F, icon: picture(hero, "F") },
  J: { look: LOOKS.J, icon: picture(hero, "J") },
});

const colourOf = (id: string) => COMBOS.find((combo) => combo.id === id)?.colour;

export const entryOf = (hero: Hero, { combo, length, notes }: Pattern): Entry => {
  const signs = signsFor(hero);
  const link = LINKS.find(({ to }) => to === combo.id);
  return {
    id: combo.id,
    name: combo.name,
    beats: length / 2,
    notes: notes.map((note) => ({
      ...signs[note.button],
      at: note.at / 2,
      until: note.until / 2,
      twice: note.damage.length > 1,
      sound: note.sound,
    })),
    mark: combo.crash ? ownIcon("cymbal") : undefined,
    gem: combo.colour,
    from: link ? colourOf(link.from) : undefined,
  };
};

/** The plain attack, listed with the combos though it is not one. */
export const strikeEntry = (hero: Hero): Array<Entry> => {
  const strike = STRIKES[hero];
  if (!strike) {
    return [];
  }
  const { J } = signsFor(hero);
  const notes = strike.J.split("").flatMap((step, tick) =>
    step === "x" ? [{ ...J, at: tick / 2, until: tick / 2, sound: strike.sound }] : [],
  );
  return [{ id: "strike", name: strike.name, beats: strike.J.length / 2, notes }];
};
