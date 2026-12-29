import { expect, test } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { around, PEOPLE, person } from "../economy/cronies.ts";
import {
  boost,
  createGame,
  cronyOf,
  estate,
  isBurst,
  raise,
  strengthOf,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { pitch, TIPS } from "./tips.ts";

const base: GameState = {
  ...createGame(),
  era: "casinos",
  mintTier: 4,
  properties: { ...estate(), tenement: { owned: 10, revenue: 55.5, upgrades: 0 } },
};
const office = (id: string, served = 0, from = base): GameState => ({
  ...from,
  cronies: { [id]: { ...cronyOf(from, id), served } },
  working: [id],
});

test("the row says what somebody brings, what firing them pays and what comes of waiting", () => {
  const stay = person("roy-cohn").shelfLife;
  expect(TIPS.job(office("roy-cohn"), "roy-cohn").body).toContain("Income +50%: $0.15 a second");
  expect(TIPS.loyalty(office("roy-cohn", stay + 10), "roy-cohn").body).toContain(
    "In 0:20 he flips",
  );
  expect(TIPS.fire(office("roy-cohn"), "roy-cohn").body).toContain("4 times as much");
  const away = { ...office("roy-cohn"), working: [] };
  away.cronies = { "roy-cohn": { ...cronyOf(away, "roy-cohn"), away: 12 } };
  expect(TIPS.hire(away, "roy-cohn").body).toContain("in 0:12");
});

test("the printed percent is exactly what somebody does, and every raise moves it", () => {
  for (const def of PEOPLE.filter(({ job }) => job.kind !== "withdraw" && !isBurst(job))) {
    for (const served of [0, 0.55, 0.95].map((share) => share * Math.min(1e6, def.shelfLife))) {
      let state = { ...office(def.id, served, { ...base, era: def.opens }), cash: 1e12 };
      let last = 0;
      for (let next: GameState | null = state; next; next = raise(state, def.id)) {
        state = { ...next, cash: 1e12 };
        const now = boost(state, def);
        const [, figure] = / [+-]([\d,]+)%/.exec(pitch(def, now))!;
        const printed = Number(figure!.replace(",", ""));
        const exact = def.job.kind === "cuts" ? 1 - 1 / now : now - 1;
        expect(printed, def.id).toBeCloseTo(exact * 100, 9);
        expect(printed, def.id).toBeGreaterThan(last);
        last = printed;
      }
    }
  }
  const mooch = person("anthony-scaramucci");
  expect([0, 1, 2, 3, 4, 5].map((raises) => pitch(mooch, strengthOf(mooch, raises)))).toEqual([
    "Clicks pay X11",
    "Clicks pay X16",
    "Clicks pay X19",
    "Clicks pay X20",
    "Clicks pay X21",
    "Clicks pay X22",
  ]);
});

test("everybody has something to say in every era, whatever they are doing", () => {
  const { crony, job, loyalty, fire, hire } = TIPS;
  for (const { id: now } of ERAS) {
    for (const def of around(now)) {
      const { id } = def;
      const from = { ...base, era: now };
      const stay = Math.min(1e6, def.shelfLife);
      const unpaid = office(id, stay, from);
      unpaid.cronies = { [id]: { ...cronyOf(unpaid, id), unpaid: 9 } };
      const working = [office(id, 0, from), office(id, stay, from)];
      if (def.exit === "stiffed") {
        working.push(unpaid);
      }
      const said = [
        ...working.flatMap((state) =>
          [crony, job, loyalty, fire, hire].map((tip) => tip(state, id)),
        ),
        hire(from, id),
      ];
      for (const { title, body } of said) {
        expect(`${title} ${body}`, id).not.toMatch(/undefined|NaN|Infinity|\$-|--/);
        expect(body.length, body).toBeLessThan(290);
      }
    }
  }
});

test("everything they really did carries a source", () => {
  for (const { deeds = [] } of PEOPLE) {
    for (const { source } of deeds) {
      expect(source).toMatch(/^https:/);
    }
  }
});
