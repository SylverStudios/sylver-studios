import { expect, it } from "vite-plus/test";
import "./set.ts";
import { advance, rates } from "../economy/economy.ts";
import old from "../economy/old-saves/away-v3.json";
import { deserialize } from "../economy/save.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { runOf, works } from "./model.ts";
import { thingOf } from "./facts.ts";

it("plays on from a save made when visitors were still called events", () => {
  const { state } = deserialize(JSON.stringify(old))!;
  expect(visitors.of(state)).toEqual(old.state.mechanics.events);
  expect(state.effects.map(({ id }) => id)).toEqual(["visitors-sixty-eight"]);
  expect(advance(state, 10).cash).toBeGreaterThan(state.cash);
  expect(rates(state).perSecond).toBeGreaterThan(0);
});

it("counts whatever was being built in version 0.4.1 as finished", () => {
  const { state } = old;
  const jobs = {
    golf: { thing: "ferry-point", left: 9 },
    "the-brand": { thing: "trump-steaks", left: 4 },
    "real-money": { thing: "chicago", left: 4 },
    finale: { thing: "escalator", left: 20 },
  };
  const mechanics = { ...state.mechanics, works: { done: [], stops: { golf: 5 }, jobs } };
  const back = deserialize(JSON.stringify({ ...old, state: { ...state, mechanics } }))!.state;
  const { done, waiting, ending } = works.of(back);
  expect(done).toEqual(["ferry-point", "trump-steaks", "chicago", "escalator"]);
  expect(waiting).toEqual(["chicago"]);
  expect(runOf(back, thingOf("trump-steaks"))).toBe(1);
  expect(ending).toBeGreaterThan(0);
});
