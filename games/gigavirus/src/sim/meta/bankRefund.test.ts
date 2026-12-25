import { describe, expect, it } from "vite-plus/test";
import { parseSave, serializeSave } from "../save.ts";
import { refundV2Bank } from "./bankRefund.ts";
import { GENES, totalGeneCost } from "./genes.ts";
import { RJ_SERVER_LATEST, RJ_SERVER_OTHER_INSTALL } from "./rjSaves.fixture.ts";

function v2(meta: { dna: number; genes: Record<string, number> }): string {
  return JSON.stringify({ version: 2, settings: {}, stats: { runs: 4, deaths: 4 }, meta });
}

describe("gene bank v3 refund", () => {
  it("refunds RJ's server-held save once: Splicer at cost, Quick Twitch and Reroll at the price drop", () => {
    const save = parseSave(RJ_SERVER_LATEST);
    expect(save.version).toBe(3);
    expect(save.meta.genes).toEqual({ quick: 1, reroll: 1 });
    expect(save.meta.dna).toBe(6 + 35 + (40 - 25) + (30 - 15));
    expect(save.stats).toMatchObject({ runs: 7, deaths: 6, dnaEarned: 111 });
    const again = parseSave(serializeSave(save));
    expect(again.meta.dna).toBe(save.meta.dna);
    expect(again.meta.genes).toEqual(save.meta.genes);
    expect(serializeSave(again)).toBe(serializeSave(save));
  });

  it("refunds RJ's other install the same way, without touching the rest of the save", () => {
    const before = JSON.parse(RJ_SERVER_OTHER_INSTALL);
    const save = parseSave(RJ_SERVER_OTHER_INSTALL);
    expect(save.meta.genes).toEqual({ quick: 1 });
    expect(save.meta.dna).toBe(8 + 35 + 15);
    expect(save.meta.feats).toEqual(before.meta.feats);
    expect(save.meta.records).toHaveLength(before.meta.records.length);
    expect(save.meta.strains).toEqual(["classic", "phage"]);
  });

  it("keeps the unspent balance on the shape in the brief: Splicer 1, Quick Twitch 1, 33 DNA", () => {
    const save = parseSave(v2({ dna: 33, genes: { splicer: 1, quick: 1 } }));
    expect(save.meta).toMatchObject({ dna: 33 + 35 + 15, genes: { quick: 1 } });
  });

  it("turns Reinforced Capsid into Membrane 1 and refunds the 160 difference", () => {
    const save = parseSave(v2({ dna: 0, genes: { reinforced: 1 } }));
    expect(save.meta.genes).toEqual({ membrane: 1 });
    expect(save.meta.dna).toBe(160);
  });

  it("refunds removed levels at their old price and kept levels by the drop, never charging more", () => {
    const old = {
      reinforced: 1,
      medium: 5,
      quick: 3,
      headstart: 3,
      reroll: 3,
      banish: 2,
      wider: 1,
      primed: 1,
      splicer: 5,
    };
    const out = refundV2Bank(old);
    expect(out.genes).toEqual({
      membrane: 1,
      medium: 3,
      quick: 3,
      headstart: 3,
      reroll: 2,
      banish: 2,
      wider: 1,
      primed: 1,
    });
    const paid = 2530;
    const keptAtNewPrices =
      20 + (20 + 40 + 70) + (25 + 45 + 80) + (25 + 50 + 90) + (15 + 30) + (30 + 60) + 150 + 50;
    expect(out.refund).toBe(paid - keptAtNewPrices);
    expect(refundV2Bank({ medium: 1 })).toEqual({ genes: { medium: 1 }, refund: 5 });
    expect(refundV2Bank({ medium: 4 })).toEqual({
      genes: { medium: 3 },
      refund: 25 - 20 + 5 + 0 + 100,
    });
  });

  it("never runs twice and leaves fresh or already-moved saves alone", () => {
    const moved = parseSave(v2({ dna: 10, genes: { splicer: 2 } }));
    expect(moved.meta).toMatchObject({ dna: 10 + 35 + 60, genes: {} });
    for (let i = 0; i < 3; i++) {
      expect(parseSave(serializeSave(moved)).meta.dna).toBe(105);
    }
    const v3 = JSON.stringify({
      version: 3,
      meta: { dna: 12, genes: { membrane: 1, agility: 2 } },
    });
    expect(parseSave(v3).meta).toMatchObject({ dna: 12, genes: { membrane: 1, agility: 2 } });
    expect(parseSave(null).meta).toMatchObject({ dna: 0, genes: {} });
  });

  it("migrates a legacy save with no version through every step", () => {
    const legacy = JSON.stringify({
      stats: { bossesDevoured: 1 },
      meta: { dna: 4, genes: { reroll: 1 } },
    });
    const save = parseSave(legacy);
    expect(save.version).toBe(3);
    expect(save.meta).toMatchObject({ dna: 19, genes: { reroll: 1 } });
    expect(save.meta.strains).toContain("phage");
  });

  it("prices the new bank at 1,050 DNA in total", () => {
    expect(totalGeneCost()).toBe(1050);
    expect(GENES.map((g) => g.id)).not.toContain("splicer");
  });
});
