import type { GameState } from "../economy/economy.ts";
import { era as eraOf } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { money, shortMoney } from "../economy/format.ts";
import { achievements } from "../mechanics/achievements/slot.ts";
import { posting } from "../mechanics/posting/slot.ts";
import { UNDRAWN, visitors } from "../mechanics/visitors/slot.ts";
import { asPlaytest } from "./playtest.ts";
import type { Session } from "../session.ts";
import { openBox } from "../ui/save-box.ts";
import { PLAYED } from "../mechanics/works/balance.ts";
import { works } from "../mechanics/works/model.ts";
import { HAND, run, SHREWD } from "./player.ts";
import { reading } from "../mechanics/reading/model.ts";

/** Any would do, but the same one always lands him with the same things. */
const SEED = 1;

/**
 * What somebody who plays well has when an era opens. The simulated player that the balance is tested with
 * plays everything before it, by the game's own rules, so this is never out of date. What belongs to whoever
 * is at the keyboard comes from his own game: his achievements, his best time and what he has learned. From
 * here on his luck is his own too.
 */
export function landingIn(era: EraId, own: GameState): GameState {
  const { state } = run(SHREWD, HAND, SEED, (now) => now.era === era);
  const { earned, unopened } = achievements.of(own);
  return [
    (each: GameState) => achievements.put(each, { ...achievements.initial, earned, unopened }),
    (each: GameState) => works.put(each, { seed: UNDRAWN, best: works.of(own).best }),
    (each: GameState) => visitors.put(each, { seed: UNDRAWN }),
    (each: GameState) => posting.put(each, { typed: 0, posts: 0, nightPosts: 0, left: 0 }),
    (each: GameState) => reading.put(each, { unread: [], held: reading.of(own).held }),
  ].reduce((now, change) => change(now), state);
}

const STYLE = `
  .save-box .eras { display: grid; grid-template-columns: 1fr 1fr; }
  .save-box .eras span { display: block; font-size: 13px; font-weight: normal; }
  .save-box .eras [aria-current] { background: #a8690f; color: #fff; }
  .save-box button:disabled { opacity: 0.5; cursor: default; }
  .save-box output { color: #8dff7a; }
`;

/** A box with every era there is to start, and the way back to his own game. */
export function openEras(
  session: Session,
  then: { chosen: (era: EraId) => void; jumped: () => void; returned: () => void },
): void {
  const { own, state } = session;
  const eras = PLAYED.map(({ id }) => {
    const { name, years } = eraOf(id);
    const here = id === state.era ? ' aria-current="true"' : "";
    return `<button data-era="${id}"${here}>${name}<span>${years}</span></button>`;
  });
  const waiting = own
    ? `Your own game is waiting in ${eraOf(own.era).name}, with ${own.cash < 1e6 ? money(own.cash) : shortMoney(own.cash)}.`
    : "Your own game waits for you here.";
  const box = openBox(
    "Playtest: switch eras",
    `<style>${STYLE}</style>
    <p>Start any era with what a good player would have. ${waiting} A playtest earns no best time and no achievements.</p>
    <div class="eras">${eras.join("")}</div>
    <output></output>
    <div>${own ? '<button data-do="back">Back to your game</button>' : ""}<button data-do="close">Close</button></div>`,
  );
  if (!box) {
    return;
  }
  const message = box.querySelector("output")!;
  const buttons = [...box.querySelectorAll("button")];
  const enable = (enabled: boolean): void =>
    buttons.forEach((button) => {
      button.disabled = !enabled;
    });
  const jump = (era: EraId): void => {
    if (session.tryOut(asPlaytest(landingIn(era, session.state)))) {
      box.close();
      then.jumped();
    } else {
      enable(true);
      message.textContent = "This browser would not keep your own game, so nothing has changed.";
    }
  };
  PLAYED.forEach(({ id }) =>
    box.querySelector(`[data-era=${id}]`)!.addEventListener("click", () => {
      then.chosen(id);
      enable(false);
      message.textContent = "Playing your way there...";
      // It takes a second or two, so the words have to be on the screen first.
      requestAnimationFrame(() => setTimeout(() => jump(id)));
    }),
  );
  box.querySelector("[data-do=close]")!.addEventListener("click", () => box.close());
  box.querySelector("[data-do=back]")?.addEventListener("click", () => {
    if (session.goBack()) {
      box.close();
      then.returned();
    }
  });
}
