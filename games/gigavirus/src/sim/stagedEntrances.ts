import { CORTEX_STAGE } from "./cortex/stage.ts";
import { CARD_WAIT, STAGED } from "./director.ts";
import { SPECIES } from "./species.ts";
import { stageById } from "./stages.ts";
import type { StageDef } from "./types.ts";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const DISH_RESIDENTS = {
  amoeba: 2,
  rotifer: 2,
  paramecium: 1,
  vibrio: 1,
  bacillus: 1,
  coccus: 1,
  mote: 1,
};

/** The Dish's gates, residents and card spacing as they were before SYL-78. Returns the undo. */
function pinDish(firsts: boolean): () => void {
  const dish = stageById("dish") as Mutable<StageDef>;
  const director = dish.director;
  const gates = (["bacillus", "vibrio", "paramecium", "amoeba", "rotifer"] as const).map(
    (id) => [SPECIES[id], SPECIES[id].minProgress] as const,
  );
  const firstsPin = {
    bacillus: { r: 10.5, ratio: 1.45 },
    vibrio: { r: 13, ratio: 1.6 },
    paramecium: { r: 17, ratio: 1.75 },
    amoeba: { r: 22, ratio: 1.9 },
    rotifer: { r: 31, ratio: 2.05 },
  };
  if (director) {
    const { debutGap: _gap, introGap: _intro, ...rest } = director;
    dish.director = {
      ...rest,
      residents: DISH_RESIDENTS,
      debutClear: true,
      firsts: firsts ? firstsPin : (director.firsts ?? null),
    };
  }
  SPECIES.bacillus.minProgress = undefined;
  SPECIES.vibrio.minProgress = undefined;
  SPECIES.paramecium.minProgress = 0.1;
  SPECIES.amoeba.minProgress = 0.25;
  SPECIES.rotifer.minProgress = 0.42;
  CARD_WAIT.on = false;
  return () => {
    CARD_WAIT.on = true;
    dish.director = director;
    for (const [d, g] of gates) {
      d.minProgress = g;
    }
  };
}

/** The Dish before its staging (STAGED off) with the gates and residents it had then, for a replay recorded there. Returns the undo. */
export function pinUnstagedDish(): () => void {
  const undo = pinDish(false);
  STAGED.on = false;
  return () => {
    STAGED.on = true;
    undo();
  };
}

/**
 * Puts the three stages back on the staged entrances they had before SYL-78 (the Dish's prepared
 * first examples, the Vein and Cortex sized-entrant ladders with their card rules) for a replay
 * recorded there. Returns the undo.
 */
export function pinStagedEntrances(): () => void {
  const vein = stageById("vein") as Mutable<StageDef>;
  const cortex = CORTEX_STAGE as Mutable<StageDef>;
  const saved = [vein, cortex].map((s) => [s, { ...s }] as const);
  const undoDish = pinDish(true);
  vein.debuts = {
    redcell: { ratio: 1.45, from: 11 },
    lymphocyte: { ratio: 1.6 },
    neutrophil: { ratio: 1.75 },
    bcell: { ratio: 1.9 },
    monocyte: { ratio: 2.05 },
  };
  cortex.debuts = {
    glia: { ratio: 1.45 },
    astrocyte: { ratio: 1.6 },
    microglia: { ratio: 1.75 },
    interneuron: { ratio: 1.9 },
  };
  cortex.director = cortex.director && {
    ...cortex.director,
    cardGap: 10,
    cardHold: 5,
    cardDraft: 2,
    firstSchool: 4,
  };
  return () => {
    for (const [s, was] of saved) {
      Object.assign(s, was);
      if (!("debuts" in was)) {
        delete s.debuts;
      }
    }
    undoDish();
  };
}
