import { describe, expect, it } from "vite-plus/test";
import { parseSave, serializeSave } from "../save.ts";
import { refundV2Bank } from "./bankRefund.ts";
import { GENES, totalGeneCost } from "./genes.ts";

const RJ_SERVER_LATEST =
  '{"version":2,"settings":{"musicVolume":0.7,"sfxVolume":0.85,"shake":1,"haptics":true,"reducedFlashing":false,"lungeButton":"auto","touchSteer":"stick","liftTap":false},"stats":{"runs":7,"bestScore":18616,"totalEaten":1172,"bossesDevoured":1,"deaths":6,"bestFrenzy":111,"wins":0,"stagesCleared":1,"dnaEarned":111},"meta":{"dna":6,"onboardingDone":true,"dashed":true,"seenSpecies":["coccus","bacillus","vibrio","rotifer","needle","paramecium","spill","mote","amoeba","colony","daughter","nodule","pollen","pod","clot","redcell","lymphocyte","neutrophil","monocyte","bcell","antibody","macrophage","recruit","lysosome"],"eaten":{"coccus":347,"bacillus":311,"mote":32,"vibrio":125,"paramecium":63,"amoeba":28,"rotifer":4,"nodule":39,"daughter":2,"pod":2,"colony":1,"clot":30,"redcell":101,"lymphocyte":32,"neutrophil":32,"bcell":13,"monocyte":2,"lysosome":7,"recruit":1},"genes":{"splicer":1,"quick":1,"reroll":1},"strain":"classic","strains":["classic","phage"],"resistance":0,"resistanceMax":0,"feats":["frenzy_fiend","glutton","clinging_on","close_shave","stubborn"],"featBest":{"frenzy_fiend":111,"glutton":503,"close_shave":16,"pouncer":9,"clinging_on":1,"mutagenic":10,"untouchable":0,"killing_leap":0},"seenUnlocks":["strain:classic","strain:phage","mut:overdrive","mut:chain","mut:sense","mut:parasite","mut:dormant"],"records":[{"score":18616,"strain":"classic","resistance":0,"stages":1,"victory":false,"seed":1877223544,"dna":72},{"score":10480,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":94364385,"dna":22},{"score":3887,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":4133512764,"dna":8},{"score":605,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":2727937687,"dna":3},{"score":509,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":1155785059,"dna":3}]}}';

const RJ_SERVER_OTHER_INSTALL =
  '{"version":2,"settings":{"musicVolume":0.7,"sfxVolume":0.85,"shake":1,"haptics":true,"reducedFlashing":false,"lungeButton":"auto","touchSteer":"stick","liftTap":false},"stats":{"runs":3,"bestScore":18616,"totalEaten":715,"bossesDevoured":1,"deaths":3,"bestFrenzy":103,"wins":0,"stagesCleared":1,"dnaEarned":83},"meta":{"dna":8,"onboardingDone":true,"dashed":true,"seenSpecies":["coccus","bacillus","vibrio","rotifer","needle","paramecium","spill","mote","amoeba","colony","daughter","nodule","pollen","pod","clot","redcell","lymphocyte","neutrophil","monocyte","bcell","antibody","macrophage","recruit","lysosome"],"eaten":{"coccus":162,"bacillus":154,"mote":2,"vibrio":77,"paramecium":39,"amoeba":16,"rotifer":3,"nodule":39,"daughter":2,"pod":2,"colony":1,"clot":30,"redcell":101,"lymphocyte":32,"neutrophil":32,"bcell":13,"monocyte":2,"lysosome":7,"recruit":1},"genes":{"splicer":1,"quick":1},"strain":"classic","strains":["classic","phage"],"resistance":0,"resistanceMax":0,"feats":["frenzy_fiend","glutton","clinging_on","close_shave","stubborn"],"featBest":{"frenzy_fiend":103,"glutton":503,"close_shave":16,"pouncer":9,"clinging_on":1,"mutagenic":10,"untouchable":0,"killing_leap":0},"seenUnlocks":["strain:classic","strain:phage","mut:overdrive","mut:chain","mut:sense","mut:parasite","mut:dormant"],"records":[{"score":18616,"strain":"classic","resistance":0,"stages":1,"victory":false,"seed":1877223544,"dna":72},{"score":3887,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":4133512764,"dna":8},{"score":509,"strain":"classic","resistance":0,"stages":0,"victory":false,"seed":1155785059,"dna":3}]}}';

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
