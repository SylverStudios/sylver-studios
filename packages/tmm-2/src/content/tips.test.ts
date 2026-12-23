import { expect, test } from "vite-plus/test";
import { PROPERTIES } from "../economy/balance.ts";
import { PEOPLE, person } from "../economy/cabinet.ts";
import { createGame, estate } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { TIPS } from "./tips.ts";

const office = (id: string, served = 0): GameState => ({
  ...createGame(),
  cash: 1000,
  mintTier: 4,
  cabinet: { [id]: { level: 2, earned: 400, served, away: 0 } },
  seats: [id, null],
  properties: { ...estate(), tenement: { owned: 10, revenue: 55.5, upgrades: 0 } },
});

test("a rent multiplier says what it does and what it is worth now", () => {
  const { title, body } = TIPS.perk(office("roy-cohn"), "roy-cohn");
  expect(title).toBe("Rent X3");
  expect(body).toContain("multiplied by 3 while Roy is here");
  expect(body).toContain("$0.60 a second more");
});

test("the loyalty tip says when to fire, and the turned one what waiting costs", () => {
  expect(TIPS.loyalty(office("roy-cohn", 100), "roy-cohn").body).toContain("In 0:50 he turns");
  const turned = office("roy-cohn", person("roy-cohn").shelfLife + 10);
  expect(TIPS.loyalty(turned, "roy-cohn").body).toContain("In 0:20 he flips on you and takes $400");
  expect(TIPS.payout(turned, "roy-cohn").title).toBe("FIRE him FOR $400");
  expect(TIPS.payout(office("roy-cohn"), "roy-cohn").title).toBe("FIRE him FOR $100");
});

test("an upgrade's tip gives the whole year", () => {
  for (const { id } of Object.values(PROPERTIES)) {
    expect(TIPS.upgrade(office("roy-cohn"), id).title, id).toMatch(/, \d{4}$/);
  }
});

test("every person has something to say about every label, loyal or not", () => {
  for (const { id, shelfLife } of PEOPLE) {
    for (const state of [
      office(id),
      office(id, shelfLife),
      { ...office(id), seats: [null, null] },
    ]) {
      for (const tip of [TIPS.perk, TIPS.level, TIPS.loyalty, TIPS.payout, TIPS.fire, TIPS.hire]) {
        const { title, body } = tip(state, id);
        expect(`${title} ${body}`, id).not.toMatch(/undefined|NaN|Infinity|\$-|--/);
        expect(body.length, body).toBeLessThan(230);
      }
    }
  }
});

test("the Cabinet's real events all carry a source", () => {
  for (const { sources, deeds = [] } of PEOPLE) {
    for (const source of [...sources, ...deeds.map((deed) => deed.source)]) {
      expect(source).toMatch(/^https:/);
    }
    expect(sources.length).toBeGreaterThan(0);
  }
});
