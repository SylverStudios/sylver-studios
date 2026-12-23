import { expect, test } from "vite-plus/test";
import {
  buyProperty,
  click,
  createGame,
  fire,
  hire,
  restart,
  upgradeMint,
} from "../../economy/economy.ts";
import { statistics } from "./model.ts";

test("counts everything he does, across runs", () => {
  let state = click(click({ ...createGame(), cash: 1000 }));
  state = upgradeMint(state)!;
  state = buyProperty(state, "tenement")!;
  state = fire(hire(state, "fred-trump")!, "fred-trump")!;
  const counted = { clicks: 2, minted: 1, bought: 1, hired: 1, fired: 1, flipped: 0 };
  expect(statistics.of(state)).toEqual(counted);
  expect(statistics.of(click(restart(state)))).toEqual({ ...counted, clicks: 3 });
});
