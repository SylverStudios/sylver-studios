import { CORTEX_AIM } from "./aim.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { CORTEX_STAGE } from "./stage.ts";

/**
 * Puts the Cortex back on its pre-ladder feed for a replay recorded there: no staged debuts or card
 * rules, its old gates, gains, growth scale and cut-off band. Returns the undo.
 */
export function pinPreLadder(): () => void {
  const stage = { ...CORTEX_STAGE };
  const director = CORTEX_STAGE.director;
  const pace = CORTEX_STAGE.feedPace;
  const gates = [CORTEX_SPECIES.glia, CORTEX_SPECIES.microglia, CORTEX_SPECIES.interneuron].map(
    (d) => [d, d.minProgress] as const,
  );
  const interceptTo = CORTEX_AIM.interceptTo;
  Object.assign(CORTEX_STAGE, {
    debuts: undefined,
    feedGrowthScale: 0.64,
    feedPace: pace && { ...pace, gains: [0.535, 0.58, 0.94, 1.155, 0.425] },
    director: director && {
      ...director,
      cardGap: undefined,
      cardHold: undefined,
      cardDraft: undefined,
      firstSchool: undefined,
      nativeRecycle: null,
    },
  });
  CORTEX_SPECIES.glia.minProgress = undefined;
  CORTEX_SPECIES.microglia.minProgress = 0.16;
  CORTEX_SPECIES.interneuron.minProgress = 0.3;
  Object.assign(CORTEX_AIM, { interceptTo: 32.5 });
  return () => {
    Object.assign(CORTEX_STAGE, stage);
    for (const [d, g] of gates) {
      d.minProgress = g;
    }
    Object.assign(CORTEX_AIM, { interceptTo });
  };
}
