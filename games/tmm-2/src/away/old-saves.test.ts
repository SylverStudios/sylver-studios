import { expect, it } from "vite-plus/test";
import "./set.ts";
import { advance, rates } from "../economy/economy.ts";
import old from "../economy/old-saves/away-v3.json";
import { deserialize } from "../economy/save.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { works } from "./model.ts";

it("plays on from a save made when visitors were still called events", () => {
  const { state } = deserialize(JSON.stringify(old))!;
  expect(visitors.of(state)).toEqual(old.state.mechanics.events);
  expect(state.effects.map(({ id }) => id)).toEqual(["visitors-sixty-eight"]);
  expect(works.of(state).done).toEqual(old.state.mechanics.works.done);
  expect(advance(state, 10).cash).toBeGreaterThan(state.cash);
  expect(rates(state).perSecond).toBeGreaterThan(0);
});
