import { expect, test } from "vite-plus/test";
import { SWITCHES_OFF, readSwitches } from "./playtest.ts";

test("a page with no parameters runs with every switch off", () => {
  expect(readSwitches("")).toEqual(SWITCHES_OFF);
});

test("the debug switches need debug=1, and unlock does not", () => {
  expect(readSwitches("?stage=vein&bot=1&mut=apex&godafter=1&runstages=2")).toEqual(SWITCHES_OFF);
  expect(readSwitches("?debug=1&stage=vein&bot=0.5&unlock=all")).toEqual({
    ...SWITCHES_OFF,
    debug: true,
    stageParam: "vein",
    bot: 0.5,
    unlockAll: true,
  });
});
