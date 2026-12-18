import { describe, expect, it } from "vite-plus/test";
import { BODY_PARTS, LOD_DIAMETER, partFrame, partsAtLod } from "./bodyPartRules.ts";
import type { PartState } from "./bodyPartRules.ts";

const rest = { snap: 0, launched: 0, fired: 0 };

function state(stacks: Record<string, number>, more: Partial<PartState> = {}): PartState {
  return {
    stacks: new Map(Object.entries(stacks)),
    bigPrimed: false,
    pulling: false,
    frenzy: 0,
    ...more,
  };
}

describe("body-part overlays", () => {
  it("draws nothing for a card not held and a frame per rank for one that is", () => {
    for (const id of BODY_PARTS) {
      expect(partFrame(id, state({}), rest), id).toBe(-1);
    }
    expect(partFrame("enzymes", state({ enzymes: 3 }), rest)).toBe(2);
    expect(partFrame("receptor", state({ receptor: 2 }), rest)).toBe(1);
    expect(partFrame("chemotaxis", state({ chemotaxis: 3 }), rest)).toBe(1);
    expect(partFrame("chemotaxis", state({ chemotaxis: 5 }), rest)).toBe(2);
  });

  it("shows the live states: Big Game primed then snap, Chain launched, Singularity pulling, Adrenaline fired", () => {
    expect(partFrame("gigantism", state({ gigantism: 1 }), rest)).toBe(0);
    expect(partFrame("gigantism", state({ gigantism: 1 }, { bigPrimed: true }), rest)).toBe(1);
    expect(partFrame("gigantism", state({ gigantism: 1 }), { ...rest, snap: 0.1 })).toBe(2);
    expect(partFrame("chain", state({ chain: 2 }), rest)).toBe(1);
    expect(partFrame("chain", state({ chain: 1 }), { ...rest, launched: 0.1 })).toBe(2);
    expect(partFrame("singularity", state({ singularity: 1 }, { pulling: true }), rest)).toBe(1);
    expect(partFrame("adrenaline", state({ adrenaline: 1 }), { ...rest, fired: 0.1 })).toBe(1);
  });

  it("keeps the armed part and one family mark on a small body", () => {
    const held = BODY_PARTS.filter((id) => id !== "chain");
    expect(partsAtLod(held, LOD_DIAMETER - 1)).toEqual(["gigantism", "singularity"]);
    expect(partsAtLod(held, LOD_DIAMETER)).toEqual(held);
  });
});
