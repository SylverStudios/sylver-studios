import { TRANSITIONS } from "../../src/content/story.ts";
import { around, person } from "../../src/economy/cronies.ts";
import { isHere } from "../../src/economy/economy.ts";
import type { EraId } from "../../src/economy/eras.ts";
import type { GameState } from "../../src/economy/economy.ts";
import { momentOf } from "../../src/mechanics/reading/moments.ts";
import { reading } from "../../src/mechanics/reading/model.ts";
import { readingOf } from "../../src/mechanics/reading/readings.ts";
import { dilemmaOf, withYears } from "../../src/mechanics/works/dilemmas.ts";
import { onTheTable, works } from "../../src/mechanics/works/model.ts";
import { isThing, thingOf } from "../../src/mechanics/works/things.ts";
import type { Habits } from "../../src/playtest/player.ts";
import { upgradeFor } from "../../src/mechanics/works/upgrades.ts";

/** Words a minute: what adults read on average, silently and for pleasure or study (Brysbaert, 2019). */
const PACE = 238;

const wordsIn = (...texts: ReadonlyArray<string | undefined>): number =>
  texts.reduce((sum, text = "") => sum + text.split(/\s+/).filter(Boolean).length, 0);

/** Everything there is to read on the card that is up. A thing's own story is on the way to it. */
function onCard(state: GameState): number {
  const table = onTheTable(state);
  const card = table && dilemmaOf(table.thing);
  if (!table || !card) {
    return 0;
  }
  return table.outcome
    ? wordsIn(withYears(card, table.outcome.result), withYears(card, card.after), card.byline)
    : wordsIn(
        isThing(table.thing) ? thingOf(table.thing).text : "",
        card.heading,
        withYears(card, card.text),
        ...card.answers.map(({ says }) => withYears(card, says)),
      );
}

/** Somebody who reads whatever comes up: every moment with the story behind it, every card, every introduction and every curtain. `longer` is by how much there is more to read than today. */
export function readerOf(longer = 1): Required<Pick<Habits, "reader" | "readsCard">> {
  const seconds = (words: number): number => (words * longer * 60) / PACE;
  let told = 0;
  let upgraded = 0;
  let era: EraId = "trust-fund-kid";
  const met = new Set<string>();
  return {
    readsCard: (state) => seconds(onCard(state)),
    /** Seconds of reading that have come up since he last looked. */
    reader(state) {
      const now = reading.of(state);
      let words = 0;
      for (const item of now.news.filter(({ n }) => n > told)) {
        const moment = momentOf(state, item);
        const story = readingOf(item);
        words += wordsIn(moment?.name, moment?.words);
        words += wordsIn(
          story?.title,
          story?.note,
          ...(story?.parts ?? []).flatMap(({ head, text, by }) => [head, text, by]),
        );
      }
      told = now.told;
      for (const id of works.of(state).upgraded.slice(upgraded)) {
        const upgrade = upgradeFor(id);
        words += wordsIn(upgrade?.name, upgrade?.text);
      }
      upgraded = works.of(state).upgraded.length;
      for (const def of around(state.era).filter((each) => isHere(state, each))) {
        if (!met.has(def.id)) {
          met.add(def.id);
          words += wordsIn(def.name, person(def.id).intro?.text);
        }
      }
      if (state.era !== era && state.era !== "trust-fund-kid") {
        era = state.era;
        const { fact, post } = TRANSITIONS[state.era];
        words += wordsIn(fact.text, post?.quote, post?.where);
      }
      return seconds(words);
    },
  };
}
