import { expect, test } from "vite-plus/test";
import { PEOPLE } from "../economy/cronies.ts";
import { createGame, hire } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { works } from "../mechanics/works/model.ts";
import { perkOf } from "./lineup.ts";

test("a silhouette says what that person does once hired, whatever became of them last time", () => {
  for (const { id, opens } of PEOPLE) {
    const before: GameState = {
      ...works.put(createGame(), { done: ["shore-haven"] }),
      era: opens,
      cash: 1e12,
      cronies: { [id]: { served: 40, earned: 9, raises: 3, away: 0 } },
      gone: [{ id, how: "fired" }],
    };
    const after = hire(before, id);
    expect(perkOf(before, id), id).toBe(perkOf(after!, id));
  }
});
