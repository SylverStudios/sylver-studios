import { describe, expect, it } from "vite-plus/test";
import { OPENING } from "../../sim/opening.ts";
import { Sim } from "../../sim/sim.ts";
import { cardFloor, layoutStageCard, stageCardFits } from "./cardLayout.ts";

interface Viewport {
  name: string;
  hudBottom: number;
  playerY: number;
  zoom: number;
  u: number;
  small: number;
  big: number;
  bigScale: number;
  sub: number;
}

const VIEWPORTS: ReadonlyArray<Viewport> = [
  {
    name: "desktop 1440x900",
    hudBottom: 136,
    playerY: 450,
    zoom: 3.75,
    u: 4,
    small: 48,
    big: 192,
    bigScale: 16,
    sub: 96,
  },
  {
    name: "portrait 390x844@3",
    hudBottom: 300,
    playerY: 1266,
    zoom: 4.875,
    u: 5,
    small: 60,
    big: 240,
    bigScale: 20,
    sub: 120,
  },
  {
    name: "landscape 844x390@3",
    hudBottom: 170,
    playerY: 585,
    zoom: 4.875,
    u: 5,
    small: 60,
    big: 240,
    bigScale: 20,
    sub: 60,
  },
];

describe("stage card over the opening", () => {
  it("never lets the card or hint cover a composed piece in 500 starts", () => {
    const starts = Array.from({ length: 500 }, (_, i) => new Sim({ seed: i + 1 }));
    for (const v of VIEWPORTS) {
      const sim0 = starts[0];
      const playerR = sim0.player.r * v.zoom;
      const bottom = cardFloor(v.playerY, playerR, OPENING.ceiling * v.zoom, 8 * v.u);
      const card = layoutStageCard({
        top: v.hudBottom + 4 * v.u,
        bottom,
        gap: 3 * v.u,
        small: v.small,
        big: v.big,
        bigScale: v.bigScale,
        bigLeast: v.bigScale / 2,
        bigStep: v.u,
        sub: v.sub,
      });
      const cardBottom = card.subY + v.sub / 2;
      expect(cardBottom - card.height, v.name).toBeGreaterThanOrEqual(v.hudBottom);
      let hits = 0;
      for (const sim of starts) {
        const p = sim.player;
        for (const id of sim.openingIds) {
          const c = sim.creatureById(id)!;
          const top = v.playerY + (c.y - c.r - p.y) * v.zoom;
          if (top < cardBottom) {
            hits++;
          }
        }
      }
      expect(hits, v.name).toBe(0);
    }
  });

  it("drops the stage line and halves the title before it gives up room", () => {
    const tight = layoutStageCard({
      top: 0,
      bottom: 100,
      gap: 6,
      small: 24,
      big: 96,
      bigScale: 8,
      bigLeast: 4,
      bigStep: 2,
      sub: 24,
    });
    expect(tight.bigScale).toBe(4);
    expect(tight.smallY).toBeNull();
    expect(tight.subY + 12).toBe(100);
  });

  it("says when even the smallest title and the hint overrun the floor", () => {
    const card = { top: 208, gap: 12, small: 56, big: 196, bigScale: 7, bigLeast: 4, bigStep: 4 };
    expect(stageCardFits({ ...card, bottom: 365.5, sub: 168 })).toBe(false);
    expect(stageCardFits({ ...card, bottom: 365.5, sub: 56 })).toBe(false);
    expect(stageCardFits({ ...card, bottom: 365.5, sub: 56, bigLeast: 2 })).toBe(true);
  });
});
