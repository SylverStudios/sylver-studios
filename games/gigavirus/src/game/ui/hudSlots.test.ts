import { describe, expect, it } from "vite-plus/test";
import { layoutStageCard } from "./cardLayout.ts";
import type { Box } from "./fitPlan.ts";
import { overlaps, slotBelow, TEXT_RANK, yielders } from "./hudSlots.ts";

/** 393x681 @3, compact top HUD as drawn in the Cortex at 55.55 s. */
const U = 5;
const METER: Box = { x: 435, y: 240, w: 310, h: 60 };
const FRENZY: Box = { x: 370, y: 310, w: 440, h: 60 };
const SCORE: Box = { x: 640, y: 30, w: 400, h: 110 };
const HUD_BOTTOM = FRENZY.y + FRENZY.h;

describe("no two HUD texts share pixels", () => {
  it("TIER 3 over the Frenzy line: the banner takes the first free slot below it, its pop and lift included", () => {
    const banner: Box = { x: 430, y: 290, w: 320, h: 100 };
    expect(overlaps(banner, FRENZY)).toBe(true);
    const lift = 6 * U;
    const foot = {
      x: banner.x - 64,
      y: banner.y - 20 - lift,
      w: banner.w * 1.4,
      h: banner.h * 1.4 + lift,
    };
    const want = { ...foot, y: Math.max(foot.y, HUD_BOTTOM + 2 * U) };
    const top = slotBelow(want, [], 681 * 3 * 0.45, 2 * U);
    expect(top).not.toBeNull();
    const placed = { ...foot, y: top ?? 0 };
    for (const fixed of [METER, FRENZY, SCORE]) {
      expect(overlaps(placed, fixed)).toBe(false);
    }
  });

  it("a banner already up when a tally lands under the Frenzy line gives way; the Frenzy line never does", () => {
    const tally: Box = { x: 420, y: 375, w: 330, h: 100 };
    const banner: Box = { x: 430, y: 400, w: 320, h: 100 };
    const out = yielders([
      { id: "frenzy", box: FRENZY, rank: TEXT_RANK.fixed },
      { id: "mark", box: { ...FRENZY, x: FRENZY.x + 20, w: 40 }, rank: TEXT_RANK.warning },
      { id: "tally", box: tally, rank: TEXT_RANK.tally },
      { id: "banner", box: banner, rank: TEXT_RANK.banner },
    ]);
    expect(out).toEqual(["banner"]);
  });

  it("waits when no slot is free above the floor", () => {
    const want: Box = { x: 430, y: 380, w: 320, h: 140 };
    const wall: Box = { x: 0, y: 370, w: 1179, h: 600 };
    expect(slotBelow(want, [wall], 900, 2 * U)).toBeNull();
  });

  it("THE DISH over CRITICAL MASS: a stage title that cannot fit above the swimmer starts below the HUD, never on it", () => {
    const card = layoutStageCard({
      top: HUD_BOTTOM + 4 * U,
      bottom: HUD_BOTTOM + 200,
      gap: 3 * U,
      small: 60,
      big: 240,
      bigScale: 20,
      bigLeast: 10,
      bigStep: U,
      sub: 120,
    });
    const bigH = (240 * card.bigScale) / 20;
    const title: Box = { x: 300, y: card.bigY - bigH / 2, w: 580, h: bigH };
    expect(card.bigY - bigH / 2).toBeGreaterThanOrEqual(HUD_BOTTOM + 4 * U);
    expect(overlaps(title, METER)).toBe(false);
    expect(overlaps(title, FRENZY)).toBe(false);
  });

  it("a stage title still sitting on CRITICAL MASS hides until the way is clear", () => {
    const title: Box = { x: 300, y: 250, w: 580, h: 200 };
    expect(
      yielders([
        { id: "meter", box: METER, rank: TEXT_RANK.fixed },
        { id: "title", box: title, rank: TEXT_RANK.title },
      ]),
    ).toEqual(["title"]);
    expect(
      yielders([
        { id: "meter", box: METER, rank: TEXT_RANK.fixed },
        { id: "title", box: { ...title, y: 400 }, rank: TEXT_RANK.title },
      ]),
    ).toEqual([]);
  });
});
