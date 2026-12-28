import { describe, expect, test } from "vite-plus/test";
import { Build, BUILD, PARTS } from "./build.ts";

/** Two beats a second, a frame at a time, from the start of a bar. */
function piece() {
  const build = new Build();
  let frames = 0;
  const now = (): number => frames / 60;
  const gains = (): Array<number> => PARTS.map((name) => build.part(name));
  /** Plays this many seconds with this many clicks in each, and says when each part was first heard. */
  const play = (seconds: number, clicks = 0) => {
    const came: Partial<Record<(typeof PARTS)[number], number>> = {};
    for (let i = 0; i < seconds * 60; i++) {
      build.press(clicks > 0 && i % Math.round(60 / clicks) === 0 ? 1 : 0);
      frames += 1;
      const before = gains();
      build.update(1 / 60, now() * 2, 2);
      PARTS.forEach((name, k) => {
        if (before[k] === 0 && build.part(name) > 0) {
          came[name] = now();
        }
      });
    }
    return came;
  };
  return { build, gains, play, now };
}

describe("clicking", () => {
  test("brings in drums on the next beat, then bass and tune on bar lines", () => {
    const { build, gains, play } = piece();
    play(0.1);
    const came = play(12, 5);
    expect(came.drums).toBeCloseTo(0.5);
    expect(came.bass! % 2).toBeCloseTo(0);
    expect(came.tune! % 2).toBeCloseTo(0);
    expect(came.bass).toBeGreaterThan(came.drums!);
    expect(came.tune).toBeGreaterThan(came.bass!);
    expect(came.tune).toBeLessThan(10);
    expect(gains()).toEqual([BUILD.part, BUILD.part, BUILD.part]);
    expect(build.calm).toBeCloseTo(BUILD.calm[3]);
  });

  test("builds no faster for clicking faster than anybody can", () => {
    expect(piece().play(12, 60)).toEqual(piece().play(12, 20));
  });

  test("a single click brings in only the drums", () => {
    const { build, play } = piece();
    build.press(1);
    expect(Object.keys(play(6))).toEqual(["drums"]);
  });
});

test("when he stops, the tune goes first and the drums last, and the calm loop comes back up", () => {
  const { build, gains, play } = piece();
  play(14, 5);
  play(BUILD.hold);
  expect(gains()).toEqual([BUILD.part, BUILD.part, BUILD.part]);
  const gone: Array<string> = [];
  for (let i = 0; i < 14 * 60; i++) {
    play(1 / 60);
    gone.push(...PARTS.filter((name) => build.part(name) === 0 && !gone.includes(name)));
  }
  expect(gone).toEqual(["tune", "bass", "drums"]);
  expect(build.calm).toBe(1);
});
