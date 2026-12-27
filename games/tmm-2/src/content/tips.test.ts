import { expect, test } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { around, PEOPLE, person, stayOf } from "../economy/cronies.ts";
import { createGame, estate } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { TIPS } from "./tips.ts";

const base: GameState = {
  ...createGame(),
  era: "casinos",
  mintTier: 4,
  properties: { ...estate(), tenement: { owned: 10, revenue: 55.5, upgrades: 0 } },
};
const office = (id: string, served = 0, from = base): GameState => ({
  ...from,
  cronies: { [id]: { served } },
  working: [id],
});

test("a crony says what he brings, when to fire him and how he really left", () => {
  const stay = stayOf(person("roy-cohn"), "casinos");
  expect(TIPS.crony(office("roy-cohn"), "roy-cohn").body).toContain("Income X2: $0.30 a second");
  const warning = TIPS.crony(office("roy-cohn", stay + 10), "roy-cohn").body;
  expect(warning).toContain("in 0:20 he walks out and you get nothing");
  const gone = { ...base, gone: [{ id: "roy-cohn", how: "left" as const }] };
  expect(TIPS.crony(gone, "roy-cohn").body).toMatch(/walked out .*HOW HE REALLY LEFT/s);
  const early = TIPS.crony({ ...gone, era: "trust-fund-kid" }, "roy-cohn").body;
  expect(early).toContain("He will be back later in your life.");
});

test("everybody has something to say in every era, whatever they are doing", () => {
  for (const { id: now } of ERAS) {
    for (const def of around(now)) {
      const { id } = def;
      const from = { ...base, era: now };
      for (const state of [
        from,
        office(id, 0, from),
        office(id, Math.min(1e6, stayOf(def, now)), from),
        { ...from, gone: [{ id, how: "fired" as const }] },
      ]) {
        const { title, body } = TIPS.crony(state, id);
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
