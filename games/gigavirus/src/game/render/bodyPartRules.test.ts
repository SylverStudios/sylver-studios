import { describe, expect, it } from "vite-plus/test";
import {
  BODY_PARTS,
  WHISKER_BEND,
  partCap,
  partFrame,
  shownParts,
  whiskerBend,
} from "./bodyPartRules.ts";
import type { PartState } from "./bodyPartRules.ts";

const rest = { snap: 0, launched: 0, fired: 0 };

function state(stacks: Record<string, number>, more: Partial<PartState> = {}): PartState {
  return {
    stacks: new Map(Object.entries(stacks)),
    bigPrimed: false,
    pulling: false,
    frenzy: 0,
    dash: null,
    latched: false,
    recovering: false,
    ...more,
  };
}

const LOADED = {
  gigantism: 1,
  chain: 2,
  singularity: 1,
  receptor: 2,
  chemotaxis: 3,
  enzymes: 3,
  metabolism: 3,
  twitch: 3,
  adrenaline: 1,
};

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

  it("caps live overlays by CSS diameter: one under 28 px, two under 48, three from 48", () => {
    expect([27.9, 28, 47.9, 48, 120].map(partCap)).toEqual([1, 2, 2, 3, 3]);
    const loaded = state(LOADED, { bigPrimed: true, pulling: true });
    expect(shownParts(loaded, rest, 22)).toHaveLength(1);
    expect(shownParts(loaded, rest, 33)).toHaveLength(2);
    expect(shownParts(loaded, rest, 57)).toHaveLength(3);
  });

  it("puts the armed decision first, then an active pull or save, then one free mark, and draws the winner last", () => {
    const primedPulling = state(LOADED, { bigPrimed: true, pulling: true });
    expect(shownParts(primedPulling, rest, 57)).toEqual([
      { id: "chain", frame: 1 },
      { id: "singularity", frame: 1 },
      { id: "gigantism", frame: 1 },
    ]);
    expect(shownParts(primedPulling, rest, 33)).toEqual([
      { id: "singularity", frame: 1 },
      { id: "gigantism", frame: 1 },
    ]);
    expect(shownParts(primedPulling, rest, 22)).toEqual([{ id: "gigantism", frame: 1 }]);
    const saved = state(LOADED);
    expect(shownParts(saved, { ...rest, fired: 0.2 }, 33)).toEqual([
      { id: "gigantism", frame: 0 },
      { id: "adrenaline", frame: 1 },
    ]);
    expect(shownParts(state({ twitch: 3, enzymes: 3 }), rest, 57)).toEqual([
      { id: "enzymes", frame: 2 },
    ]);
  });
});

describe("DASH outcome reads", () => {
  it("arms Bond's barb and shows it latched; Lysis plates read pass or deflect", () => {
    expect(partFrame("parasite", state({ parasite: 1 }), rest)).toBe(0);
    expect(partFrame("parasite", state({ parasite: 1 }, { dash: "bond" }), rest)).toBe(1);
    expect(partFrame("parasite", state({ parasite: 1 }, { latched: true }), rest)).toBe(2);
    expect(partFrame("lysis", state({ lysis: 1 }, { dash: "pass" }), rest)).toBe(1);
    expect(partFrame("lysis", state({ lysis: 1 }, { dash: "deflect" }), rest)).toBe(2);
  });

  it("puts the armed DASH read first, and keeps whiskers and lips out of the Lysis pass gap", () => {
    const held = { lysis: 1, chemotaxis: 3, receptor: 2, enzymes: 2 };
    const shown = shownParts(state(held, { dash: "pass" }), rest, 57);
    expect(shown.at(-1)).toEqual({ id: "lysis", frame: 1 });
    expect(shown.some((p) => p.id === "chemotaxis" || p.id === "receptor")).toBe(false);
    const deflect = shownParts(state(held, { dash: "deflect" }), rest, 57).map((p) => p.id);
    expect(deflect).toEqual(["receptor", "lysis"]);
  });
});

describe("Chemotaxis whiskers", () => {
  it("bend toward the drawn prey off the body's front, never past the limit, and rest straight with none", () => {
    expect(whiskerBend(null, 1)).toBe(0);
    expect(whiskerBend(0.2, 0)).toBeCloseTo(0.2);
    expect(whiskerBend(Math.PI / 2, 0)).toBe(WHISKER_BEND);
    expect(whiskerBend(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(0.2, 5);
  });
});

describe("brake recovery", () => {
  it("shows the recovery on her plates, and a fresh pass read over it", () => {
    expect(partFrame("lysis", state({ lysis: 1 }, { recovering: true }), rest)).toBe(2);
    expect(partFrame("lysis", state({ lysis: 1 }, { recovering: true, dash: "pass" }), rest)).toBe(
      1,
    );
    const shown = shownParts(state({ parasite: 1, enzymes: 2 }, { recovering: true }), rest, 33);
    expect(shown.at(-1)).toEqual({ id: "parasite", frame: 0 });
  });
});
