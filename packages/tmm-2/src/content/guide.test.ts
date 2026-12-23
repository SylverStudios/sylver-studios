import { expect, test } from "vite-plus/test";
import { createGame, member } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { bankruptcy } from "../mechanics/bankruptcy/model.ts";
import { nudge } from "./guide.ts";

const at = (patch: Partial<GameState>, upgradable = false): string | undefined =>
  nudge({ ...createGame(), ...patch }, upgradable)?.at;
const { properties } = createGame();
const housed = { ...properties, tenement: { ...properties.tenement, owned: 1 } };
const fred = { "fred-trump": member(createGame(), "fred-trump") };

test("a new player is always pointed at the next thing he can do", () => {
  expect(at({})).toBe("him");
  expect(at({ clicks: 10, cash: 0.1 })).toBe("him");
  expect(at({ clicks: 50, cash: 0.5 })).toBe("tenement");
  expect(at({ clicks: 60, cash: 1, properties: housed })).toBe("fred");
  expect(at({ clicks: 60, cash: 2, properties: housed, cabinet: fred })).toBe("mint");
  const minted = { clicks: 60, cash: 5, mintTier: 1, properties: housed, cabinet: fred };
  expect(at(minted, true)).toBe("upgrades");
  expect(at({ ...minted, cash: 1e6 })).toBe("signature");
});

test("a finger is told once that it can hold a button to ask", () => {
  const state = {
    ...createGame(),
    clicks: 60,
    cash: 1,
    mintTier: 1,
    properties: housed,
    cabinet: fred,
  };
  expect(nudge(state, false, "TAP")?.says).toBe("HOLD TO ASK");
  expect(nudge(state, false, "TAP", true)).toBeNull();
  expect(nudge(state, false, "CLICK")).toBeNull();
});

test("nobody is told anything twice, or after the first era of the first run", () => {
  const state = { ...createGame(), clicks: 60, cash: 0, properties: housed, cabinet: fred };
  expect(nudge(state, false)).toBeNull();
  expect(at({ era: "casinos" })).toBeUndefined();
  expect(nudge(bankruptcy.put(createGame(), { filings: 1 }), false)).toBeNull();
});
