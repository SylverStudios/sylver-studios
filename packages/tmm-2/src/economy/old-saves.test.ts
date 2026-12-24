import { describe, expect, it } from "vite-plus/test";
import { achievements } from "../mechanics/achievements/slot.ts";
import { statistics } from "../mechanics/statistics/model.ts";
import { crossing, press } from "../mechanics/visitors/model.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { advance, rates } from "./economy.ts";
import old from "./old-saves/usual-v3.json";
import { deserialize, SAVE_VERSION, serialize } from "./save.ts";

const load = () => deserialize(JSON.stringify(old))!.state;

/** Written by the game as it was on December 24, 2026, when visitors were still called events. */
describe("a save from before visitors had their name", () => {
  it("keeps whoever was crossing, and everything visitors remember", () => {
    const { mechanics, ...rest } = load();
    const { events, ...others } = old.state.mechanics;
    expect(mechanics).toEqual({ ...others, visitors: events });
    expect(rest).toEqual({ ...old.state, mechanics: undefined });
    expect(crossing(load())?.id).toBe("un-escalator");
  });

  it("keeps what was earned and counted", () => {
    expect(achievements.of(load()).earned).toEqual(old.state.mechanics.achievements.earned);
    expect(statistics.of(load())).toEqual(old.state.mechanics.statistics);
  });

  it("plays on, and is written as the new kind", () => {
    const caught = advance(press(load(), 0, 12)!, 4);
    expect(visitors.of(caught).caught["un-escalator"]).toBe(2);
    expect(caught.effects.map(({ id }) => id)).toContain("visitors-un-escalator");
    const written = serialize(caught, 0);
    expect(JSON.parse(written).version).toBe(SAVE_VERSION);
    expect(deserialize(written)!.state).toEqual(caught);
  });

  it("keeps a bonus that was still running", () => {
    const effect = { target: "all", multiplier: 6, secondsLeft: 5 };
    const save = (id: string) => ({ ...old.state, effects: [{ ...effect, id }] });
    const state = deserialize(JSON.stringify({ ...old, state: save("events-shark") }))!.state;
    expect(state.effects).toEqual([{ ...effect, id: "visitors-shark" }]);
    expect(rates(state).perClick / rates(load()).perClick).toBeCloseTo(6);
  });
});
